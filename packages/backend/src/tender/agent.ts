// Tender radar answers for the agent surface (MCP tools): the same text a person sees on /radar,
// with project links. Read-only over the tender schema.
import { sql } from "../db.ts";

export interface TenderInboxArgs {
  bucket: "all" | "survey" | "intent" | "procuring" | "verify" | "resulted";
  region: string | null;
  lotType: string | null;
  limit: number;
  year?: number | null;
}

const BUCKET_CONDS: Record<string, { sql: string; params: string[] }> = {
  // "all" is the opportunity inbox: projects still worth acting on — history lives in "resulted".
  all: { sql: "NOT (p.stage = $1 OR p.round_status = $2)", params: ["结果已公告", "终止"] },
  survey: { sql: "p.stage = $1", params: ["调研/论证邀请"] },
  intent: { sql: "p.stage = $1", params: ["意向/需求已公告"] },
  procuring: { sql: "p.stage = $1", params: ["采购已公告"] },
  verify: { sql: "(p.verify_status = $1 OR (p.stage = $2 AND (p.round_status IS NULL OR p.round_status NOT LIKE '终止%')))", params: ["待核验", "核心节点待核验"] },
  resulted: { sql: "(p.stage = $1 OR p.round_status = $2)", params: ["结果已公告", "终止"] },
};
export const BUCKET_LABELS: Record<TenderInboxArgs["bucket"], string> = {
  all: "全部机会", survey: "调研/论证邀请", intent: "新意向/需求", procuring: "采购进行中", verify: "待核验", resulted: "中标/历史结果",
};

export async function tenderInboxItems(args: TenderInboxArgs) {
  const b = BUCKET_CONDS[args.bucket];
  const params = [...b.params];
  const conds = [b.sql];
  if (args.region) {
    params.push(args.region);
    conds.push(`p.region = $${params.length}`);
  }
  if (args.lotType) {
    params.push(args.lotType);
    conds.push(`p.lot_type = $${params.length}`);
  }
  if (args.year) {
    conds.push(`extract(year from coalesce(p.result_date, p.announce_date, p.intent_date)) = ${args.year}`);
  }
  // args.limit comes from a zod int schema, so inlining it is safe.
  return sql.unsafe(`
    SELECT p.id, p.name, p.buyer, p.region, p.stage, p.round_status, p.current_round,
           to_char(p.announce_date, 'YYYY-MM-DD') AS announce_date,
           to_char(p.result_date, 'YYYY-MM-DD') AS result_date,
           p.budget_wan, p.award_amount_wan, p.verify_status,
           a.supplier_raw AS supplier,
           to_char(e.last_date, 'YYYY-MM-DD') AS latest_event_date
    FROM tender.projects p
    LEFT JOIN LATERAL (SELECT x.supplier_raw FROM tender.lot_awards x WHERE x.project_id = p.id AND x.counts_as_award LIMIT 1) a ON true
    JOIN LATERAL (SELECT max(x.announced_on) AS last_date FROM tender.events x WHERE x.project_id = p.id) e ON true
    WHERE ${conds.join(" AND ")}
    ORDER BY e.last_date DESC NULLS LAST, p.id
    LIMIT ${args.limit}`, params);
}

export async function tenderInboxStats(args: TenderInboxArgs) {
  const b = BUCKET_CONDS[args.bucket];
  const params = [...b.params];
  const conds = [b.sql];
  if (args.region) { params.push(args.region); conds.push(`p.region = $${params.length}`); }
  if (args.lotType) { params.push(args.lotType); conds.push(`p.lot_type = $${params.length}`); }
  if (args.year) { conds.push(`extract(year from coalesce(p.result_date, p.announce_date, p.intent_date)) = ${args.year}`); }
  const rows = await sql.unsafe(`
    SELECT count(*) AS total,
           count(a.award_row) AS disclosed,
           coalesce(sum(a.award_row), 0) AS amount_total
    FROM tender.projects p
    LEFT JOIN LATERAL (SELECT sum(x.amount_wan) AS award_row FROM tender.lot_awards x WHERE x.project_id = p.id AND x.counts_as_award) a ON true
    WHERE ${conds.join(" AND ")}`, params);
  return { total: Number(rows[0].total), disclosed: Number(rows[0].disclosed), amountTotal: Number(rows[0].amount_total) };
}

