import { Link, useLoaderData } from "react-router";
import { useMemo, useRef, useState } from "react";
import type { Route } from "./+types/radar-leads";
import { cachedPage, loadOr404 } from "../lib/api.server";
import { displayTitle, wan } from "../lib/format";
import { BOARD_STAGE_LABEL } from "../lib/stages";
import {
  deadlineBadge, deadlineBadgeClass, nextDeadlineAction,
  type DeadlineInfo, type NextAction,
} from "../lib/deadlines";

export const handle = { tab: "leads" as const, name: "商机清单" };
export { pageHeaders as headers } from "../lib/api.server";

const STAGE_LABEL: Record<string, string> = {
  survey: BOARD_STAGE_LABEL.survey, intent: BOARD_STAGE_LABEL.intent, proc: BOARD_STAGE_LABEL.proc,
};
const STAGE_TAG: Record<string, string> = {
  survey: "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-200",
  intent: "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-200",
  proc: "bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-200",
};
// 阶段色贯穿全页：行内标签、筛选 chip、统计卡圆点、省头圆点用同一套紫/蓝/橙
const STAGE_DOT: Record<string, string> = {
  survey: "bg-purple-500", intent: "bg-blue-500", proc: "bg-orange-500",
};
const STAGE_CHIP_IDLE: Record<string, string> = {
  survey: "bg-purple-100 text-purple-700 hover:bg-purple-200 dark:bg-purple-900/50 dark:text-purple-200 dark:hover:bg-purple-900",
  intent: "bg-blue-100 text-blue-700 hover:bg-blue-200 dark:bg-blue-900/50 dark:text-blue-200 dark:hover:bg-blue-900",
  proc: "bg-orange-100 text-orange-700 hover:bg-orange-200 dark:bg-orange-900/50 dark:text-orange-200 dark:hover:bg-orange-900",
};
const STAGE_CHIP_ACTIVE: Record<string, string> = {
  survey: "bg-purple-600 text-white dark:bg-purple-700",
  intent: "bg-blue-600 text-white dark:bg-blue-700",
  proc: "bg-orange-600 text-white dark:bg-orange-700",
};

interface BoardRow {
  id: string; name: string; buyer: string | null; region: string;
  stageKey: "survey" | "intent" | "proc"; stage: string; round: string | null;
  budgetWan: number | null; verifyStatus: string; deadline: DeadlineInfo | null;
  expectedProcTime: string | null; expectedExpired: boolean;
  latestTitle: string | null;
}
interface RegionAgg {
  region: string; counts: Record<string, number>; budgetWan: number; rows: BoardRow[];
}
interface BoardData {
  stats: {
    total: number; survey: number; intent: number; proc: number;
    budgetTotalWan: number; deadlineKnown: number; deadlinePending: number; verifyPending: number;
  };
  regions: RegionAgg[];
  awaiting: { count: number; rows: Array<BoardRow & { reason: string }> };
  maintenance: { count: number; rows: Array<{ id: string; name: string; buyer: string | null; region: string; stage: string; lotType: string; budgetWan: number | null }> };
  upcoming: Array<{
    id: string; name: string; kind: "reg" | "bid"; daysLeft: number;
    datePart: string; time: string | null; precision: "date" | "minute"; stage: "survey" | "intent" | "proc";
  }>;
}

type Stage = "all" | "survey" | "intent" | "proc";
const STAGES: Array<{ key: Stage; label: string }> = [
  { key: "all", label: "全部" },
  { key: "survey", label: BOARD_STAGE_LABEL.survey },
  { key: "intent", label: BOARD_STAGE_LABEL.intent },
  { key: "proc", label: BOARD_STAGE_LABEL.proc },
];
const SMALL_REGION_MAX = 2;

