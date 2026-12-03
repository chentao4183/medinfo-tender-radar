// Tender import processing: one import_item goes raw-announcement → LLM extraction (outside any
// transaction) → a short transaction that applies event/project/award/outbox atomically.
// import_items is the queue's single source of truth; pg-boss only wakes the worker (roadmap §2.6).
import { createHash, randomUUID as uuid } from "node:crypto";
import { z } from "zod";
import { sql, type Tx } from "../db.ts";
import { extractAnnouncement, validateExtracted, type Extracted } from "./extract.ts";
import { sendTenderDigest } from "./notify.ts";

export const MAX_ATTEMPTS = 3;

/** Normalized-content hash: SPA shells and whitespace churn must not create revisions. */
export function contentHash(text: string): string {
  const normalized = text.replace(/\s+/g, "").replace(/[，。；：、“”‘’（）]/g, "").toLowerCase();
  return createHash("sha256").update(normalized).digest("hex").slice(0, 32);
}

const FINGERPRINT = /内[窥视]?镜.{0,24}?(?:追溯|清洗|洗消|消毒|质控|全流程).{0,8}?(?:系统|管理系统|信息管理系统)/;

interface ItemRow {
  id: number; batch_id: string; event_key: string; source: string; title: string;
  announced_on: string | null; url: string | null; content_text: string | null;
  content_hash: string; attempts: number;
}

/** Claim one receivable item FOR UPDATE SKIP LOCKED; null when the queue is empty. */
async function claimItem(): Promise<ItemRow | null> {
  const rows = await sql.begin(async (tx) => {
    const claimed = await tx`
      SELECT id, batch_id, event_key, source, title,
             to_char(announced_on, 'YYYY-MM-DD') AS announced_on,
             url, content_text, content_hash, attempts
      FROM tender.import_items
      WHERE status = 'received' AND (lease_until IS NULL OR lease_until < now())
      ORDER BY id
      LIMIT 1 FOR UPDATE SKIP LOCKED`;
    if (!claimed.length) return [];
    await tx`UPDATE tender.import_items SET lease_until = now() + interval '5 minutes', updated_at = now() WHERE id = ${claimed[0].id}`;
    return claimed as unknown as ItemRow[];
  });
  return rows[0] ?? null;
}

function eventKindFromTitle(title: string): string {
  if (/废标|终止|流标/.test(title)) return "废标/终止公告";
  if (/更正|澄清|延期/.test(title)) return "更正公告";
  if (/中标|成交结果|评审结果公告/.test(title)) return "中标（成交）公告";
  if (/候选/.test(title)) return "候选结果公示";
  if (/合同/.test(title)) return "合同公告";
  if (/意向|需求/.test(title)) return "意向/需求公告";
  return "采购公告";
}

/** Parse "99.8万元"/"998000元"/"99.8万" → 万元, or null when unparseable. */
export function parseAmountWan(raw: string | null): number | null {
  if (!raw) return null;
  const m = /([\d,]+(?:\.\d+)?)\s*(万元|万|元)?/.exec(raw.replace(/,/g, ""));
  if (!m) return null;
  const v = Number(m[1]);
  if (!Number.isFinite(v) || v <= 0) return null;
  if (m[2] === "元") return Math.round(v / 100) / 100;
  if (m[2] === "万" || m[2] === "万元") return v;
  return v > 10000 ? Math.round(v / 100) / 100 : v; // bare number: assume 万元 unless absurd
}

interface MatchResult {
  projectId: string; isNew: boolean; conflict: boolean;
}

