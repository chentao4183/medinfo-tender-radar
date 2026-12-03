import { Link, useLoaderData } from "react-router";
import { useMemo } from "react";
import type { Route } from "./+types/radar-awaiting";
import { cachedPage, loadOr404 } from "../lib/api.server";
import { KEYS, isRecordOfBooleans, useSessionState } from "../lib/local-state";
import { displayTitle, wan } from "../lib/format";
import { beijingToday, type DeadlineInfo, type NextAction } from "../lib/deadlines";
import { BOARD_STAGE_LABEL } from "../lib/stages";

export const handle = { tab: "radar" as const, name: "推进跟踪" };
export { pageHeaders as headers } from "../lib/api.server";

const STAGE_TAG: Record<string, string> = {
  survey: "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-200",
  intent: "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-200",
  proc: "bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-200",
};
const STAGE_LABEL: Record<string, string> = {
  survey: BOARD_STAGE_LABEL.survey, intent: BOARD_STAGE_LABEL.intent, proc: BOARD_STAGE_LABEL.proc,
};
const STAGE_DOT: Record<string, string> = {
  survey: "bg-purple-500", intent: "bg-blue-500", proc: "bg-orange-500",
};
// 筛选 chip 用项目原因（既有三分类），不用阶段——原因才是动作的依据（Codex 评审）
const REASON_CHIP_IDLE: Record<string, string> = {
  cand: "bg-teal-100 text-teal-700 hover:bg-teal-200 dark:bg-teal-900/50 dark:text-teal-200 dark:hover:bg-teal-900",
  research: "bg-purple-100 text-purple-700 hover:bg-purple-200 dark:bg-purple-900/50 dark:text-purple-200 dark:hover:bg-purple-900",
  expired: "bg-orange-100 text-orange-700 hover:bg-orange-200 dark:bg-orange-900/50 dark:text-orange-200 dark:hover:bg-orange-900",
};
const REASON_CHIP_ACTIVE: Record<string, string> = {
  cand: "bg-teal-600 text-white dark:bg-teal-700",
  research: "bg-purple-600 text-white dark:bg-purple-700",
  expired: "bg-orange-600 text-white dark:bg-orange-700",
};

interface AwaitingRow {
  id: string; name: string; buyer: string | null; region: string;
  stageKey: "survey" | "intent" | "proc"; stage: string; round: string | null;
  budgetWan: number | null; latestTitle: string | null; deadline: DeadlineInfo | null;
  reason: string;
}
interface BoardData {
  awaiting: { count: number; rows: AwaitingRow[] };
}

function nextActionOf(deadline: DeadlineInfo): NextAction | null {
  // 复用 leads 页同一判定逻辑；候选公示行可能仍带未来节点——按节点真实过期标记（T2 评审 S2）
  const today = beijingToday();
  const cands: NextAction[] = [];
  for (const kind of ["reg", "bid"] as const) {
    const n = deadline[kind];
    if (!n) continue;
    const datePart = n.on ?? n.at?.slice(0, 10);
    if (!datePart) continue;
    const daysLeft = Math.round((Date.parse(datePart) - Date.parse(today)) / 86400_000);
    cands.push({
      kind, datePart,
      timePart: n.at ? n.at.slice(11, 16) : null,
      precision: n.precision ?? "date",
      daysLeft, expired: daysLeft < 0,
    });
  }
  if (!cands.length) return null;
  const expiredOnes = cands.filter((c) => c.expired);
  return (expiredOnes.length ? expiredOnes : cands).sort((a, b) => b.daysLeft - a.daysLeft)[0];
}

function expiredAction(row: AwaitingRow): NextAction | null {
  // 等结果行的截止必然已过期；候选公示行可能带未来公示节点
  return row.deadline ? nextActionOf(row.deadline) : null;
}

function Row({ row }: { row: AwaitingRow }) {
  const act = expiredAction(row);
  const waited = act && act.expired ? -act.daysLeft : null;
  const when = act
    ? `${act.kind === "reg" ? "报名/获取" : "递交"} ${act.precision === "minute" && act.timePart ? `${act.datePart} ${act.timePart}` : `截至 ${act.datePart}`}`
    : row.reason;
  // 行标题展示层清洗（金额噪声/源站编号/单位名紧邻重复）；buyer 为「未公开」时按 null 处理
  const shown = displayTitle(row.latestTitle || row.name, row.buyer && row.buyer !== "未公开" ? row.buyer : null);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2 last:border-0 hover:bg-subtle">
      <Link to={`/radar/${row.id}?from=awaiting`} className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink hover:underline"
        title={shown}>
        {shown}
      </Link>
      <span className="w-[110px] flex-none truncate text-[12px] text-muted" title={row.buyer ?? undefined}>
        {row.buyer ?? "未公开"}
      </span>
      <span className={`flex-none rounded px-1.5 py-0.5 text-[11.5px] ${STAGE_TAG[row.stageKey]}`}>
        {STAGE_LABEL[row.stageKey]} {row.round ?? "R1"}
      </span>
      <span className="flex-none text-[11.5px] text-muted tabular-nums">
        {when}{waited != null ? `（已过 ${waited} 天）` : ""}
      </span>
      <span className="w-[70px] flex-none text-right text-[13px] tabular-nums text-muted">
        {wan(row.budgetWan)}
      </span>
      <span className="flex-none rounded-full border border-line px-2.5 py-0.5 text-[11.5px] text-muted" title="请在部署者配置的公开来源核查成交/中标公告">
        查来源
      </span>
    </div>
  );
}