function RowLine({ row, showRegion }: { row: BoardRow; showRegion?: boolean }) {
  const action = nextDeadlineAction(row.deadline);
  // 行标题展示层清洗（金额噪声/源站编号/单位名紧邻重复）；buyer 为「未公开」时按 null 处理
  const shown = displayTitle(row.latestTitle || row.name, row.buyer && row.buyer !== "未公开" ? row.buyer : null);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2 last:border-0 hover:bg-subtle">
      <Link to={`/radar/${row.id}?from=leads`} className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink hover:underline"
        title={`${shown}${row.latestTitle && row.latestTitle !== row.name ? `（建档名：${row.name}）` : ""}`}>
        {shown}
      </Link>
      <span className="w-[120px] flex-none truncate text-[12px] text-muted" title={row.buyer ?? undefined}>
        {showRegion ? row.region : row.buyer ?? "未公开"}
      </span>
      <span className={`flex-none rounded px-1.5 py-0.5 text-[11.5px] ${STAGE_TAG[row.stageKey]}`}>
        {STAGE_LABEL[row.stageKey]} {row.round ?? "R1"}
      </span>
      {row.stageKey === "proc" && (
        action == null
          ? <span className="flex-none rounded bg-bg-sunk px-1.5 py-0.5 text-[11px] text-muted">截止待补</span>
          : <DeadlineCell action={action} />
      )}
      {row.stageKey !== "proc" && row.expectedProcTime && (
        <span className={`flex-none rounded px-1.5 py-0.5 text-[11px] ${row.expectedExpired ? "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200" : "bg-bg-sunk text-muted"}`}>
          预计 {row.expectedProcTime}{row.expectedExpired ? " 已过" : ""}
        </span>
      )}
      <span className="w-[70px] flex-none text-right text-[13px] tabular-nums text-muted">{wan(row.budgetWan)}</span>
    </div>
  );
}

function DeadlineCell({ action }: { action: NextAction }) {
  const b = deadlineBadge(action);
  return (
    <span className={`flex-none whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] ${deadlineBadgeClass(b.tone)}`}>
      {b.text}
    </span>
  );
}

export async function loader({ request }: Route.LoaderArgs) {
  const data = await loadOr404<BoardData>("/api/tender/leads/board", { signal: request.signal });
  return cachedPage(60, { data });
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "招采雷达 · 商机清单" }, { name: "robots", content: "noindex" }];
}