async function matchProject(tx: Tx, e: Extracted, title: string): Promise<MatchResult> {
  if (e.project_ref) {
    const byRef = await tx`SELECT id FROM tender.projects WHERE ref_normalized = ${e.project_ref} OR orig_ref = ${e.project_ref} LIMIT 2`;
    if (byRef.length === 1) return { projectId: byRef[0].id, isNew: false, conflict: false };
    if (byRef.length > 1) return { projectId: "", isNew: false, conflict: true };
  }
  if (e.buyer && e.buyer.length >= 4) {
    const byBuyer = await tx`SELECT id, name FROM tender.projects WHERE buyer = ${e.buyer} OR buyer LIKE ${"%".concat(e.buyer, "%")} OR buyer LIKE ${"%".concat(e.buyer)}`;
    const hits = byBuyer.filter((r) => FINGERPRINT.test(r.name) && FINGERPRINT.test(title));
    if (hits.length === 1) return { projectId: hits[0].id, isNew: false, conflict: false };
    if (hits.length > 1) return { projectId: "", isNew: false, conflict: true };
  }
  return { projectId: "", isNew: true, conflict: false };
}

async function nextProjectId(tx: Tx) {
  // IDs are frozen forever: deleted/merged ids stay reserved via merge_audit (never hard-delete a project in real ops).
  const rows = await tx`
    SELECT coalesce(max(n), 0) + 1 AS n FROM (
      SELECT nullif(regexp_replace(id, '\D', '', 'g'), '')::int AS n FROM tender.projects WHERE id ~ '^P\d+$'
      UNION ALL
      SELECT nullif(regexp_replace(merged_id, '\D', '', 'g'), '')::int FROM tender.merge_audit WHERE merged_id ~ '^P\d+$'
      UNION ALL
      SELECT nullif(regexp_replace(survivor_id, '\D', '', 'g'), '')::int FROM tender.merge_audit WHERE survivor_id ~ '^P\d+$'
    ) t`;
  return `P${String(rows[0].n).padStart(4, "0")}`;
}

