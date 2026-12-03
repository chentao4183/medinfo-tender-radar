// First-party tender radar API (/api/tender/*). Read-only over the tender schema.
// LAN-internal for now; gating can come with the disposition features.
// Dynamic filters compose via sql.unsafe with explicit $n placeholders: this postgres.js
// build has no sql.join, and parameter order is deterministic (bucket params first).
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { sql } from "@medinfo/backend/db";
import { daysBetween } from "@medinfo/backend/tender/deadlines";
import { reviewPendingCount } from "@medinfo/backend/tender/disposition";
import { sendProblem } from "../http/respond.ts";

const BUCKETS = new Set(["all", "survey", "intent", "procuring", "verify", "resulted", "following"]);
const ID_RE = /^P\d{3,5}$/;
const COMPETITOR_SORTS = new Set(["amount", "count", "projects", "latest"]);
const LEAD_SORTS = new Set(["budget", "latest", "deadline"]);

// 下一行动截止（reg/bid 中最近的未来值）：date 精度按「截至当日」= 北京时间当日 23:59:59。
const NEXT_DL_SQL = `LEAST(
        nullif(p.deadline->'reg'->>'at','')::timestamptz,
        (nullif(p.deadline->'reg'->>'on','')::date)::timestamp AT TIME ZONE 'Asia/Shanghai' + interval '1 day' - interval '1 second',
        nullif(p.deadline->'bid'->>'at','')::timestamptz,
        (nullif(p.deadline->'bid'->>'on','')::date)::timestamp AT TIME ZONE 'Asia/Shanghai' + interval '1 day' - interval '1 second'
      )`;

// Bucket conditions assume their parameters are pushed first ($1..).
// "all" is the opportunity inbox: projects still worth acting on — history lives in "resulted".
const BUCKET_PARAMS: Record<string, string[]> = {
  following: ["following"],
  all: ["结果已公告", "终止"],
  intent: ["意向/需求已公告"],
  survey: ["调研/论证邀请"],
  procuring: ["采购已公告"],
  verify: ["待核验", "核心节点待核验"],
  resulted: ["结果已公告", "终止"],
};
const BUCKET_CONDS: Record<string, string> = {
  following: "dsp.user_state = $1",
  all: "NOT (p.stage = $1 OR p.round_status = $2)",
  intent: "p.stage = $1",
  survey: "p.stage = $1",
  procuring: "p.stage = $1",
  verify: "(p.verify_status = $1 OR (p.stage = $2 AND (p.round_status IS NULL OR p.round_status NOT LIKE '终止%')))",
  resulted: "(p.stage = $1 OR p.round_status = $2)",
};

function buildWhere(bucket: string, region: string | null, lotType: string | null, text: string | null) {
  const params: string[] = [];
  const conds: string[] = [];
  const bParams = BUCKET_PARAMS[bucket];
  if (bParams) {
    params.push(...bParams);
    conds.push(BUCKET_CONDS[bucket]);
  }
  if (region) {
    params.push(region);
    conds.push(`p.region = $${params.length}`);
  }
  if (lotType) {
    params.push(lotType);
    conds.push(`p.lot_type = $${params.length}`);
  }
  if (text) {
    const like = `%${text}%`;
    params.push(like);
    conds.push(`p.name ILIKE $${params.length}`);
    params.push(like);
    conds.push(`p.buyer ILIKE $${params.length}`);
  }
  return { clause: conds.length ? `WHERE ${conds.join(" AND ")}` : "", params };
}

