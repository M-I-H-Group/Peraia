import { Pool } from "jsr:@db/postgres@0.19.5";

const databaseUrl = Deno.env.get("SUPABASE_DB_URL");
if (!databaseUrl) throw new Error("SUPABASE_DB_URL is not configured for this Edge Function.");

const pool = new Pool(databaseUrl, 1, true);
const expectedKeyHash = "7dcba8d197d9609c6f0674bea47822ea475efc96e49c42e43ba564a892caaf95";
const encoder = new TextEncoder();

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (value) => value.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string) {
  let mismatch = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    mismatch |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return mismatch === 0;
}

async function authorized(request: Request) {
  const supplied = request.headers.get("x-peraia-internal-key") || "";
  if (!supplied || supplied.length > 512) return false;
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(supplied));
  return constantTimeEqual(toHex(new Uint8Array(digest)), expectedKeyHash);
}

Deno.serve(async (request) => {
  const url = new URL(request.url);

  if (request.method === "GET" && url.pathname.endsWith("/health")) {
    let connection;
    try {
      connection = await pool.connect();
      await connection.queryObject("SELECT 1 AS connected");
      return json({ status: "ok", service: "peraia-sql-bridge" });
    } catch {
      return json({ status: "degraded", service: "peraia-sql-bridge" }, 503);
    } finally {
      connection?.release();
    }
  }

  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  if (!await authorized(request)) return json({ error: "Unauthorized." }, 401);

  let body: { query?: unknown; params?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON body." }, 400);
  }

  const query = typeof body.query === "string" ? body.query.trim().replace(/;+\s*$/, "") : "";
  const params = Array.isArray(body.params) ? body.params : [];
  if (!query || query.length > 200_000 || params.length > 100 || query.includes(";")) {
    return json({ error: "Query or parameter limits exceeded." }, 400);
  }
  if (!/^(SELECT|INSERT|UPDATE|DELETE|WITH)\b/i.test(query)) {
    return json({ error: "Only data queries are allowed." }, 400);
  }

  let connection;
  try {
    connection = await pool.connect();
    const result = await connection.queryObject(query, params);
    return json({
      rows: result.rows || [],
      count: Number(result.rowCount ?? result.rows?.length ?? 0),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Database query failed.";
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : undefined;
    return json({ error: message, ...(code ? { code } : {}) }, 400);
  } finally {
    connection?.release();
  }
});