type Filter = "all" | "cand" | "research" | "expired";
// 模块级守卫,引用稳定:useSessionState 挂载后据此从 sessionStorage 恢复筛选
const isFilter = (v: unknown): v is Filter =>
  v === "all" || v === "cand" || v === "research" || v === "expired";
const REASON_KEY: Record<string, Exclude<Filter, "all">> = {
  "候选/合同公示": "cand",
  "调研已截止·等立项": "research",
  "截止已过": "expired",
};
// 省内分组顺序:调研等立项(流程最早)→ 采购截止等结果 → 候选/合同公示,与筛选 chip 的流程先后一致
const STAGE_ORDER: Record<Exclude<Filter, "all">, number> = { research: 0, expired: 1, cand: 2 };
const FILTERS: Array<{ key: Filter; label: string; action: string }> = [
  { key: "all", label: "全部", action: "动作窗口已关闭，只能等医院推进。用每行的「查来源」按钮核对结果公告，找到后提交原文申请补录。" },
  // 后三类按招投标流程真实先后排：调研截止（最早）→ 采购截止 → 候选/合同公示（最晚，快出结果）
  { key: "research", label: "调研已截止 · 等立项", action: "等医院立项发意向。动作：隔段时间问一次进度，立项后项目自动回有效商机。" },
  { key: "expired", label: "采购已截止 · 等结果", action: "投标递交已截止等开标。动作：用「查来源」核对结果公告，等待最久的优先问。" },
  { key: "cand", label: "已出候选/合同公示", action: "结果流程已启动：候选人公示的盯住公示期（期内可提出异议），合同公示的核对合同状态与金额。公示节点最近的排前。" },
];

export async function loader({ request }: Route.LoaderArgs) {
  const data = await loadOr404<BoardData>("/api/tender/leads/board", { signal: request.signal });
  return cachedPage(60, { data });
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "招采雷达 · 推进跟踪" }, { name: "robots", content: "noindex" }];
}

