-- Peraia PostgreSQL schema v35: atomic lifetime conversation preparation.
-- Required by server/repositories/lifetimeConversation.js and /api/puter-chat/prepare.
CREATE OR REPLACE FUNCTION public.peraia_ensure_lifetime_conversation(p_user_id integer)
RETURNS TABLE (
  id integer,
  title text,
  created_at text,
  updated_at text
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $peraia$
DECLARE
  v_canonical_id integer;
  v_old_ids integer[] := ARRAY[]::integer[];
  v_now text := to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  v_updated_at text;
  v_job record;
  v_payload jsonb;
BEGIN
  IF p_user_id IS NULL OR p_user_id <= 0 THEN
    RAISE EXCEPTION 'A valid user ID is required.';
  END IF;

  -- Serialize first-conversation creation and legacy-thread consolidation per user.
  PERFORM pg_advisory_xact_lock(1346458457, p_user_id);

  -- Prefer the existing canonical mapping when it is still valid.
  SELECT c.id
    INTO v_canonical_id
    FROM public.user_lifetime_conversations AS l
    JOIN public.conversations AS c
      ON c.id = l.conversation_id
     AND c.user_id = l.user_id
   WHERE l.user_id = p_user_id
   FOR UPDATE OF l, c;

  -- Adopt the oldest existing conversation when the mapping is not present.
  IF v_canonical_id IS NULL THEN
    SELECT c.id
      INTO v_canonical_id
      FROM public.conversations AS c
     WHERE c.user_id = p_user_id
     ORDER BY c.created_at ASC, c.id ASC
     LIMIT 1
     FOR UPDATE;
  END IF;

  -- New accounts receive their first lifetime conversation.
  IF v_canonical_id IS NULL THEN
    INSERT INTO public.conversations (user_id, title, created_at, updated_at)
    VALUES (p_user_id, 'Peraia · Lifetime conversation', v_now, v_now)
    RETURNING conversations.id INTO v_canonical_id;
  END IF;

  -- Collect any non-canonical legacy conversations before moving their data.
  SELECT COALESCE(array_agg(c.id ORDER BY c.id), ARRAY[]::integer[])
    INTO v_old_ids
    FROM public.conversations AS c
   WHERE c.user_id = p_user_id
     AND c.id <> v_canonical_id;

  -- Preserve notification-job conversation references when payload JSON is valid.
  IF cardinality(v_old_ids) > 0 THEN
    FOR v_job IN
      SELECT j.id, j.payload_json
        FROM public.notification_jobs AS j
       WHERE j.user_id = p_user_id
    LOOP
      v_payload := NULL;
      BEGIN
        v_payload := COALESCE(v_job.payload_json, '{}')::jsonb;
      EXCEPTION WHEN others THEN
        -- Leave malformed legacy notification payloads untouched.
        v_payload := NULL;
      END;

      IF v_payload IS NOT NULL
         AND jsonb_typeof(v_payload) = 'object'
         AND COALESCE(v_payload ->> 'conversationId', '') ~ '^[0-9]+$'
         AND (v_payload ->> 'conversationId')::integer = ANY(v_old_ids) THEN
        UPDATE public.notification_jobs AS j
           SET payload_json = jsonb_set(v_payload, '{conversationId}', to_jsonb(v_canonical_id), true)::text,
               updated_at = v_now
         WHERE j.id = v_job.id
           AND j.user_id = p_user_id;
      END IF;
    END LOOP;

    UPDATE public.messages
       SET conversation_id = v_canonical_id
     WHERE user_id = p_user_id
       AND conversation_id = ANY(v_old_ids);

    UPDATE public.risk_events
       SET conversation_id = v_canonical_id
     WHERE user_id = p_user_id
       AND conversation_id = ANY(v_old_ids);

    UPDATE public.agent_events
       SET conversation_id = v_canonical_id
     WHERE user_id = p_user_id
       AND conversation_id = ANY(v_old_ids);

    UPDATE public.safety_events
       SET conversation_id = v_canonical_id
     WHERE user_id = p_user_id
       AND conversation_id = ANY(v_old_ids);
  END IF;

  -- Retain the latest activity timestamp while standardizing the canonical title.
  SELECT COALESCE(MAX(c.updated_at), v_now)
    INTO v_updated_at
    FROM public.conversations AS c
   WHERE c.user_id = p_user_id;

  UPDATE public.conversations AS c
     SET title = 'Peraia · Lifetime conversation',
         updated_at = v_updated_at
   WHERE c.id = v_canonical_id
     AND c.user_id = p_user_id;

  INSERT INTO public.user_lifetime_conversations (user_id, conversation_id, created_at)
  VALUES (p_user_id, v_canonical_id, v_now)
  ON CONFLICT (user_id)
  DO UPDATE SET conversation_id = EXCLUDED.conversation_id;

  -- Old shells are safe to remove after their owned rows have been consolidated.
  IF cardinality(v_old_ids) > 0 THEN
    DELETE FROM public.conversations AS c
     WHERE c.user_id = p_user_id
       AND c.id = ANY(v_old_ids);
  END IF;

  RETURN QUERY
  SELECT c.id, c.title, c.created_at, c.updated_at
    FROM public.conversations AS c
   WHERE c.id = v_canonical_id
     AND c.user_id = p_user_id;
END;
$peraia$;

-- Keep this internal backend operation outside the public Data API surface.
REVOKE ALL ON FUNCTION public.peraia_ensure_lifetime_conversation(integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.peraia_ensure_lifetime_conversation(integer) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.peraia_ensure_lifetime_conversation(integer) TO postgres, service_role;
