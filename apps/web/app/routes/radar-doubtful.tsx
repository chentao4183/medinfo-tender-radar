import { Link, useLoaderData } from "react-router";
import { useMemo } from "react";
import type { Route } from "./+types/radar-doubtful";
import { cachedPage, loadOr404 } from "../lib/api.server";
import { KEYS, isRecordOfBooleans, useSessionState } from "../lib/local-state";
import { displayTitle, wan } from "../lib/format";
import { BOARD_STAGE_LABEL } from "../lib/stages";

export const handle = { tab: "radar" as const, name: "存疑商机" };
export { pageHeaders as headers } from "../lib/api.server";

const STAGE_TAG: Record<string, string> = {
  survey: "bg-purple-100 text-purple-700 dark:bg-purple-900 dark:text-purple-200",
  intent: "bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-200",
  proc: "bg-orange-100 text-orange-700 dark:bg-orange-900 dark:text-orange-200",
};
const STAGE_LABEL: Record<string, string> = {
  survey: BOARD_STAGE_LABEL.survey, intent: BOARD_STAGE_LABEL.intent, proc: BOARD_STAGE_LABEL.proc,
};
// 阶段色贯穿全页：行内标签、筛选 chip、省头圆点用同一套紫/蓝/橙（与商机清单一致）
const STAGE_DOT: Record<string, string> = {
  survey: "bg-purple-500", intent: "bg-blue-500", proc: "bg-orange-500",
};
const STAGE_CHIP_IDLE: Record<string, string> = {
  survey: "bg-purple-100 text-purple-700 hover:bg-purple-200 dark:bg-purple-900/50 dark:text-purple-200 dark:hover:bg-purple-900",
  proc: "bg-orange-100 text-orange-700 hover:bg-orange-200 dark:bg-orange-900/50 dark:text-orange-200 dark:hover:bg-orange-900",
};
const STAGE_CHIP_ACTIVE: Record<string, string> = {
  survey: "bg-purple-600 text-white dark:bg-purple-700",
  proc: "bg-orange-600 text-white dark:bg-orange-700",
};

interface DoubtfulRow {
  id: string; name: string; buyer: string | null; region: string;
  stageKey: "survey" | "intent" | "proc"; stage: string; round: string | null;
  budgetWan: number | null; latestTitle: string | null; reason: string;
}
interface BoardData {
  doubtful: { count: number; rows: DoubtfulRow[] };
}

type Stage = "all" | "survey" | "proc";
// 模块级守卫,引用稳定:useSessionState 挂载后据此从 sessionStorage 恢复筛选
const isStage = (v: unknown): v is Stage => v === "all" || v === "survey" || v === "proc";
const STAGES: Array<{ key: Stage; label: string; action: string }> = [
  { key: "all", label: "全部", action: "打电话问医院采购办——项目还招不招、截止定了没，或核对公告原文。" },
  { key: "survey", label: `${BOARD_STAGE_LABEL.survey}存疑`, action: "调研公告没识别出报名/方案截止时间。动作：核对公告原文，确认医院还在不在收集需求。" },
  { key: "proc", label: `${BOARD_STAGE_LABEL.proc}存疑`, action: "采购公告挂网满 14 天没等到截止时间，也没搜到中标结果。动作：打电话问医院采购办——项目还招不招？" },
];
const SMALL_REGION_MAX = 2;

/** 日期词（YYYY-MM-DD）内不断行，整段仍可在词间正常换行。 */
function ReasonText({ text }: { text: string }) {
  const parts = text.split(/(\d{4}-\d{2}-\d{2})/g);
  return (
    <>
      {parts.map((part, i) =>
        /^\d{4}-\d{2}-\d{2}$/.test(part)
          ? <span key={i} className="whitespace-nowrap">{part}</span>
          : part)}
    </>
  );
}

function Row({ row }: { row: DoubtfulRow }) {
  // 行标题展示层清洗（金额噪声/源站编号/单位名紧邻重复）；buyer 为「未公开」时按 null 处理
  const shown = displayTitle(row.latestTitle || row.name, row.buyer && row.buyer !== "未公开" ? row.buyer : null);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2 last:border-0 hover:bg-subtle">
      <Link to={`/radar/${row.id}?from=doubtful`} className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink hover:underline"
        title={shown}>
        {shown}
      </Link>
      <span className="w-[110px] flex-none truncate text-[12px] text-muted" title={row.buyer ?? undefined}>
        {row.buyer ?? "未公开"}
      </span>
      <span className={`flex-none rounded px-1.5 py-0.5 text-[11.5px] ${STAGE_TAG[row.stageKey]}`}>
        {STAGE_LABEL[row.stageKey]} {row.round ?? "R1"}
      </span>
      <span className="w-[70px] flex-none text-right text-[13px] tabular-nums text-muted">
        {wan(row.budgetWan)}
      </span>
      <span className="w-full text-[11px] leading-[1.5] text-muted lg:w-auto lg:max-w-[360px]">
        <ReasonText text={row.reason} />
      </span>
    </div>
  );
}

export async function loader({ request }: Route.LoaderArgs) {
  const data = await loadOr404<BoardData>("/api/tender/leads/board", { signal: request.signal });
  return cachedPage(60, { data });
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "招采雷达 · 存疑商机" }, { name: "robots", content: "noindex" }];
}

