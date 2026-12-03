import { Link, redirect, useLoaderData } from "react-router";
import type { Route } from "./+types/home";
import type { Screen } from "../components/shell/screens";
import type { ReactNode } from "react";
import { beijingDate } from "@medinfo/contracts/time";
import { cachedPage, loadOr404 } from "../lib/api.server";
import { wan } from "../lib/format";
import { pageReuse } from "../lib/page-reuse";
import { pageMeta } from "../lib/seo";
import { HBars, TrendBars } from "../features/dashboard/panels";

export const handle: Screen = { tab: "radar", name: "工作台" };
export { pageHeaders as headers } from "../lib/api.server";
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

interface InboxItem {
  id: string; name: string; buyer: string | null; region: string | null; lot_type: string | null;
  stage: string; verify_status: string; budget_wan: number | null; award_amount_wan: number | null;
  announce_date: string | null; current_round: string | null; supplier: string | null; latest_event_date: string | null;
}
interface InboxData {
  bucket: string; total: number; items: InboxItem[];
  facets: { verifyPending: number; stages: Array<{ stage: string; n: number }>; regions: Array<{ region: string; n: number }> };
}
interface CompetitorsData {
  summary: { suppliers: number; awards: number; amountWan: number | null; amountKnown: number; disclosureRate: number | null };
  items: Array<{ supplier: string; award_count: number; project_count: number; amount_wan: number | null; latest_result: string | null }>;
}
interface LeadsData { summary: { leads: number; budgetKnown: number; budgetTotalWan: number | null } }
interface BoardData {
  stats: { total: number; survey: number; intent: number; proc: number; budgetTotalWan: number | null };
  awaiting: { count: number };
  doubtful: { count: number };
  maintenance: { count: number };
}
interface FollowingData { total: number }
interface WeeklyData { weekStart: string | null; announcedEvents: number; projectsTouched: number }
interface NextActionItem {
  id: string; name: string; stage: string; verify_status: string;
  next_action: string | null; next_on: string | null;
}
interface NextActionsData { total: number; items: NextActionItem[] }
interface DailyData { days: number; windowStart: string | null; series: Array<{ day: string; events: number; projects: number }> }

// Everything except the opportunity stream degrades to a placeholder instead of failing the
// whole page: the dashboard keeps rendering when one aggregate endpoint hiccups.
async function soft<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q");
  // The workbench and project list share the same tender search parameters.
  if (q && q.trim()) throw redirect(`/radar${url.search}`);
  const signal = request.signal;
  const [inbox, following, competitors, leads, board, weekly, nextActions, daily] = await Promise.all([
    loadOr404<InboxData>("/api/tender/inbox?bucket=all&page_size=20", { signal }),
    soft(loadOr404<FollowingData>("/api/tender/inbox?bucket=following&page_size=1", { signal })),
    soft(loadOr404<CompetitorsData>("/api/tender/competitors?page_size=5", { signal })),
    soft(loadOr404<LeadsData>("/api/tender/leads?page_size=1", { signal })),
    soft(loadOr404<BoardData>("/api/tender/leads/board", { signal })),
    soft(loadOr404<WeeklyData>("/api/tender/stats/weekly", { signal })),
    soft(loadOr404<NextActionsData>("/api/tender/next-actions?limit=5", { signal })),
    soft(loadOr404<DailyData>("/api/tender/stats/daily?days=30", { signal })),
  ]);
  return cachedPage(60, { inbox, following, competitors, leads, board, weekly, nextActions, daily });
}

export function meta({}: Route.MetaArgs) {
  return pageMeta({ path: "/" });
}

function StatBig({ n, label, sub }: { n: ReactNode; label: string; sub?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line-soft bg-surface px-3 py-3">
      <div className="num text-[22px] font-semibold leading-7 text-accent">{n}</div>
      <div className="mt-0.5 text-[12px] leading-4 text-ink-3">{label}</div>
      {sub != null && <div className="mt-1 text-[11px] leading-4 text-ink-4">{sub}</div>}
    </div>
  );
}