export function registerTender(app: FastifyInstance) {
  app.get("/api/tender/inbox", async (req: FastifyRequest, reply: FastifyReply) => {
    const q = (req.query ?? {}) as Record<string, string>;
    const bucket = BUCKETS.has(q.bucket ?? "all") ? (q.bucket ?? "all") : "all";
    const region = q.region?.trim() || null;
    const lotType = q.lot_type?.trim() || null;
    const text = q.q?.trim().slice(0, 100) || null;
    const page = Math.min(Math.max(Number.parseInt(q.page ?? "1", 10) || 1, 1), 200);
    const pageSize = Math.min(Math.max(Number.parseInt(q.page_size ?? "20", 10) || 20, 1), 100);

    const { clause, params } = buildWhere(bucket, region, lotType, text);
    const totalRows = await sql.unsafe(`SELECT count(*) AS n FROM tender.projects p
    LEFT JOIN LATERAL (SELECT d.user_state FROM tender.dispositions d WHERE d.project_id = p.id) dsp ON true ${clause}`, params);
    const total = Number(totalRows[0]?.n ?? 0);
    const items = await sql.unsafe(`
      SELECT p.id, p.name, p.buyer, p.region, p.lot_type, p.stage, p.round_status, p.current_round,
             to_char(p.intent_date, 'YYYY-MM-DD') AS intent_date,
             to_char(p.announce_date, 'YYYY-MM-DD') AS announce_date,
             to_char(p.result_date, 'YYYY-MM-DD') AS result_date,
             p.budget_wan, p.award_amount_wan, p.verify_status,
             a.supplier_raw AS supplier,
             to_char(e.last_date, 'YYYY-MM-DD') AS latest_event_date
      FROM tender.projects p
      LEFT JOIN LATERAL (SELECT d.user_state FROM tender.dispositions d WHERE d.project_id = p.id) dsp ON true
      LEFT JOIN LATERAL (SELECT x.supplier_raw FROM tender.lot_awards x WHERE x.project_id = p.id AND x.counts_as_award LIMIT 1) a ON true
      JOIN LATERAL (SELECT max(x.announced_on) AS last_date FROM tender.events x WHERE x.project_id = p.id) e ON true
      ${clause}
      ORDER BY e.last_date DESC NULLS LAST, p.id
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, params);
    const stages = await sql`SELECT stage, count(*) AS n FROM tender.projects GROUP BY stage ORDER BY n DESC`;
    const regions = await sql`SELECT region, count(*) AS n FROM tender.projects WHERE region IS NOT NULL GROUP BY region ORDER BY n DESC LIMIT 15`;
    const lotTypes = await sql`SELECT lot_type, count(*) AS n FROM tender.projects WHERE lot_type IS NOT NULL GROUP BY lot_type ORDER BY n DESC`;
    // 待核验入口数与 /radar/review 审核队列同口径（verify_status='待核验' 或已有结果日期但无正式中标记录）
    const verifyPending = await reviewPendingCount();
    return reply.header("Cache-Control", "no-store").send({
      bucket, region, lotType, q: text, page, pageSize, total,
      pageCount: Math.max(Math.ceil(total / pageSize), 1),
      items,
      facets: {
        stages: stages.map((r) => ({ stage: r.stage, n: Number(r.n) })),
        regions: regions.map((r) => ({ region: r.region, n: Number(r.n) })),
        lotTypes: lotTypes.map((r) => ({ lotType: r.lot_type, n: Number(r.n) })),
        verifyPending,
      },
    });
  });

  // 竞品视图：按正式中标供应商聚合（口径=公开中标可观察下限，仅 counts_as_award 正式中标计业绩，
  // 与本地业绩透视表一致）。供应商原文经 company_aliases 归一到档案公司（tender.companies），
  // 未建档供应商按原文归集；返回业务形态/参保人数/档案地区等档案字段。
  app.get("/api/tender/competitors", async (req: FastifyRequest, reply: FastifyReply) => {
    const q = (req.query ?? {}) as Record<string, string>;
    const sort = COMPETITOR_SORTS.has(q.sort ?? "") ? (q.sort as string) : "amount";
    const text = q.q?.trim().slice(0, 100) || null;
    const page = Math.min(Math.max(Number.parseInt(q.page ?? "1", 10) || 1, 1), 200);
    const pageSize = Math.min(Math.max(Number.parseInt(q.page_size ?? "20", 10) || 20, 1), 100);

    const textConds = ` AND (a.supplier_raw ILIKE $1 OR c.name ILIKE $1)`;
    const params: string[] = text ? [`%${text}%`] : [];
    const totalRows = await sql.unsafe(`
      SELECT count(DISTINCT COALESCE(c.name, a.supplier_raw)) AS n
      FROM tender.lot_awards a
      JOIN tender.projects p ON p.id = a.project_id
      LEFT JOIN tender.company_aliases ca ON ca.alias = a.supplier_raw
      LEFT JOIN tender.companies c ON c.id = ca.company_id
      WHERE a.counts_as_award = true AND a.supplier_raw IS NOT NULL AND a.supplier_raw <> ''
      ${text ? textConds : ""}`, params);
    const total = Number(totalRows[0]?.n ?? 0);

    const order =
      sort === "count" ? "award_count DESC"
      : sort === "projects" ? "project_count DESC"
      : sort === "latest" ? "latest_result DESC NULLS LAST"
      : "amount_wan DESC NULLS LAST";
    const items = await sql.unsafe(`
      SELECT COALESCE(c.name, a.supplier_raw) AS supplier,
             bool_or(c.id IS NOT NULL) AS is_filed,
             min(array_to_string(c.biz_forms, '·')) AS biz_forms,
             min(c.external_refs->>'参保人数') AS employees,
             min(c.region) AS company_region,
             count(*) AS award_count,
             count(DISTINCT a.project_id) AS project_count,
             sum(a.amount_wan) AS amount_wan,
             count(a.amount_wan) AS amount_known,
             array_agg(DISTINCT p.region) FILTER (WHERE p.region IS NOT NULL) AS regions,
             to_char(max(p.result_date), 'YYYY-MM-DD') AS latest_result,
             to_char(min(p.result_date), 'YYYY-MM-DD') AS first_result
      FROM tender.lot_awards a
      JOIN tender.projects p ON p.id = a.project_id
      LEFT JOIN tender.company_aliases ca ON ca.alias = a.supplier_raw
      LEFT JOIN tender.companies c ON c.id = ca.company_id
      WHERE a.counts_as_award = true AND a.supplier_raw IS NOT NULL AND a.supplier_raw <> ''
      ${text ? textConds : ""}
      GROUP BY COALESCE(c.name, a.supplier_raw)
      ORDER BY ${order}
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, params);

    const sumRows = await sql.unsafe(`
      SELECT count(*) AS awards, count(DISTINCT COALESCE(c.name, a.supplier_raw)) AS suppliers,
             sum(a.amount_wan) AS amount, count(a.amount_wan) AS amount_known
      FROM tender.lot_awards a
      JOIN tender.projects p ON p.id = a.project_id
      LEFT JOIN tender.company_aliases ca ON ca.alias = a.supplier_raw
      LEFT JOIN tender.companies c ON c.id = ca.company_id
      WHERE a.counts_as_award = true AND a.supplier_raw IS NOT NULL AND a.supplier_raw <> ''
      ${text ? textConds : ""}`, params);
    const s = sumRows[0];
    const awards = Number(s?.awards ?? 0);
    const amount = s?.amount == null ? null : Number(s.amount);
    const amountKnown = Number(s?.amount_known ?? 0);
    return reply.header("Cache-Control", "no-store").send({
      sort, q: text, page, pageSize, total,
      pageCount: Math.max(Math.ceil(total / pageSize), 1),
      items,
      summary: {
        suppliers: Number(s?.suppliers ?? 0),
        awards,
        amountWan: amount,
        amountKnown,
        disclosureRate: awards > 0 ? Number((amountKnown / awards).toFixed(3)) : null,
      },
    });
  });

  // 商机清单：在途项目（调研/意向/采购已公告且进行中或待核验），预算/最新动态/临近截止三种排序，厂商 B 角度。
  // 预算披露=可观察下限；合计仅统计披露预算的项目。临近截止按「下一行动截止」升序（未来在前、已过期次之、无截止垫底）。
  app.get("/api/tender/leads", async (req: FastifyRequest, reply: FastifyReply) => {
    const q = (req.query ?? {}) as Record<string, string>;
    const sort = LEAD_SORTS.has(q.sort ?? "") ? (q.sort as string) : "budget";
    const region = q.region?.trim() || null;
    const lotType = q.lot_type?.trim() || null;
    const text = q.q?.trim().slice(0, 100) || null;
    const page = Math.min(Math.max(Number.parseInt(q.page ?? "1", 10) || 1, 1), 200);
    const pageSize = Math.min(Math.max(Number.parseInt(q.page_size ?? "20", 10) || 20, 1), 100);

    const conds = ["p.stage IN ('调研/论证邀请','意向/需求已公告','采购已公告')", "p.round_status IN ('进行中','待核验')"];
    const params: string[] = [];
    if (region) {
      params.push(region);
      conds.push(`p.region = $${params.length}`);
    }
    if (lotType) {
      params.push(lotType);
      conds.push(`p.lot_type = $${params.length}`);
    }
    if (text) {
      const like = `%${text}%`;
      params.push(like);
      conds.push(`(p.name ILIKE $${params.length} OR p.buyer ILIKE $${params.length})`);
    }
    const where = `WHERE ${conds.join(" AND ")}`;
    const order =
      sort === "latest"
        ? "latest_event DESC NULLS LAST, announce_date DESC NULLS LAST, id"
        : sort === "deadline"
        ? "CASE WHEN next_dl IS NULL THEN 2 WHEN next_dl >= now() THEN 0 ELSE 1 END ASC, next_dl ASC NULLS LAST, id"
        : "budget_wan DESC NULLS LAST, announce_date DESC NULLS LAST, id";

    const totalRows = await sql.unsafe(`SELECT count(*) AS n FROM tender.projects p ${where}`, params);
    const total = Number(totalRows[0]?.n ?? 0);
    const items = await sql.unsafe(`
      SELECT id, name, buyer, region, lot_type, stage, round_status, current_round,
             budget_wan, intent_date, announce_date, event_count, latest_event, latest_title, deadline
      FROM (
        SELECT p.id, p.name, p.buyer, p.region, p.lot_type, p.stage, p.round_status, p.current_round,
             p.budget_wan, p.deadline,
             to_char(p.intent_date, 'YYYY-MM-DD') AS intent_date,
             to_char(p.announce_date, 'YYYY-MM-DD') AS announce_date,
             (SELECT count(*) FROM tender.events e WHERE e.project_id = p.id) AS event_count,
             (SELECT to_char(max(x.announced_on), 'YYYY-MM-DD') FROM tender.events x WHERE x.project_id = p.id) AS latest_event,
             (SELECT x.title FROM tender.events x WHERE x.project_id = p.id
               ORDER BY x.announced_on DESC NULLS LAST, x.seq_in_project DESC LIMIT 1) AS latest_title,
             ${NEXT_DL_SQL} AS next_dl
        FROM tender.projects p ${where}
      ) t
      ORDER BY ${order}
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`, params);
    const sumRows = await sql.unsafe(`
      SELECT count(*) AS n, count(p.budget_wan) AS budget_known, sum(p.budget_wan) AS budget_total
      FROM tender.projects p ${where}`, params);
    const s = sumRows[0];
    // 筛选器可选值：全量在途口径下的地区/标的类型分布（不随当前筛选收窄，避免选项消失）
    const regionFacets = await sql`
      SELECT region, count(*) AS n FROM tender.projects
      WHERE stage IN ('调研/论证邀请','意向/需求已公告','采购已公告')
        AND round_status IN ('进行中','待核验') AND region IS NOT NULL
      GROUP BY region ORDER BY n DESC LIMIT 30`;
    const lotTypeFacets = await sql`
      SELECT lot_type, count(*) AS n FROM tender.projects
      WHERE stage IN ('调研/论证邀请','意向/需求已公告','采购已公告')
        AND round_status IN ('进行中','待核验') AND lot_type IS NOT NULL
      GROUP BY lot_type ORDER BY n DESC`;
    return reply.header("Cache-Control", "no-store").send({
      sort, region, lotType, q: text, page, pageSize, total,
      pageCount: Math.max(Math.ceil(total / pageSize), 1),
      items,
      facets: {
        regions: regionFacets.map((r) => ({ region: r.region, n: Number(r.n) })),
        lotTypes: lotTypeFacets.map((r) => ({ lotType: r.lot_type, n: Number(r.n) })),
      },
      summary: {
        leads: Number(s?.n ?? 0),
        budgetKnown: Number(s?.budget_known ?? 0),
        budgetTotalWan: s?.budget_total == null ? null : Number(s.budget_total),
      },
    });
  });

  // 商机看板聚合（UI-20261107-01 区域经营版）：统计、省计数、明细、等结果与临近截止由同一批
  // 查询派生，页头与明细恒等（有效商机 = 调研 + 意向 + 采购在途）。等结果不进商机统计；
  // verifyPending 为审核队列全队列口径（disposition.reviewPendingCount），不在有效商机子集内计数。
  app.get("/api/tender/leads/board", async (_req, reply: FastifyReply) => {
    const rows = await sql<Record<string, unknown>[]>`
      SELECT p.id, p.name, p.buyer, p.region, p.lot_type, p.stage, p.round_status, p.current_round,
             p.budget_wan, p.verify_status, p.deadline, p.expected_proc_time,
             (SELECT to_char(max(x.announced_on), 'YYYY-MM-DD') FROM tender.events x WHERE x.project_id = p.id) AS latest_event,
             (SELECT x.event_type FROM tender.events x WHERE x.project_id = p.id
               ORDER BY x.announced_on DESC NULLS LAST, x.seq_in_project DESC LIMIT 1) AS latest_event_type,
             (SELECT x.title FROM tender.events x WHERE x.project_id = p.id
               ORDER BY x.announced_on DESC NULLS LAST, x.seq_in_project DESC LIMIT 1) AS latest_title
      FROM tender.projects p
      WHERE p.stage IN ('调研/论证邀请','意向/需求已公告','采购已公告')
        AND p.round_status IN ('进行中','待核验')`;
    // 维保/升级类不是投标机会：主漏斗剥离，单独计数（复盘评审 2026-11-08 P0-1）
    const maintenanceRows = rows.filter((r) => String(r.lot_type ?? "").includes("维保"));
    const oppRows = rows.filter((r) => !String(r.lot_type ?? "").includes("维保"));
    const STAGE_KEY: Record<string, "survey" | "intent" | "proc"> = {
      "调研/论证邀请": "survey", "意向/需求已公告": "intent", "采购已公告": "proc",
    };
    const nowBj = new Date(Date.now() + 8 * 3600_000).toISOString();
    const today = nowBj.slice(0, 10);
    const nowHM = nowBj.slice(11, 16);
    type Row = {
      id: string; name: string; buyer: string | null; region: string; stageKey: "survey" | "intent" | "proc";
      stage: string; round: string | null; budgetWan: number | null; verifyStatus: string; expectedProcTime: string | null; expectedExpired: boolean;
      deadline: Record<string, unknown> | null; latestTitle: string | null;
    };
    const stats = {
      total: 0, survey: 0, intent: 0, proc: 0,
      budgetTotalWan: 0, deadlineKnown: 0, deadlinePending: 0, verifyPending: 0,
    };
    const regionMap = new Map<string, {
      region: string; counts: Record<string, number>; budgetWan: number; rows: Row[];
    }>();
    const awaiting: Array<Row & { reason: string }> = [];
    const doubtful: Array<Row & { reason: string }> = [];
    const upcoming: Array<{
      id: string; name: string; kind: "reg" | "bid"; daysLeft: number;
      datePart: string; time: string | null; precision: "date" | "minute"; stage: "survey" | "intent" | "proc";
    }> = [];
    for (const raw of oppRows) {
      const stageKey = STAGE_KEY[String(raw.stage)] ?? "proc";
      const deadline = typeof raw.deadline === "string" ? JSON.parse(raw.deadline) : raw.deadline;
      const row: Row = {
        id: String(raw.id), name: String(raw.name), buyer: (raw.buyer as string) ?? null,
        region: String(raw.region ?? "").trim() || "未标注", stageKey,
        stage: String(raw.stage), round: (raw.current_round as string) ?? null,
        budgetWan: raw.budget_wan == null ? null : Number(raw.budget_wan),
        verifyStatus: String(raw.verify_status ?? ""), deadline,
        latestTitle: (raw.latest_title as string) ?? null,
        expectedProcTime: (raw.expected_proc_time as string) ?? null,
        expectedExpired: (() => {
          const ept = String(raw.expected_proc_time ?? "");
          if (!ept || (stageKey !== "intent" && stageKey !== "survey")) return false;
          const end = ept.split("~").pop() ?? "";
          return /^\d{4}-\d{2}$/.test(end) && end < today.slice(0, 7);
        })(),
      };

      // 截止覆盖（仅采购窗口期计入已知/待补）；临近截止 = 未来 7 天内最近的行动截止
      const nodes = (deadline && deadline.status !== "terminated"
        ? (["reg", "bid"] as const)
          .map((kind) => [kind, deadline[kind]] as const)
          .filter(([, n]) => n && typeof n === "object")
        : []);
      let next: { kind: "reg" | "bid"; daysLeft: number; datePart: string; time: string | null; precision: "date" | "minute" } | null = null;
      let expired = false;
      for (const [kind, n] of nodes) {
        const datePart = String(n.on ?? n.at ?? "").slice(0, 10);
        if (!datePart) continue;
        const daysLeft = daysBetween(today, datePart);
        if (daysLeft < 0 || (daysLeft === 0 && n.at && nowHM > n.at.slice(11, 16))) { expired = true; continue; }
        if (!next || daysLeft < next.daysLeft) {
          next = {
            kind, daysLeft, datePart,
            time: n.at ? n.at.slice(11, 16) : null,
            precision: n.precision === "minute" ? "minute" : "date",
          };
        }
      }

      // 终止/废标项目（deadline.status=terminated）不是商机也不是等结果：跳过该行，
      // 看板其余行不受影响（台账与中标档案可见生命周期；T2 评审 S1-2）
      if (deadline && deadline.status === "terminated") {
        continue;
      }

      // 推进跟踪：候选/合同公示（采购）或调研截止已过（调研）——移出商机统计与省份分组。
      // 仅当不存在未来截止（!next）才算「截止已过」：报名过期但递交未过的项目仍是有效商机（T2 评审 S1-1）
      const announced = raw.latest_event_type === "候选结果公示" || raw.latest_event_type === "合同公告";
      if (announced || (!next && expired && (stageKey === "proc" || stageKey === "survey"))) {
        awaiting.push({
          ...row,
          reason: announced ? "候选/合同公示" : stageKey === "survey" ? "调研已截止·等立项" : "截止已过",
        });
        continue;
      }

      // 存疑（DATA-20261107-02 A/C 段）：采购窗口期无递交截止、或调研论证无报名/方案截止，
      // 且最新公告满 14 天——不再计入有效商机，线索保留在存疑抽屉（人工可循链接复核或补人工值）
      if ((stageKey === "proc" || stageKey === "survey") && !next) {
        const latestAge = raw.latest_event ? daysBetween(String(raw.latest_event).slice(0, 10), today) : null;
        if (latestAge === null) {
          // 最新公告缺失 ≠ 超 14 天：单独归因，不套用 14 天口径（T2 评审 S2）
          doubtful.push({
            ...row,
            reason: stageKey === "proc" ? "无截止且最新公告缺失，需人工核验" : "未识别截止且最新公告缺失，需人工核验",
          });
          continue;
        }
        if (latestAge > 14) {
          doubtful.push({
            ...row,
            reason: stageKey === "proc"
              ? `公告满14天未获取到截止（最新公告 ${raw.latest_event}）`
              : `未识别调研报名/方案截止时间，需核验（最新公告 ${raw.latest_event}）`,
          });
          continue;
        }
      }

      stats.total++;
      stats[stageKey]++;
      if (row.budgetWan != null) stats.budgetTotalWan += row.budgetWan;
      let agg = regionMap.get(row.region);
      if (!agg) {
        agg = { region: row.region, counts: { survey: 0, intent: 0, proc: 0 }, budgetWan: 0, rows: [] };
        regionMap.set(row.region, agg);
      }
      agg.counts[stageKey]++;
      if (row.budgetWan != null) agg.budgetWan += row.budgetWan;
      agg.rows.push(row);

      if (stageKey === "proc") {
        if (next) stats.deadlineKnown++; else stats.deadlinePending++;
      }
      if (next && next.daysLeft <= 7) {
        upcoming.push({ id: row.id, name: row.name, kind: next.kind, daysLeft: next.daysLeft, datePart: next.datePart, time: next.time, precision: next.precision, stage: stageKey });
      }
    }
    // 待核验 chip 用审核队列全队列口径（与 /radar/review 同源），不在有效商机子集内计数
    stats.verifyPending = await reviewPendingCount();
    const regions = [...regionMap.values()]
      .map((g) => ({ ...g, budgetWan: Math.round(g.budgetWan * 100) / 100 }))
      .sort((a, b) => b.rows.length - a.rows.length);
    upcoming.sort((a, b) => a.daysLeft - b.daysLeft);
    return reply.header("Cache-Control", "no-store").send({
      stats: { ...stats, budgetTotalWan: Math.round(stats.budgetTotalWan * 100) / 100 },
      regions, awaiting: { count: awaiting.length, rows: awaiting },
      doubtful: { count: doubtful.length, rows: doubtful },
      maintenance: {
        count: maintenanceRows.length,
        rows: maintenanceRows.map((r) => ({
          id: String(r.id), name: String(r.name), buyer: (r.buyer as string) ?? null,
          region: String(r.region ?? ""), stage: String(r.stage ?? ""), lotType: String(r.lot_type ?? ""),
          budgetWan: r.budget_wan == null ? null : Number(r.budget_wan),
        })),
      },
      upcoming: upcoming.slice(0, 8),
    });
  });

  app.get("/api/tender/projects/:id", async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    if (!ID_RE.test(id)) return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "bad project id" });
    const rows = await sql`
      SELECT id, orig_ref, ref_normalized, name, buyer, region, purchase_mode, lot_tag, stage,
             round_status, current_round,
             to_char(intent_date, 'YYYY-MM-DD') AS intent_date,
             to_char(announce_date, 'YYYY-MM-DD') AS announce_date,
             to_char(result_date, 'YYYY-MM-DD') AS result_date,
             change_count, duration_days, budget_wan, award_amount_wan, award_ratio,
             agency, latest_url, data_year, lot_type, include_flag, verify_status,
             verify_note, to_char(next_review_on, 'YYYY-MM-DD') AS next_review_on, remarks, deadline,
             (SELECT x.title FROM tender.events x WHERE x.project_id = p.id
               ORDER BY x.announced_on DESC NULLS LAST, x.seq_in_project DESC LIMIT 1) AS latest_title
      FROM tender.projects p WHERE p.id = ${id}`;
    if (!rows.length) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "no such project" });
    const events = await sql`
      SELECT seq_in_project, event_type, raw_stage, to_char(announced_on, 'YYYY-MM-DD') AS announced_on,
             title, amount_wan, announcement_id, url, source, change_kind, round_tag, lot_tag,
             event_key, cand_group, relation_verdict
      FROM tender.events WHERE project_id = ${id}
      ORDER BY announced_on ASC NULLS LAST, seq_in_project ASC`;
    const awards = await sql`
      SELECT supplier_raw, supplier_role, amount_wan, amount_basis, counts_as_award, verify_status
      FROM tender.lot_awards WHERE project_id = ${id}`;
    const dispositions = await sql`
      SELECT user_state, next_action, to_char(next_on, 'YYYY-MM-DD') AS next_on, note, result,
             to_char(updated_at, 'YYYY-MM-DD HH24:MI') AS updated_at
      FROM tender.dispositions WHERE project_id = ${id}`;
    const actions = await sql`
      SELECT id, action, to_char(action_on, 'YYYY-MM-DD') AS action_on, note,
             to_char(created_at, 'YYYY-MM-DD HH24:MI') AS created_at
      FROM tender.action_log WHERE project_id = ${id} ORDER BY id DESC`;
    return reply.header("Cache-Control", "no-store").send({
      project: rows[0], events, awards,
      disposition: dispositions[0] ? { ...dispositions[0], acted: actions.length > 0 } : null,
      actions,
    });
  });

  // V2 工作台统计：本周新增机会（口径=本周一（Asia/Shanghai）0 点以来新公告事件数及其涉及项目数）。
  app.get("/api/tender/stats/weekly", async (_req, reply: FastifyReply) => {
    const rows = await sql`
      WITH w AS (
        SELECT date_trunc('week', now() AT TIME ZONE 'Asia/Shanghai')::date AS start
      )
      SELECT to_char(w.start, 'YYYY-MM-DD') AS week_start,
             (SELECT count(*) FROM tender.events e WHERE e.announced_on >= w.start) AS announced_events,
             (SELECT count(DISTINCT e.project_id) FROM tender.events e WHERE e.announced_on >= w.start) AS projects_touched
      FROM w`;
    const r = rows[0];
    return reply.header("Cache-Control", "no-store").send({
      weekStart: r?.week_start ?? null,
      announcedEvents: Number(r?.announced_events ?? 0),
      projectsTouched: Number(r?.projects_touched ?? 0),
    });
  });

  // V3 工作台透视：近 N 天每日新公告事件数与涉及项目数（Asia/Shanghai 自然日，含今天）。
  app.get("/api/tender/stats/daily", async (req: FastifyRequest, reply: FastifyReply) => {
    const q = (req.query ?? {}) as Record<string, string>;
    const days = Math.min(Math.max(Number.parseInt(q.days ?? "30", 10) || 30, 7), 90);
    const rows = await sql`
      WITH span AS (
        SELECT generate_series(
          (now() AT TIME ZONE 'Asia/Shanghai')::date - ${days - 1}::int,
          (now() AT TIME ZONE 'Asia/Shanghai')::date,
          interval '1 day'
        )::date AS day
      )
      SELECT to_char(span.day, 'YYYY-MM-DD') AS day,
             count(e.id) AS events,
             count(DISTINCT e.project_id) AS projects
      FROM span
      LEFT JOIN tender.events e ON e.announced_on::date = span.day
      GROUP BY span.day
      ORDER BY span.day`;
    return reply.header("Cache-Control", "no-store").send({
      days,
      windowStart: rows[0]?.day ?? null,
      series: rows.map((r) => ({ day: r.day, events: Number(r.events), projects: Number(r.projects) })),
    });
  });

  // V2 工作台待办：我的下一步（dispositions.next_action 非空，按 next_on 升序，无日期的排后）。
  app.get("/api/tender/next-actions", async (req: FastifyRequest, reply: FastifyReply) => {
    const q = (req.query ?? {}) as Record<string, string>;
    const limit = Math.min(Math.max(Number.parseInt(q.limit ?? "5", 10) || 5, 1), 20);
    const totalRows = await sql`
      SELECT count(*) AS n FROM tender.dispositions d
      WHERE d.next_action IS NOT NULL AND trim(d.next_action) <> ''`;
    const total = Number(totalRows[0]?.n ?? 0);
    const items = await sql`
      SELECT p.id, p.name, p.buyer, p.region, p.stage, p.round_status, p.verify_status,
             d.next_action, to_char(d.next_on, 'YYYY-MM-DD') AS next_on, d.user_state
      FROM tender.dispositions d
      JOIN tender.projects p ON p.id = d.project_id
      WHERE d.next_action IS NOT NULL AND trim(d.next_action) <> ''
      ORDER BY d.next_on ASC NULLS LAST, p.id
      LIMIT ${limit}`;
    return reply.header("Cache-Control", "no-store").send({ total, items });
  });
}