export default function RadarDoubtful() {
  const { data } = useLoaderData<typeof loader>();
  // 展开与筛选经 sessionStorage 记住:切到其他子菜单再回来不重置(同标签页内有效)
  const [stage, setStage] = useSessionState<Stage>(KEYS.doubtfulStage, "all", isStage);
  const rows = [...data.doubtful.rows].sort((a, b) => (b.budgetWan ?? -1) - (a.budgetWan ?? -1));

  const stageCount = (s: Stage) =>
    s === "all" ? rows.length : rows.filter((r) => r.stageKey === s).length;
  const activeAction = STAGES.find((s) => s.key === stage)?.action ?? "";

  // 省份分组：组头=省名+条数+阶段圆点计数+预算合计；≤2 条的省并入「其他地区」
  const regions = useMemo(() => {
    const map = new Map<string, DoubtfulRow[]>();
    for (const r of rows) {
      const list = map.get(r.region) ?? [];
      list.push(r);
      map.set(r.region, list);
    }
    const sorted = [...map.entries()]
      .map(([region, list]) => ({ region, rows: list }))
      .sort((a, b) => {
        const ka = stage === "all" ? a.rows.length : a.rows.filter((r) => r.stageKey === stage).length;
        const kb = stage === "all" ? b.rows.length : b.rows.filter((r) => r.stageKey === stage).length;
        return kb - ka || b.rows.length - a.rows.length;
      });
    return sorted;
  }, [rows, stage]);
  const big = regions.filter((g) => g.rows.length > SMALL_REGION_MAX);
  const small = regions.filter((g) => g.rows.length <= SMALL_REGION_MAX);

  const [open, setOpen] = useSessionState<Record<string, boolean>>(KEYS.doubtfulOpen, {}, isRecordOfBooleans);
  const toggle = (key: string) => setOpen((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="pb-6">
      <h1 className="text-[24px] font-semibold leading-[1.3] text-ink">存疑商机</h1>
      <p className="mt-1 hidden lg:block max-w-4xl text-[13px] leading-[1.6] text-muted">
        <b className="font-medium text-ink">什么是存疑商机：</b>
        这些记录暂不计入有效商机。它们都已经按「采购单位＋中标」在公开来源核查过一遍，没找到匹配的中标结果。
        采购存疑 = 采购公告挂网满 14 天，系统还没识别到报名或递交的截止时间；
        调研存疑 = 调研公告的报名/方案截止时间没被识别出来，需要人工核验。
        公告可能忘了更新、转成了线下流程，也可能流标了没挂出来——建议优先打电话确认采购现状。
      </p>

      <div className="mt-4 rounded-xl border border-line bg-paper px-4 py-3 text-[12.5px] leading-[1.7] text-muted">
        <p><b className="font-medium text-ink">人工处理路径：</b>点项目名进详情 → 从公告事件时间线打开「公告原文」核对 →</p>
        <p>① 找到截止或结果线索：把原文提交给管理员人工补录（截止值或结果公告均入台账，来源记「人工」，系统不覆盖）；</p>
        <p>② 项目实际已结束但无公告：在详情页「我的跟进」选已关闭并记结果；</p>
        <p>③ 暂无线索：搁置即可，后续新公告（更正/结果）进来会自动回正并移出本页。</p>
      </div>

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
        <span className="ml-1 text-[12px] leading-[1.5] text-muted">{activeAction}</span>
      </div>

      <div className="mt-3 overflow-hidden rounded-xl border border-line bg-paper">
        {regions.length === 0 && (
          <div className="px-4 py-8 text-center text-[13px] text-muted">当前没有存疑商机</div>
        )}
        {big.map((g) => {
          const isOpen = open[g.region] ?? false;
          const shown = g.rows.filter((row) => stage === "all" || row.stageKey === stage);
          // 组头为整组画像（条数/圆点/预算不随筛选收缩）；「未披露」看整组是否披露过任一预算（Codex U2）
          const budget = g.rows.reduce((s, r) => s + (r.budgetWan ?? 0), 0);
          const hasBudget = g.rows.some((r) => r.budgetWan != null);
          const stageCounts = { survey: 0, proc: 0 } as Record<string, number>;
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
                {(["survey", "proc"] as const).map((k) => (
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
                  {shown.length
                    ? shown.map((row) => <Row key={row.id} row={row} />)
                    : <div className="px-3 py-3 text-[12.5px] text-muted">该省在此阶段暂无存疑项目</div>}
                </div>
              )}
            </div>
          );
        })}
        {small.length > 0 && (() => {
          const key = "__other__";
          const isOpen = open[key] ?? false;
          const shown = small.flatMap((g) => g.rows
            .filter((row) => stage === "all" || row.stageKey === stage)
            .map((row) => ({ row, region: g.region })));
          const names = small.map((g) => g.region).join(" · ");
          // 披露口径跟随当前阶段筛选，与组头「N 条」同范围（Codex U1/U2）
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
                  {shown.length
                    ? shown.map(({ row, region }) => (
                        <div key={row.id}>
                          <div className="px-2 pt-1 text-[11px] text-muted">{region}</div>
                          <Row row={row} />
                        </div>
                      ))
                    : <div className="px-3 py-3 text-[12.5px] text-muted">该阶段暂无项目</div>}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      <p className="mt-4 text-[11.5px] text-muted">
        口径：采购存疑 = 采购窗口期且最新公告满 14 天未识别到截止时间；调研存疑 = 调研公告未识别到报名/方案截止时间（DATA-20261107-02 全量清查入库）。
        每条已经过「采购单位 + 中标」结果公告搜索核查，未在公开来源找到匹配结果。省内按预算降序，未披露预算的排后；≤2 条的省并入「其他地区」。
      </p>
    </div>
  );
}
