import { Link, useLoaderData, useSearchParams } from "react-router";
import type { Route } from "./+types/radar-archive";
import { cachedPage, loadOr404 } from "../lib/api.server";
import { wan } from "../lib/format";
import { Pagination } from "../features/tender/controls";

export const handle = { tab: "radar" as const, name: "中标档案" };
export { pageHeaders as headers } from "../lib/api.server";

interface ArchiveItem {
  id: string; name: string; buyer: string | null; region: string | null;
  stage: string; round_status: string | null; current_round: string | null;
  result_date: string | null; announce_date: string | null;
  award_amount_wan: number | null; budget_wan: number | null;
  supplier: string | null; latest_event_date: string | null;
}
interface ArchiveData {
  bucket: string; region: string | null; lotType: string | null; q: string | null;
  page: number; total: number; pageCount: number; items: ArchiveItem[];
  facets: { regions: { region: string; n: number }[]; lotTypes: { lotType: string; n: number }[] };
}

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function buildHref(params: URLSearchParams, overrides: Record<string, string | null>) {
  const sp = new URLSearchParams(params);
  for (const [k, v] of Object.entries(overrides)) {
    if (v === null || v === "") sp.delete(k);
    else sp.set(k, v);
  }
  sp.delete("page");
  const s = sp.toString();
  return s ? `/radar/archive?${s}` : "/radar/archive";
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const p = (k: string) => url.searchParams.get(k)?.trim() || null;
  const qs = new URLSearchParams({ bucket: "resulted" });
  for (const [k, v] of Object.entries({ region: p("region"), lot_type: p("lot_type"), q: p("q"), page: p("page") })) {
    if (v) qs.set(k, v);
  }
  const data = await loadOr404<ArchiveData>(`/api/tender/inbox?${qs}`, { signal: request.signal });
  return cachedPage(300, { data });
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "招采雷达 · 中标档案" }, { name: "robots", content: "noindex" }];
}

/** "2025年10月16日 周四" — the archive spans years, so the year stays in the header. */
function dayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${y}年${m}月${d}日 ${wd}`;
}

export default function RadarArchive() {
  const { data } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();

  // Feed grouped by each project's latest event date, newest first (the API's order).
  const days: Array<{ day: string; items: ArchiveItem[] }> = [];
  for (const it of data.items) {
    const d = it.latest_event_date ?? "";
    const last = days[days.length - 1];
    if (last && last.day === d) last.items.push(it);
    else days.push({ day: d, items: [it] });
  }

  return (
    <div className="pb-6">
      <h1 className="text-[24px] font-semibold leading-[1.3] text-ink">招采雷达 · 中标档案</h1>
      <div className="hidden lg:block">
        <p className="mt-1 text-[13px] text-ink-4">
          已出结果或终止的历史项目，共 <span className="num">{data.total}</span> 个（口径：公开中标可观察下限）
        </p>
        <div className="mb-2 mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[13px] text-ink-4">按最新事件日期排列</p>
          <form method="get" action="/radar/archive" className="flex flex-wrap items-center gap-2 text-[13px]">
            <input name="q" defaultValue={data.q ?? ""} placeholder="搜项目名 / 采购单位"
              className="w-44 rounded-full bg-surface px-3 py-1 ring-1 ring-line placeholder:text-ink-4" />
            <select name="region" defaultValue={data.region ?? ""}
              className="rounded-full bg-surface px-2 py-1 ring-1 ring-line">
              <option value="">全部地区</option>
              {data.facets.regions.map((r) => <option key={r.region} value={r.region}>{r.region} ({r.n})</option>)}
            </select>
            <select name="lot_type" defaultValue={data.lotType ?? ""}
              className="rounded-full bg-surface px-2 py-1 ring-1 ring-line">
              <option value="">全部标的</option>
              {data.facets.lotTypes.map((t) => <option key={t.lotType} value={t.lotType}>{t.lotType} ({t.n})</option>)}
            </select>
            <button type="submit" className="rounded-full bg-ink px-3 py-1 font-medium text-bg">筛选</button>
          </form>
        </div>
      </div>

      {(data.q || data.region || data.lotType) &&
        <p className="mb-3 text-[13px] text-ink-3">
          筛选:{[data.q && `“${data.q}”`, data.region, data.lotType].filter(Boolean).join(" · ")}
          {" "}<Link to={buildHref(params, { q: null, region: null, lot_type: null })} className="underline">清空</Link>
        </p>}

      {days.map(({ day, items }) => (
        <section key={day || "unknown"} aria-label={day}>
          <div className="flex h-11 items-center gap-3">
            <span className="whitespace-nowrap text-[18px] font-semibold leading-6 text-ink">
              {day ? dayLabel(day) : "日期未知"}
            </span>
            <span className="text-[12.5px] text-ink-4"><span className="num">{items.length}</span> 条</span>
          </div>
          <ol className="lg:pt-1">
            {items.map((it) => {
              const ended = it.round_status === "终止";
              return (
                <li key={it.id} className="group/slot border-b border-line-soft py-3.5 last:border-b-0 lg:py-0 lg:pb-3 lg:group-last/slot:pb-0">
                  <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[22px_minmax(0,1fr)]">
                    <span aria-hidden="true" className="relative hidden lg:block">
                      <span className={`absolute -bottom-[25px] left-[10.5px] top-[21px] w-px group-last/slot:hidden ${ended ? "bg-line-soft" : "bg-line-strong"}`} />
                      <span className={`absolute left-[7.5px] top-[17px] size-[7px] rounded-full shadow-[0_0_0_4px_var(--bg)] ${ended ? "bg-ink-4" : "bg-accent"}`} />
                    </span>
                    <article className="relative min-w-0 lg:card lg:card-hover lg:px-[18px] lg:pb-[13px] lg:pt-[14px]">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <Link to={`/radar/${it.id}?from=archive`} className="text-[15px] font-semibold leading-6 text-ink underline-offset-2 hover:underline">
                          {it.name}
                        </Link>
                        <span className={`rounded px-1.5 py-0.5 text-[12px] ${ended ? "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200" : "bg-bg-sunk text-ink-3"}`}>
                          {ended ? "终止" : "已出结果"}
                        </span>
                      </div>
                      <p className="mt-1 text-[13px] leading-5 text-ink-3">
                        {[it.buyer, it.region, it.current_round ?? "R1", it.result_date && `结果 ${it.result_date}`, it.award_amount_wan != null && `中标 ${wan(it.award_amount_wan)}`, it.supplier && `供应商 ${it.supplier}`].filter(Boolean).join(" · ")}
                      </p>
                    </article>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      {data.items.length === 0 && <p className="py-10 text-center text-[13px] text-ink-4">没有符合条件的项目</p>}

      <Pagination page={data.page} pageCount={data.pageCount} href={(pn) => { const sp = new URLSearchParams(params); if (pn > 1) sp.set("page", String(pn)); else sp.delete("page"); const s = sp.toString(); return s ? `/radar/archive?${s}` : "/radar/archive"; }} />
    </div>
  );
}
