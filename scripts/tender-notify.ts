// Push a digest of recent tender opportunities to the configured IM group bots.
// Usage (on the VM): /opt/node24/bin/node --env-file=.env scripts/tender-notify.ts [--days 7] [--limit 10] [--dry]
// TENDER_NOTIFY_WEBHOOKS in .env holds the bot webhook URLs; without it the digest is printed only.
import { closeDb, sql } from "@medinfo/backend/db";
import { formatDigest, sendTenderDigest, type OpportunityNotice } from "@medinfo/backend/tender/notify";

const arg = (name: string, dflt: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : dflt;
};
const days = Number(arg("--days", "7"));
const limit = Number(arg("--limit", "10"));
const dry = process.argv.includes("--dry");
const siteUrl = (process.env.SITE_URL || "").replace(/\/$/, "");
const title = `招采雷达速报(近 ${days} 天)`;

const items = await sql<OpportunityNotice[]>`
  SELECT p.id, p.name, p.buyer, p.region, p.stage, p.current_round,
         to_char(p.announce_date, 'YYYY-MM-DD') AS announce_date,
         p.budget_wan, p.award_amount_wan, a.supplier_raw AS supplier,
         to_char(e.last_date, 'YYYY-MM-DD') AS latest_event_date
  FROM tender.projects p
  LEFT JOIN LATERAL (SELECT x.supplier_raw FROM tender.lot_awards x WHERE x.project_id = p.id AND x.counts_as_award LIMIT 1) a ON true
  JOIN LATERAL (SELECT max(x.announced_on) AS last_date FROM tender.events x WHERE x.project_id = p.id) e ON true
  WHERE e.last_date >= current_date - ${days}::int
  ORDER BY e.last_date DESC, p.id
  LIMIT ${limit}`;

const text = formatDigest(title, items, siteUrl);
console.log(`--- digest (${items.length} projects) ---\n${text}`);
if (dry) {
  console.log("--- dry run: not sent ---");
} else {
  const r = await sendTenderDigest(title, text);
  console.log(`--- sent: ${JSON.stringify(r)} ---`);
}
await closeDb();