export default function RadarAwaiting() {
  const { data } = useLoaderData<typeof loader>();
  // 展开与筛选经 sessionStorage 记住:切到其他子菜单再回来不重置(同标签页内有效)
  const [filter, setFilter] = useSessionState<Filter>(KEYS.awaitingFilter, "all", isFilter);
  const rows = [...data.awaiting.rows];

  const filterCount = (f: Filter) =>
    f === "all" ? rows.length : rows.filter((r) => REASON_KEY[r.reason] === f).length;
  const activeAction = FILTERS.find((f) => f.key === filter)?.action ?? "";

  // 省内先按阶段分组（调研等立项 → 采购截止等结果 → 候选/合同公示），组内按时间：已过截止的等待最久优先，候选公示按公示节点临近优先
  const provinces = useMemo(() => {
    const filtered = rows.filter((r) => filter === "all" || REASON_KEY[r.reason] === filter);
    const map = new Map<string, AwaitingRow[]>();
    for (const r of filtered) {
      const list = map.get(r.region) ?? [];
      list.push(r);
      map.set(r.region, list);
    }
    const sortRows = (a: AwaitingRow, b: AwaitingRow) => {
      const ga = STAGE_ORDER[REASON_KEY[a.reason]], gb = STAGE_ORDER[REASON_KEY[b.reason]];
      if (ga !== gb) return ga - gb;
      const aa = expiredAction(a), bb = expiredAction(b);
      return (aa?.daysLeft ?? 0) - (bb?.daysLeft ?? 0);
    };
    return [...map.entries()]
      .map(([region, list]) => ({ region, rows: list.sort(sortRows) }))
      .sort((a, b) => b.rows.length - a.rows.length);
  }, [rows, filter]);
  const big = provinces.filter((g) => g.rows.length > 2);
  const small = provinces.filter((g) => g.rows.length <= 2);

  const [open, setOpen] = useSessionState<Record<string, boolean>>(KEYS.awaitingOpen, {}, isRecordOfBooleans);
  const toggle = (key: string) => setOpen((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="pb-6">
      <h1 className="text-[24px] font-semibold leading-[1.3] text-ink">推进跟踪</h1>
      <p className="mt-1 hidden lg:block max-w-4xl text-[13px] leading-[1.6] text-muted">
        <b className="font-medium text-ink">什么是推进跟踪：</b>
        动作窗口已经关闭、接下来只能等医院推进的采购——投标截止已过等中标结果、调研报名截止等医院立项、
        或已出候选/合同公示等流程走完。每行都有「查来源」按钮：找到中标或成交公告后，
        提交结果链接或原文给管理员补录，项目即转入中标档案。
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="按状态筛选">
        {FILTERS.map((f) => {
          const cls = f.key === "all"
            ? (filter === f.key
              ? "rounded-full bg-accent px-3 py-1 text-[13px] font-medium text-accent-contrast"
              : "rounded-full px-3 py-1 text-[13px] text-ink-3 hover:bg-bg-sunk hover:text-ink")
            : (filter === f.key
              ? `rounded-full px-3 py-1 text-[13px] font-medium ${REASON_CHIP_ACTIVE[f.key]}`
              : `rounded-full px-3 py-1 text-[13px] ${REASON_CHIP_IDLE[f.key]}`);
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={cls}
            >
              {f.label} <span className="tabular-nums opacity-70">{filterCount(f.key)}</span>
            </button>
          );
        })}
        <span className="ml-1 text-[12px] leading-[1.5] text-muted">{activeAction}</span>
      </div>

      <div className="mt-3 overflow-hidden rounded-xl border border-line bg-paper">
        {provinces.length === 0 && (
          <div className="px-4 py-8 text-center text-[13px] text-muted">当前没有推进跟踪项目</div>
        )}
        {big.map((g) => {
          const isOpen = open[g.region] ?? false;
          const budget = g.rows.reduce((s, r) => s + (r.budgetWan ?? 0), 0);
          const hasBudget = g.rows.some((r) => r.budgetWan != null);
          const stageCounts = { survey: 0, intent: 0, proc: 0 } as Record<string, number>;
          for (const r of g.rows) stageCounts[r.stageKey] = (stageCounts[r.stageKey] ?? 0) + 1;
          return (
            <div key={g.region} className="border-b border-line last:border-0">
              <button
                type="button"
                onClick={() => toggle(g.region)}
                aria-expanded={isOpen}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left hover:bg-subtle"
              >
                <span className="min-w-[56px] text-[14px] font-medium text-ink">{g.region}</span>
                <span className="rounded-full bg-bg-sunk px-2 py-0.5 text-[12px] tabular-nums text-muted">{g.rows.length} 条</span>
                {(["survey", "proc", "intent"] as const).map((k) => (
                  <span key={k} className="flex items-center gap-1 text-[12px] tabular-nums text-muted">
                    <span className={`inline-block h-[7px] w-[7px] rounded-full ${STAGE_DOT[k]}`} aria-hidden="true" />
                    {stageCounts[k]}
                  </span>
                ))}
                <span className="ml-auto text-[12.5px] tabular-nums text-muted">{hasBudget ? `披露 ${wan(budget)}` : "预算未披露"}</span>
                <span aria-hidden="true" className={`text-muted transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
              </button>
              {isOpen && (
                <div className="border-t border-dashed border-line bg-bg-sunk px-2 pb-2 pt-1">
                  {g.rows.map((row) => <Row key={row.id} row={row} />)}
                </div>
              )}
            </div>
          );
        })}
        {small.length > 0 && (() => {
          const key = "__other__";
          const isOpen = open[key] ?? false;
          const shown = small.flatMap((g) => g.rows.map((row) => ({ row, region: g.region })));
          const names = small.map((g) => g.region).join(" · ");
          const budget = shown.reduce((s, { row }) => s + (row.budgetWan ?? 0), 0);
          const hasBudget = shown.some(({ row }) => row.budgetWan != null);
          return (
            <div className="border-b border-line last:border-0">
              <button
                type="button"
                onClick={() => toggle(key)}
                aria-expanded={isOpen}
                className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left hover:bg-subtle"
              >
                <span className="min-w-[56px] text-[14px] font-medium text-ink">其他地区</span>
                <span className="rounded-full bg-bg-sunk px-2 py-0.5 text-[12px] tabular-nums text-muted">{shown.length} 条</span>
                <span className="truncate text-[12px] text-muted">{names}</span>
                <span className="ml-auto text-[12.5px] tabular-nums text-muted">{hasBudget ? `披露 ${wan(budget)}` : "预算未披露"}</span>
                <span aria-hidden="true" className={`text-muted transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
              </button>
              {isOpen && (
                <div className="border-t border-dashed border-line bg-bg-sunk px-2 pb-2 pt-1">
                  {shown.map(({ row, region }) => (
                    <div key={row.id}>
                      <div className="px-2 pt-1 text-[11px] text-muted">{region}</div>
                      <Row row={row} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      <p className="mt-4 text-[11.5px] text-muted">
        口径：本页为「推进跟踪」队列（DATA-20261107-02），与商机清单页头的计数同源；
        补录结果公告后项目自动转入中标档案并从本页消失；调研项目收到医院意向/采购公告后自动回到有效商机。
        省内排序：先按阶段分组（调研等立项 → 采购截止等结果 → 候选/合同公示），组内候选公示按公示节点临近优先、已截止的按等待最久优先；≤2 条的省并入「其他地区」。
        「已核查未找到」的项目结果可能发布在其他公开渠道，定期复查。
      </p>
    </div>
  );
}