async function applyItemTx(
  tx: Tx,
  item: ItemRow,
  e: Extracted,
): Promise<{ projectId: string; isNew: boolean }> {
  const kind = eventKindFromTitle(item.title);
  const prev = await tx`
    SELECT id, logical_event_id, version, project_id, title, to_char(announced_on, 'YYYY-MM-DD') AS announced_on FROM tender.events
    WHERE event_key = ${item.event_key} AND current ORDER BY version DESC LIMIT 1`;

  let projectId: string;
  let isNewProject = false;
  if (prev.length) {
    // Re-collection of a known announcement with unchanged title/date is not a revision.
    if (prev[0].title === item.title && prev[0].announced_on === item.announced_on) {
      await sql`UPDATE tender.import_items SET status = 'applied', error_code = 'known_unchanged', updated_at = now() WHERE id = ${item.id}`;
      return { projectId: prev[0].project_id, isNew: false };
    }
    projectId = prev[0].project_id; // revisions stay in their project
  } else {
    const m = await matchProject(tx, e, item.title);
    if (m.conflict) throw new Error("match_conflict");
    if (m.isNew) {
      projectId = await nextProjectId(tx);
      const stage = /调研|调查|论证|咨询|征集|推介/.test(item.title) ? "调研/论证邀请"
        : /意向|需求/.test(item.title) ? "意向/需求已公告" : "采购已公告";
      await tx`
        INSERT INTO tender.projects (id, name, buyer, region, stage, round_status, current_round,
                              announce_date, lot_type, include_flag, verify_status, data_year)
        VALUES (${projectId}, ${item.title.slice(0, 120)}, ${e.buyer}, null, ${stage}, '进行中', 'R1',
                ${item.announced_on}, ${e.lot_type}, '纳入', '待核验', ${String(new Date().getFullYear())})`;
      isNewProject = true;
    } else {
      projectId = m.projectId;
    }
  }

  let version = 1;
  let logicalId: string;
  if (prev.length) {
    logicalId = prev[0].logical_event_id;
    version = prev[0].version + 1;
    await tx`UPDATE tender.events SET current = false WHERE logical_event_id = ${logicalId} AND current`;
    await tx`
      INSERT INTO tender.events (project_id, seq_in_project, event_type, announced_on, title, amount_wan,
                          announcement_id, url, source, event_key, logical_event_id, version, supersedes, current)
      SELECT ${projectId}, coalesce(max(seq_in_project), 0) + 1, ${kind}, ${item.announced_on}, ${item.title},
             null, null, ${item.url}, ${item.source}, ${item.event_key}, ${logicalId}, ${version}, ${item.event_key + ":v" + prev[0].version}, true
      FROM tender.events WHERE project_id = ${projectId} AND current`;
  } else {
    logicalId = uuid();
    await tx`
      INSERT INTO tender.events (project_id, seq_in_project, event_type, announced_on, title,
                          announcement_id, url, source, event_key, logical_event_id, version, current)
      SELECT ${projectId}, coalesce(max(seq_in_project), 0) + 1, ${kind}, ${item.announced_on}, ${item.title},
             null, ${item.url}, ${item.source}, ${item.event_key}, ${logicalId}, 1, true
      FROM tender.events WHERE project_id = ${projectId} AND current`;
  }

  // formal results land in lot_awards (candidates/proposed stay visible in events only)
  if (kind === "中标（成交）公告") {
    await tx`DELETE FROM tender.lot_awards WHERE project_id = ${projectId} AND amount_basis = 'formal_result' AND supplier_raw LIKE ${item.event_key + " %"}`;
    for (const a of e.awards.filter((x) => x.result_role === "formal" && x.supplier_text)) {
      await tx`
        INSERT INTO tender.lot_awards (project_id, event_id, lot_no, supplier_raw, supplier_role, amount_wan, amount_basis, verify_status)
        VALUES (${projectId}, (SELECT id FROM tender.events WHERE event_key = ${item.event_key} AND current),
                ${a.lot_ref}, ${a.supplier_text}, 'vendor', ${parseAmountWan(a.raw_amount_text)},
                'formal_result', ${e.confidence >= 0.8 ? "verified" : "unverified"})`;
    }
  }

  // three-node dates + stage recompute (deterministic)
  const nodes = await tx`
    SELECT min(announced_on) FILTER (WHERE event_type = '意向/需求公告' AND current) AS intent,
           min(announced_on) FILTER (WHERE event_type = '采购公告' AND current) AS announce,
           min(announced_on) FILTER (WHERE event_type = '中标（成交）公告' AND current) AS result
    FROM tender.events WHERE project_id = ${projectId}`;
  await tx`
    UPDATE tender.projects SET
      intent_date = coalesce(${nodes[0].intent}::date, intent_date),
      announce_date = coalesce(${nodes[0].announce}::date, announce_date),
      result_date = ${nodes[0].result}::date,
      stage = CASE WHEN ${nodes[0].result}::date IS NOT NULL THEN '结果已公告'
                   WHEN announce_date IS NOT NULL OR ${nodes[0].announce}::date IS NOT NULL THEN '采购已公告'
                   ELSE stage END,
      updated_at = now()
    WHERE id = ${projectId}`;

  // outbox: one notice per (project, event_type, version) — consumer lands in T6.
  // 新项目进入在途（意向/采购公告首现）标记为 lead_new，通知消费者即时推送新商机（T10 商机清单推送）。
  const outboxKind = isNewProject && (kind === "调研/论证邀请" || kind === "意向/需求公告" || kind === "采购公告") ? "lead_new" : kind;
  await tx`
    INSERT INTO tender.notification_outbox (dedupe_key, project_id, event_type, version, payload)
    VALUES (${"default:" + projectId + ":" + kind + ":v" + version}, ${projectId}, ${outboxKind}, ${version},
            ${JSON.stringify({ title: item.title, url: item.url, isNewProject })}::jsonb)
    ON CONFLICT (dedupe_key) DO NOTHING`;

  return { projectId, isNew: isNewProject };
}

export interface ProcessOutcome { id: number; status: "applied" | "review" | "retry" | "dead"; detail: string }

