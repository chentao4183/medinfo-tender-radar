// T3 replay acceptance: feed the historical announcement set through the import engine into a
// staging DB and print a machine-comparable snapshot. Run: node --env-file=.env scripts/tender-replay-core.ts <items.json>
// DATABASE_URL must point at the staging database. Events may carry pre-extracted fields (deterministic replay).
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { closeDb, sql } from "@medinfo/backend/db";
import { drainImportQueue } from "@medinfo/backend/tender/ingest";

const file = process.argv[2];
const items = JSON.parse(readFileSync(file, "utf8")) as Array<Record<string, unknown>>;

await sql`TRUNCATE tender.import_items`;
for (const a of items) {
  const hash = createHash("sha256").update(String(a.title) + String(a.announced_on)).digest("hex").slice(0, 32);
  await sql`
    INSERT INTO tender.import_items (batch_id, event_key, source, title, announced_on, url, content_text, content_hash, extracted, status)
    VALUES (${crypto.randomUUID()}, ${String(a.event_key)}, ${String(a.source ?? "外部导入")}, ${String(a.title)},
            ${a.announced_on ?? null}, ${a.url ?? null}, ${a.content_text ?? null}, ${hash},
            ${a.extracted ? JSON.stringify(a.extracted) : null}::jsonb, 'received')`;
}
const processed = await drainImportQueue(3000);

const count = async (q: ReturnType<typeof sql>) => Number((await q)[0].n);
const projects = await count(sql`SELECT count(*) AS n FROM tender.projects`);
const events = await count(sql`SELECT count(*) AS n FROM tender.events WHERE current`);
const awards = await count(sql`SELECT count(*) AS n FROM tender.lot_awards`);
const outbox = await count(sql`SELECT count(*) AS n FROM tender.notification_outbox`);
const review = await count(sql`SELECT count(*) AS n FROM tender.import_items WHERE status = 'review'`);
const retry = await count(sql`SELECT count(*) AS n FROM tender.import_items WHERE status = 'retry'`);
const dead = await count(sql`SELECT count(*) AS n FROM tender.import_items WHERE status = 'dead'`);
const stageHist = await sql`SELECT stage, count(*) AS n FROM tender.projects GROUP BY stage ORDER BY stage`;
const facts = await sql`
  SELECT p.id, p.stage, to_char(p.intent_date,'YYYY-MM-DD') i, to_char(p.announce_date,'YYYY-MM-DD') a,
         to_char(p.result_date,'YYYY-MM-DD') r,
         coalesce((SELECT string_agg(supplier_raw || ':' || coalesce(amount_wan::text,'-'), ',') FROM tender.lot_awards la WHERE la.project_id = p.id), '-')
  FROM tender.projects p ORDER BY p.id`;
const factsHash = createHash("sha256").update(facts.map((f) => Object.values(f).join("|")).join("\n")).digest("hex").slice(0, 16);

console.log(JSON.stringify({ processed, projects, events, awards, outbox, review, retry, dead,
  stageHist: stageHist.map((s) => ({ stage: s.stage, n: Number(s.n) })), factsHash }));
await closeDb();