export default function RadarLeads() {
  const { data } = useLoaderData<typeof loader>();
  const [stage, setStage] = useState<Stage>("all");
  const [q, setQ] = useState("");

  // 展开状态单一来源：默认展开在途最多省（接口已按在途数排序）；手动切换只改映射，chip 不重置
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    data.regions[0] ? { [data.regions[0].region]: true } : {});
  const boardRef = useRef<HTMLElement | null>(null);

  const sorted = useMemo(() => {
    const key = (g: RegionAgg) => (stage === "all" ? g.rows.length : g.counts[stage] ?? 0);
    return [...data.regions].sort((a, b) => key(b) - key(a) || b.rows.length - a.rows.length);
  }, [data.regions, stage]);
  const big = sorted.filter((g) => g.rows.length > SMALL_REGION_MAX);
  const small = sorted.filter((g) => g.rows.length <= SMALL_REGION_MAX);
  const searching = q.trim().length > 0;
  const query = q.trim().toLowerCase();
  const hits = useMemo(() => {
    if (!searching) return [];
    return data.regions
      .flatMap((g) => g.rows.map((row) => ({ row, region: g.region })))
      .filter(({ row, region }) =>
        row.name.toLowerCase().includes(query)
        || (row.buyer ?? "").toLowerCase().includes(query)
        || region.toLowerCase().includes(query));
  }, [data.regions, searching, query]);

  const toggle = (key: string) => setOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  const stageCount = (s: Stage) => (s === "all" ? data.stats.total : data.stats[s]);

  const statCards = [
    { label: "有效商机", value: String(data.stats.total), dot: "" },
    { label: BOARD_STAGE_LABEL.survey, value: String(data.stats.survey), dot: STAGE_DOT.survey },
    { label: BOARD_STAGE_LABEL.intent, value: String(data.stats.intent), dot: STAGE_DOT.intent },
    { label: BOARD_STAGE_LABEL.proc, value: String(data.stats.proc), dot: STAGE_DOT.proc, dim: `截止已知 ${data.stats.deadlineKnown} · 待补 ${data.stats.deadlinePending}` },
    { label: "披露预算", value: wan(data.stats.budgetTotalWan), dot: "" },
  ];

  return (
    <div className="pb-6">
      <h1 className="text-[24px] font-semibold leading-[1.3] text-ink">商机清单</h1>
      <p className="mt-1 hidden lg:block text-[13px] leading-[1.5] text-muted">
        按地区与阶段组织的在途商机 · 截止前都是可行动商机 · 数据随每日采集更新
      </p>

      <div className="mt-4 flex flex-wrap items-stretch gap-2">
        {statCards.map((c) => (
          <div key={c.label} className="flex items-center gap-2 rounded-xl border border-line bg-paper px-3.5 py-2.5">
            {c.dot && <span className={`inline-block h-[7px] w-[7px] rounded-full ${c.dot}`} aria-hidden="true" />}
            <span className="text-[12px] text-muted">{c.label}</span>
            <span className="text-[18px] font-semibold leading-none text-ink tabular-nums">{c.value}</span>
            {c.dim && <span className="text-[11px] text-muted tabular-nums">{c.dim}</span>}
          </div>
        ))}
        {data.stats.verifyPending > 0 && (
          <Link
            to="/radar/review"
            title="与审核队列同口径：机器未能核验，或已出结果但无正式中标记录"
            className="flex items-center gap-1.5 rounded-full bg-bg-sunk px-3 text-[12px] text-muted hover:text-ink"
          >
            待核验 {data.stats.verifyPending}
          </Link>
        )}
        {data.maintenance.count > 0 && (
          <span
            title="维保/升级类项目：非投标机会，作为厂商服务动态单列（原厂维保动态≈换机前兆）"
            className="flex items-center gap-1.5 rounded-full bg-bg-sunk px-3 text-[12px] text-muted"
          >
            维保动态 {data.maintenance.count}
          </span>
        )}
        {data.awaiting.count > 0 && (
          <Link
            to="/radar/awaiting"
            title="投标窗口期已过（停止投标）或已发布成交候选人公示，尚未出正式结果；不计入有效商机。点开结果跟踪页"
            className="flex items-center gap-1.5 rounded-full bg-bg-sunk px-3 text-[12px] text-muted hover:text-ink"
          >
            等结果 {data.awaiting.count} ▸
          </Link>
        )}
        <form className="ml-auto flex items-center gap-2" onSubmit={(e) => e.preventDefault()}>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            type="search"
            placeholder="搜索单位 / 项目 / 地区"
            aria-label="搜索单位、项目或地区"
            className="h-9 w-52 rounded-lg border border-line bg-paper px-3 text-[13px] outline-none focus:border-ink"
          />
          {searching && (
            <button type="button" onClick={() => setQ("")} className="text-[13px] text-muted hover:text-ink">清空</button>
          )}
        </form>
      </div>

      {searching ? (
        <div className="mt-4 rounded-xl border border-line bg-paper" aria-live="polite">
          <div className="border-b border-line px-4 py-2.5 text-[13px] text-muted">
            搜索到 {hits.length} 条在途商机
          </div>
          {hits.length
            ? hits.map(({ row, region }) => <RowLine key={row.id} row={row} showRegion />)
            : <div className="px-4 py-6 text-center text-[13px] text-muted">没有匹配的在途商机，换个词试试（如「内镜」「维保」）</div>}
        </div>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="按阶段筛选">
            {STAGES.map((s) => {
              const cls = s.key === "all"
                ? (stage === s.key
                  ? "rounded-full bg-accent px-3 py-1 text-[13px] font-medium text-accent-contrast"
                  : "rounded-full px-3 py-1 text-[13px] text-ink-3 hover:bg-bg-sunk hover:text-ink")
                : (stage === s.key
                  ? `rounded-full px-3 py-1 text-[13px] font-medium ${STAGE_CHIP_ACTIVE[s.key]}`
                  : `rounded-full px-3 py-1 text-[13px] ${STAGE_CHIP_IDLE[s.key]}`);
              return (
                <button
                  key={s.key}
                  type="button"
                  onClick={() => setStage(s.key)}
                  aria-pressed={stage === s.key}
                  className={cls}
                >
                  {s.label} <span className="tabular-nums opacity-70">{stageCount(s.key)}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 rounded-xl bg-amber-100 px-3.5 py-2.5 text-[12.5px] text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span aria-hidden="true">⏰</span>
              {data.upcoming.length > 0
                ? <span className="font-medium">未来 7 天有 {data.upcoming.length} 条临近截止：</span>
                : <span>
                    <b className="font-medium">截止数据待补，存在错过风险。</b>
                    未来 7 天暂无已知截止——{data.stats.deadlinePending} 条采购窗口期的报名/递交截止时间待公告补充，入库后这里按「剩 X 天」列出最紧急的商机。
                  </span>}
              {data.upcoming.length === 0 && data.stats.deadlinePending > 0 && (
                <button
                  type="button"
                  onClick={() => { setStage("proc"); boardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                  className="ml-auto rounded-full border border-amber-700 px-3 py-0.5 text-[12px] text-amber-800 hover:bg-amber-200 dark:border-amber-300 dark:text-amber-100 dark:hover:bg-amber-900"
                >
                  查看 {data.stats.deadlinePending} 条待补 ↓
                </button>
              )}
            </div>
            {data.upcoming.length > 0 && (
              <ul className="mt-1.5 space-y-1">
                {data.upcoming.slice(0, 5).map((u) => (
                  <li key={u.id} className="flex items-center gap-2">
                    <Link to={`/radar/${u.id}`} className="min-w-0 flex-1 truncate text-amber-900 hover:underline dark:text-amber-100">{u.name}</Link>
                    <span className="flex-none rounded bg-amber-200 px-1.5 py-0.5 text-[11px] text-amber-900 dark:bg-amber-900 dark:text-amber-100">
                      {u.kind === "reg" ? (u.stage === "survey" ? "调研报名" : "报名/获取") : "递交"}{u.daysLeft === 0 ? "今日截止" : `剩${u.daysLeft}天`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div ref={(el) => { boardRef.current = el; }} className="mt-3 overflow-hidden rounded-xl border border-line bg-paper">
            {data.regions.length === 0 && (
              <div className="px-4 py-8 text-center text-[13px] text-muted">暂无在途商机——新公告入库后自动出现</div>
            )}
            {big.map((g) => {
              const isOpen = open[g.region] ?? false;
              const rows = g.rows.filter((row) => stage === "all" || row.stageKey === stage);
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
                    {(["survey", "intent", "proc"] as const).map((k) => (
                      <span key={k} className="flex items-center gap-1 text-[12px] tabular-nums text-muted">
                        <span className={`inline-block h-[7px] w-[7px] rounded-full ${STAGE_DOT[k]}`} aria-hidden="true" />
                        {g.counts[k]}
                      </span>
                    ))}
                    <span className="ml-auto text-[12.5px] tabular-nums text-muted">{g.rows.some((r) => r.budgetWan != null) ? `披露 ${wan(g.budgetWan)}` : "预算未披露"}</span>
                    <span aria-hidden="true" className={`text-muted transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
                  </button>
                  {isOpen && (
                    <div className="border-t border-dashed border-line bg-bg-sunk px-2 pb-2 pt-1">
                      {rows.length
                        ? rows.map((row) => <RowLine key={row.id} row={row} />)
                        : <div className="px-3 py-3 text-[12.5px] text-muted">该省在此阶段暂无在途商机</div>}
                    </div>
                  )}
                </div>
              );
            })}
            {small.length > 0 && (() => {
              const key = "__other__";
              const isOpen = open[key] ?? false;
              const rows = small.flatMap((g) => g.rows
                .filter((row) => stage === "all" || row.stageKey === stage)
                .map((row) => ({ row, region: g.region })));
              const names = small.map((g) => g.region).join(" · ");
              // 披露口径跟随当前阶段筛选，与组头「N 条」同范围（Codex U1/U2）
              const budget = rows.reduce((s, { row }) => s + (row.budgetWan ?? 0), 0);
              const hasBudget = rows.some(({ row }) => row.budgetWan != null);
              return (
                <div className="border-b border-line last:border-0">
                  <button
                    type="button"
                    onClick={() => toggle(key)}
                    aria-expanded={isOpen}
                    className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left hover:bg-subtle"
                  >
                    <span className="min-w-[56px] text-[14px] font-medium text-ink">其他地区</span>
                    <span className="rounded-full bg-bg-sunk px-2 py-0.5 text-[12px] tabular-nums text-muted">{rows.length} 条</span>
                    <span className="truncate text-[12px] text-muted">{names}</span>
                    <span className="ml-auto text-[12.5px] tabular-nums text-muted">{budget > 0 ? `披露 ${wan(budget)}` : "预算未披露"}</span>
                    <span aria-hidden="true" className={`text-muted transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
                  </button>
                  {isOpen && (
                    <div className="border-t border-dashed border-line bg-bg-sunk px-2 pb-2 pt-1">
                      {rows.length
                        ? rows.map(({ row, region }) => <RowLine key={row.id} row={row} showRegion />)
                        : <div className="px-3 py-3 text-[12.5px] text-muted">该阶段暂无项目</div>}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </>
      )}

      <p className="mt-4 text-[11.5px] text-muted">
        口径：有效商机 = 调研论证 + 采购意向 + 采购窗口期（轮次进行中或待核验）；「等结果」「存疑」「待核验」不计入。
        存疑 = 采购窗口期且公告满 14 天仍未获取到截止（2026-11-07 全量清查），清单见「存疑商机」页。
        展示名与台账正本枚举的映射：采购窗口期（正本：采购已公告）、采购意向（正本：意向/需求已公告）。
        预算为公告披露的可观察下限。
      </p>
    </div>
  );
}