function StatSmall({ n, label }: { n: ReactNode; label: string }) {
  return (
    <div className="rounded-xl border border-line-soft bg-surface px-3 py-2">
      <div className="num text-[15px] font-semibold leading-6 text-ink-2">{n}</div>
      <div className="mt-0.5 text-[11px] leading-4 text-ink-4">{label}</div>
    </div>
  );
}

function Panel({ title, note, className = "", children }: { title: string; note?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={`rounded-xl border border-line-soft bg-surface px-3.5 py-3 ${className}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
        {note != null && <span className="num text-[11px] text-ink-4">{note}</span>}
      </div>
      <div className="mt-2.5">{children}</div>
    </div>
  );
}

// The phone's tab bar has four tabs only, so the workbench doubles as the hub to the radar work areas
// on phones; on lg the sidebar already lists them, so this nav stays hidden there.
const RADAR_AREAS = [
  { to: "/radar", label: "项目总览" },
  { to: "/radar/leads", label: "商机清单" },
  { to: "/radar/doubtful", label: "存疑商机" },
  { to: "/radar/awaiting", label: "推进跟踪" },
  { to: "/radar/archive", label: "中标档案" },
  { to: "/radar/competitors", label: "竞品视图" },
  { to: "/radar/review", label: "审核队列" },
  { to: "/radar/chat", label: "招采助手" },
];

export default function Workbench() {
  const { inbox, following, competitors, leads, board, weekly, nextActions, daily } = useLoaderData<typeof loader>();
  const today = beijingDate(Date.now());
  const rate = competitors?.summary.disclosureRate == null ? "—" : `${Math.round(competitors.summary.disclosureRate * 100)}%`;

  // A flat stream keeps the date on each row, so the list spends no vertical space on day
  // headers. The card is a fixed-height box: hovering it and scrolling moves the stream
  // inside the box instead of stretching the page.
  const items = inbox.items;

  const series = daily?.series ?? [];
  const monthTotal = series.reduce((s, x) => s + x.events, 0);
  const perDay = series.length ? (monthTotal / series.length).toFixed(1) : "—";
  const stages = inbox.facets.stages.slice(0, 6);
  const regions = inbox.facets.regions.slice(0, 8);
  const topSuppliers = (competitors?.items ?? []).filter((it) => it.award_count > 0);

  return (
    <div className="pb-6">
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div>
          <h1 className="text-[22px] font-semibold leading-[1.3] text-ink sm:text-[24px]">招采雷达 · 工作台</h1>
          <p className="mt-1 hidden text-[13px] text-ink-4 sm:block">内镜洗消追溯 · 招投标机会与竞争情报态势总览</p>
        </div>
        <span className="num text-[13px] text-ink-4">{today}</span>
      </header>

      <section className="mt-4 space-y-2.5" aria-label="平台概览">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <StatBig
            n={`${board?.stats.total ?? "—"} 个`}
            label="有效商机"
            sub={board
              ? `等结果 ${board.awaiting.count} · 存疑 ${board.doubtful.count} · 维保 ${board.maintenance.count} · 全部监测 ${leads?.summary.leads ?? "—"}`
              : undefined}
          />
          <StatBig n={board ? wan(board.stats.budgetTotalWan) : "—"} label="有效商机预算（已披露）" />
          <StatBig n={competitors ? wan(competitors.summary.amountWan) : "—"} label="中标总金额（已披露）" />
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <StatSmall n={`${weekly?.announcedEvents ?? "—"} 条`} label="本周新增公告" />
          <StatSmall n={`${competitors?.summary.awards ?? "—"} 笔`} label="公开中标" />
          <StatSmall n={rate} label="金额披露率" />
          <StatSmall n={`${competitors?.summary.suppliers ?? "—"} 家`} label="竞品供应商" />
        </div>
      </section>
      <p className="mt-1.5 text-[11px] leading-4 text-ink-4">
        统计口径：公开可观察下限，与中标档案 / 竞品视图一致；本周新增 = 北京时间周一 0 点起的新公告事件数。
      </p>

      <section className="mt-4 flex items-stretch gap-2.5 overflow-x-auto pb-1 lg:grid lg:grid-cols-3" aria-label="数据透视">
        <Panel className="min-w-[80%] shrink-0 sm:min-w-[300px] lg:min-w-0" title="近 30 天公告趋势" note={`共 ${monthTotal} 条 · 日均 ${perDay} 条`}>
          {series.length
            ? <TrendBars series={series} />
            : <p className="py-4 text-center text-[12px] text-ink-4">趋势暂时不可用</p>}
          <div className="num mt-1 flex justify-between text-[11px] text-ink-4">
            <span>{series[0]?.day.slice(5) ?? ""}</span>
            <span>{series[Math.floor(series.length / 2)]?.day.slice(5) ?? ""}</span>
            <span>{series.at(-1)?.day.slice(5) ?? ""} 今天</span>
          </div>
        </Panel>
        <Panel className="min-w-[80%] shrink-0 sm:min-w-[300px] lg:min-w-0" title="项目阶段分布" note={stages.length ? `全库 ${stages.reduce((s, x) => s + x.n, 0)} 个` : undefined}>
          {stages.length ? <HBars items={stages.map((s) => ({ label: s.stage, n: s.n }))} />
            : <p className="py-4 text-center text-[12px] text-ink-4">暂无阶段数据</p>}
        </Panel>
        <Panel className="min-w-[80%] shrink-0 sm:min-w-[300px] lg:min-w-0" title="地区 TOP 8" note={inbox.facets.regions.length ? `覆盖 ${inbox.facets.regions.length} 地` : undefined}>
          {regions.length ? <HBars items={regions.map((r) => ({ label: r.region, n: r.n }))} />
            : <p className="py-4 text-center text-[12px] text-ink-4">暂无地区数据</p>}
        </Panel>
      </section>

      <section className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]" aria-label="待办">
        <span className="font-medium text-ink">待办</span>
        {inbox.facets.verifyPending > 0 ? (
          <Link to="/radar/review" className="rounded-full bg-amber-100 px-2.5 py-1 text-[12px] text-amber-800 dark:bg-amber-900 dark:text-amber-200 hover:bg-amber-200 dark:hover:bg-amber-800">
            待核验 {inbox.facets.verifyPending} 条
          </Link>
        ) : (
          <Link to="/radar/review" className="rounded-full bg-bg-sunk px-2.5 py-1 text-[12px] text-ink-3 hover:text-ink">
            待核验 0 条
          </Link>
        )}
        <Link to="/radar?bucket=following" className="rounded-full bg-bg-sunk px-2.5 py-1 text-[12px] text-ink-3 hover:text-ink">
          我关注的 {following?.total ?? 0} 个
        </Link>
        <a href="#next-actions" className="rounded-full bg-bg-sunk px-2.5 py-1 text-[12px] text-ink-3 hover:text-ink">
          下一步 {nextActions?.total ?? 0} 项
        </a>
      </section>

      <nav className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] lg:hidden" aria-label="雷达功能">
        <span className="font-medium text-ink">雷达功能</span>
        {RADAR_AREAS.map((a) => (
          <Link key={a.to} to={a.to} className="rounded-full border border-line-soft bg-surface px-2.5 py-1 text-[12px] text-ink-2 hover:text-ink">
            {a.label}
          </Link>
        ))}
      </nav>

      <div className="mt-4 grid min-w-0 gap-2.5 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-x-5">
        <Panel
          className="min-w-0"
          title="最新机会"
          note={
            <span className="flex items-baseline gap-3">
              <span className="num hidden text-[11px] text-ink-4 lg:inline">共 {items.length} 条</span>
              <Link to="/radar" className="text-[12px] text-ink-4 underline decoration-zinc-300 underline-offset-2 hover:text-ink-2">查看全部 →</Link>
            </span>
          }
        >
          <ol className="max-h-[380px] overflow-y-auto pr-1 lg:max-h-[440px] [scrollbar-width:thin]">
            {items.map((it) => (
              <li key={it.id} className="border-b border-line-soft py-2.5 last:border-b-0">
                <article className="flex items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <Link to={`/radar/${it.id}`} className="text-[15px] font-semibold leading-6 text-ink underline-offset-2 hover:underline">
                        {it.name}
                      </Link>
                      <span className="rounded bg-bg-sunk px-1.5 py-0.5 text-[12px] text-ink-3">{it.stage}</span>
                      {it.verify_status === "待核验" &&
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[12px] text-amber-800 dark:bg-amber-900 dark:text-amber-200">待核验</span>}
                    </div>
                    <p className="mt-1 truncate text-[13px] leading-5 text-ink-3">
                      {[it.buyer, it.region, it.current_round ?? "R1", it.lot_type, it.announce_date && `采购公告 ${it.announce_date}`, it.budget_wan != null && `预算 ${wan(it.budget_wan)}`, it.supplier && `供应商 ${it.supplier}`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <span
                    className={`num shrink-0 text-[12px] ${it.latest_event_date === today ? "text-accent" : "text-ink-4"}`}
                    title={it.latest_event_date === today ? "今天有最新公告" : undefined}
                  >
                    {it.latest_event_date === today ? "今天" : it.latest_event_date ?? "—"}
                  </span>
                </article>
              </li>
            ))}
          </ol>
          {items.length === 0 && <p className="py-8 text-center text-[13px] text-ink-4">暂无在途机会</p>}
        </Panel>

        <aside className="mt-4 min-w-0 space-y-2.5 lg:mt-0" aria-label="竞品与下一步">
          <Panel title="竞品中标 TOP 5" note={competitors ? `${competitors.summary.suppliers} 家 · ${competitors.summary.awards} 笔` : undefined}>
            {topSuppliers.length ? (
              <ol className="space-y-1.5">
                {topSuppliers.map((it, i) => (
                  <li key={it.supplier} className="text-[12px] leading-5">
                    <span className="flex items-baseline gap-2">
                      <span className="num w-4 shrink-0 text-ink-4">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-ink" title={it.supplier}>{it.supplier}</span>
                      <span className="num shrink-0 text-ink-3">{it.award_count} 笔</span>
                    </span>
                    <span className="mt-0.5 block pl-6 text-[11px] text-ink-3">{wan(it.amount_wan)} · 最近 {it.latest_result ?? "—"}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="py-4 text-center text-[12px] text-ink-4">竞品视图暂时不可用</p>
            )}
            <Link to="/radar/competitors" className="mt-2.5 inline-block text-[12px] text-ink-4 underline decoration-zinc-300 underline-offset-2 hover:text-ink-2">进入竞品视图 →</Link>
          </Panel>
          <div id="next-actions" className="scroll-mt-4">
          <Panel title="我的下一步" note={nextActions ? `共 ${nextActions.total} 项` : undefined}>
            {nextActions && nextActions.items.length > 0 ? (
              <ol className="space-y-2">
                {nextActions.items.slice(0, 4).map((it) => (
                  <li key={it.id}>
                    <Link to={`/radar/${it.id}`} className="flex items-baseline justify-between gap-2 text-[12px] leading-5">
                      <span className="min-w-0 truncate text-ink" title={it.name}>{it.name}</span>
                      <span className="num shrink-0 text-ink-4">{it.next_on ?? "待定"}</span>
                    </Link>
                    <span className="mt-0.5 block truncate text-[11px] text-ink-3">{it.next_action ?? "下一步"}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="py-2 text-[12px] leading-5 text-ink-4">
                暂无下一步安排。在项目详情页填写「下一步动作」，即可在这里聚合提醒。
              </p>
            )}
          </Panel>
          </div>
        </aside>
      </div>

      <p className="mt-6 text-[12px] text-ink-4">
        更多内容：
        <Link to="/radar" className="underline decoration-zinc-300 underline-offset-2 hover:text-ink-2">项目总览</Link> ·{" "}
        <Link to="/radar/leads" className="underline decoration-zinc-300 underline-offset-2 hover:text-ink-2">商机清单</Link> ·{" "}
        <Link to="/radar/competitors" className="underline decoration-zinc-300 underline-offset-2 hover:text-ink-2">竞品视图</Link>
      </p>
    </div>
  );
}