/** Process one claimed item end to end. Never throws: outcomes land in import_items.status. */
export async function processOne(): Promise<ProcessOutcome | null> {
  const item = await claimItem();
  if (!item) return null;

  const hash = item.content_text ? contentHash(item.content_text) : "";
  if (hash && hash !== item.content_hash) {
    await sql`UPDATE tender.import_items SET status = 'dead', error_code = 'hash_mismatch', updated_at = now() WHERE id = ${item.id}`;
    return { id: item.id, status: "dead", detail: "hash_mismatch" };
  }

  let extracted: Extracted;
  const raw = (await sql`SELECT extracted FROM tender.import_items WHERE id = ${item.id}`)[0]?.extracted;
  const pre: Extracted | null = raw ? (typeof raw === "string" ? JSON.parse(raw) : raw) : null;
  // Only trust intake-supplied extractions on the FIRST attempt: the retry path stores the failed
  // extraction here for debugging, and blindly reusing it would poison reprocessing.
  if (pre && item.attempts === 0 && (pre.awards !== undefined || pre.buyer !== undefined || pre.project_ref !== undefined)) {
    // The intake payload carried pre-extracted fields (collector mode / deterministic replay): skip the LLM.
    const v = validateExtracted(pre);
    extracted = v.cleaned;
  } else {
    try {
    const known = await sql`SELECT buyer FROM tender.projects WHERE id = (SELECT project_id FROM tender.events WHERE event_key = ${item.event_key} AND current LIMIT 1)`;
    const r = await extractAnnouncement({ title: item.title, contentText: item.content_text ?? item.title, knownBuyer: known[0]?.buyer ?? null });
    const v = validateExtracted(r.extracted);
    extracted = v.cleaned;
    if (v.problems.length) {
      await sql`UPDATE tender.import_items SET extracted = ${JSON.stringify({ problems: v.problems })}::jsonb WHERE id = ${item.id}`;
    }
    } catch (error) {
    const attempts = item.attempts + 1;
    const transient = !/parse|schema|Unknown model|disabled/i.test(String(error));
    const status = attempts >= MAX_ATTEMPTS ? "dead" : transient ? "retry" : "dead";
    await sql`UPDATE tender.import_items SET status = ${status}, attempts = ${attempts}, error_code = ${String(error).slice(0, 120)}, updated_at = now() WHERE id = ${item.id}`;
    return { id: item.id, status: status as ProcessOutcome["status"], detail: String(error).slice(0, 80) };
  }
  }

  try {
    const r = await sql.begin(async (tx) => applyItemTx(tx, item, extracted));
    await sql`UPDATE tender.import_items SET status = 'applied', extracted = ${JSON.stringify(extracted)}::jsonb, lease_until = NULL, updated_at = now() WHERE id = ${item.id}`;
    const notices = await sql`SELECT name AS title, buyer, region, current_round, announce_date::text::date IS NOT NULL AS has_announce FROM tender.projects WHERE id = ${r.projectId}`;
    if (notices.length) {
      const n = notices[0];
      await sendTenderDigest(
        n.has_announce ? "招采雷达新进展" : "招采雷达新机会",
        `${n.title ?? item.title}（${r.projectId}）\n${[n.buyer, n.region].filter(Boolean).join(" · ")}\n${(process.env.SITE_URL || "").replace(/\/$/, "")}/radar/${r.projectId}`,
      );
    }
    return { id: item.id, status: "applied", detail: r.isNew ? `new ${r.projectId}` : r.projectId };
  } catch (error) {
    const msg = String(error);
    const attempts = item.attempts + 1;
    const status = /match_conflict/.test(msg) || attempts >= MAX_ATTEMPTS ? "review" : "retry";
    await sql`UPDATE tender.import_items SET status = ${status}, attempts = ${attempts}, error_code = ${msg.slice(0, 120)}, extracted = ${JSON.stringify(extracted)}::jsonb, updated_at = now() WHERE id = ${item.id}`;
    return { id: item.id, status: status as ProcessOutcome["status"], detail: msg.slice(0, 80) };
  }
}

/** Worker entry: drain the queue; pg-boss only wakes us. */
export async function drainImportQueue(max = 200): Promise<number> {
  let n = 0;
  while (n < max) {
    const r = await processOne();
    if (!r) break;
    n += 1;
  }
  return n;
}
