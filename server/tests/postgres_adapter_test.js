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
  toPostgresSql("SELECT '?' AS literal, ? AS value"),
  "SELECT '?' AS literal, $1 AS value",
);
console.log('PostgreSQL SQL compatibility checks passed.');
