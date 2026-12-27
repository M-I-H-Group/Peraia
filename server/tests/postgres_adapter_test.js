const assert = require('node:assert/strict');
const { toPostgresSql } = require('../services/db');

assert.equal(
  toPostgresSql("SELECT json_extract(payload_json, '$.message') FROM notification_jobs WHERE user_id=?"),
  "SELECT (payload_json::jsonb ->> 'message') FROM notification_jobs WHERE user_id=$1",
);
assert.equal(
  toPostgresSql('UPDATE companion_events SET confidence=MAX(confidence,?), importance=MAX(importance,?) WHERE id=?'),
  'UPDATE companion_events SET confidence=GREATEST(confidence, $1), importance=GREATEST(importance, $2) WHERE id=$3',
);
assert.equal(
  toPostgresSql('SELECT id FROM companion_entities WHERE EXISTS (SELECT 1 FROM json_each(aliases_json) WHERE lower(value)=lower(?))'),
  'SELECT id FROM companion_entities WHERE EXISTS (SELECT 1 FROM jsonb_array_elements_text(aliases_json::jsonb) AS alias(value) WHERE lower(value)=lower($1))',
);
assert.equal(
  toPostgresSql('SELECT ABS(julianday(COALESCE(starts_at,?))-julianday(?)) FROM companion_events'),
  'SELECT ABS(EXTRACT(EPOCH FROM (COALESCE(starts_at, $1)::timestamptz - $2::timestamptz))) FROM companion_events',
);
assert.equal(
  toPostgresSql("SELECT '?' AS literal, ? AS value"),
  "SELECT '?' AS literal, $1 AS value",
);
console.log('PostgreSQL SQL compatibility checks passed.');