const wan = (v: number | null | undefined) => (v == null ? null : `${Number(v).toFixed(2)}万`);

export function tenderInboxAnswer(args: TenderInboxArgs, items: Record<string, unknown>[], siteUrl: string): string {
  if (!items.length) {
    const scope = [args.region, args.lotType].filter(Boolean).join("、");
    return `招采雷达「${BUCKET_LABELS[args.bucket]}」${scope ? `（${scope}）` : ""}暂时没有项目。`;
  }
  const lines = items.map((i, n) => {
    const facts = [i.buyer, i.region, i.current_round ?? "R1", i.announce_date ?? i.latest_event_date, i.budget_wan != null ? `预算${wan(i.budget_wan as number)}` : null]
      .filter(Boolean).join(" · ");
    const award = i.result_date ? `结果 ${i.result_date}${i.award_amount_wan != null ? ` ${wan(i.award_amount_wan as number)}` : ""}${i.supplier ? ` · ${i.supplier}` : ""}` : null;
    return `${n + 1}. ${i.name}（${i.id}）\n   ${facts}${award ? `\n   ${award}` : ""}\n   ${siteUrl}/radar/${i.id}`;
  });
  return `招采雷达「${BUCKET_LABELS[args.bucket]}」共 ${items.length} 个项目：\n\n${lines.join("\n")}\n\n以上为公开招采情报，跟进前请以原公告链接核实。`;
}

export async function tenderProjectDetail(id: string) {
  const projects = await sql`
    SELECT p.id, p.name, p.buyer, p.region, p.purchase_mode, p.stage, p.round_status, p.current_round,
           to_char(p.intent_date, 'YYYY-MM-DD') AS intent_date,
           to_char(p.announce_date, 'YYYY-MM-DD') AS announce_date,
           to_char(p.result_date, 'YYYY-MM-DD') AS result_date,
           p.budget_wan, p.award_amount_wan, p.verify_status, p.verify_note,
           a.supplier_raw AS supplier, a.supplier_role AS supplier_role
    FROM tender.projects p
    LEFT JOIN LATERAL (SELECT x.supplier_raw, x.supplier_role FROM tender.lot_awards x WHERE x.project_id = p.id LIMIT 1) a ON true
    WHERE p.id = ${id}`;
  if (!projects.length) return null;
  const events = await sql`
    SELECT to_char(announced_on, 'YYYY-MM-DD') AS announced_on, event_type, title, amount_wan, url
    FROM tender.events WHERE project_id = ${id}
    ORDER BY announced_on ASC NULLS LAST, seq_in_project ASC`;
  return { project: projects[0], events };
}

export function tenderProjectAnswer(p: Record<string, unknown>, events: Record<string, unknown>[], siteUrl: string): string {
  const facts = [
    p.buyer && `单位 ${p.buyer}`,
    p.region,
    p.current_round ?? "R1",
    p.announce_date && `采购公告 ${p.announce_date}`,
    p.result_date && `结果 ${p.result_date}`,
    p.budget_wan != null && `预算 ${wan(p.budget_wan as number)}`,
    p.award_amount_wan != null && `中标 ${wan(p.award_amount_wan as number)}`,
    p.supplier && `供应商 ${p.supplier}`,
  ].filter(Boolean).join(" · ");
  const timeline = events.map((e) => `- ${e.announced_on ?? "日期未知"} ${e.event_type}：${e.title}`).join("\n");
  const note = p.verify_status === "待核验" && p.verify_note ? `\n\n待核验：${p.verify_note}` : "";
  return `${p.name}（${p.id}）\n${facts}\n\n事件时间线：\n${timeline}\n\n${siteUrl}/radar/${p.id}${note}\n跟进前请以原公告链接核实。`;
}
