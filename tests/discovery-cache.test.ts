// A cached sitemap must keep its original deadline in 200 and 304 responses. Otherwise an edge
// refill starts another five minutes; a failed rebuild must not renew an expired memory/disk copy.
import { tag } from "./setup.ts";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { sql, closeDb } from "@medinfo/backend/db";
import { buildApp } from "../apps/api/src/app.ts";

const app = await buildApp();
after(async () => { await app.close(); await closeDb(); });

test("sitemap responses and rebuild failures preserve the original freshness deadline", async (t) => {
  const now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  const id = `discovery-${tag()}`;
  await sql`INSERT INTO tender.projects (id,name,stage,verify_status,include_flag,updated_at)
    VALUES (${id},'Discovery','采购已公告','unverified','纳入',${new Date(now)})`;
  await sql`INSERT INTO tender.events (project_id,seq_in_project,event_type,title,announced_on,event_key)
    VALUES (${id},1,'采购公告','Discovery',${new Date(now)},${`discovery:${id}`})`;
  const first = await app.inject("/sitemap.xml");
  assert.equal(first.statusCode, 200);
  assert.ok(first.body.includes(`/radar/${id}</loc>`));
  await sql`UPDATE tender.projects SET include_flag = '排除', updated_at = ${new Date(now)} WHERE id = ${id}`;
  t.mock.timers.tick(240_000);
  const cached = await app.inject({ url: "/sitemap.xml", headers: { "if-none-match": String(first.headers.etag) } });
  assert.equal(cached.statusCode, 304);
  const ttl = Number(String(cached.headers["cache-control"]).match(/s-maxage=(\d+)/)?.[1] ?? Infinity);
  assert.ok(ttl <= 60, `an aged response must not restart its TTL: ${cached.headers["cache-control"]}`);
  t.mock.timers.tick(61_000);
  const refreshed = await app.inject("/sitemap.xml");
  assert.equal(refreshed.statusCode, 200);
  assert.ok(!refreshed.body.includes(`/radar/${id}</loc>`), "expired content must be rebuilt before it is sent");
  t.mock.timers.tick(301_000);
  await sql`ALTER TABLE tender.projects RENAME TO unavailable_projects`;
  try {
    const failed = await app.inject("/sitemap.xml");
    assert.equal(failed.statusCode, 503, "a database outage cannot renew an expired sitemap");
    assert.match(String(failed.headers["cache-control"]), /no-store/);
  } finally {
    await sql`ALTER TABLE tender.unavailable_projects RENAME TO projects`;
  }
});
