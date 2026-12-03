import { Link, useLoaderData, useNavigate, useSearchParams } from "react-router";
import type { Route } from "./+types/radar";
import { beijingDate } from "@medinfo/contracts/time";
import { cachedPage, loadOr404 } from "../lib/api.server";
import { wan } from "../lib/format";
import { BOARD_STAGE_LABEL } from "../lib/stages";
import { DayHeader, Pagination } from "../features/tender/controls";

export const handle = { tab: "radar" as const, name: "项目总览" };
export { pageHeaders as headers } from "../lib/api.server";

interface InboxItem {
  id: string; name: string; buyer: string | null; region: string | null;
  lot_type: string | null; stage: string; round_status: string | null; current_round: string | null;
  intent_date: string | null; announce_date: string | null; result_date: string | null;
  budget_wan: number | null; award_amount_wan: number | null; verify_status: string;
  supplier: string | null; latest_event_date: string | null;
}
interface InboxData {
  bucket: string; region: string | null; lotType: string | null; q: string | null;
  page: number; pageSize: number; total: number; pageCount: number; items: InboxItem[];
  facets: {
    stages: { stage: string; n: number }[];
    regions: { region: string; n: number }[];
    lotTypes: { lotType: string; n: number }[];
    verifyPending: number;
  };
}

const BUCKETS = [
  { key: "all", label: BOARD_STAGE_LABEL.all },
  { key: "survey", label: BOARD_STAGE_LABEL.survey },
  { key: "intent", label: BOARD_STAGE_LABEL.intent },
  { key: "procuring", label: BOARD_STAGE_LABEL.procuring },
  { key: "verify", label: "待核验" },
];

function buildHref(params: URLSearchParams, overrides: Record<string, string | null>) {
  const sp = new URLSearchParams(params);
  for (const [k, v] of Object.entries(overrides)) {
    if (v === null || v === "") sp.delete(k);
    else sp.set(k, v);
  }
  sp.delete("page");
  const s = sp.toString();
  return s ? `/radar?${s}` : "/radar";
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const p = (k: string) => url.searchParams.get(k)?.trim() || null;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries({ bucket: p("bucket"), region: p("region"), lot_type: p("lot_type"), q: p("q"), page: p("page") })) {
    if (v) qs.set(k, v);
  }
  const data = await loadOr404<InboxData>(`/api/tender/inbox${qs.size ? `?${qs}` : ""}`, { signal: request.signal });
  return cachedPage(60, { data });
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "招采雷达 · 项目总览" }, { name: "robots", content: "noindex" }];
}

export default function RadarInbox() {
  const { data } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const today = beijingDate(Date.now());

  // Region/lot selects apply on change: read current form values and navigate
  // (buildHref drops page, so filter changes reset to page 1).
  const applyFilters = (form: HTMLFormElement) => {
    const fd = new FormData(form);
    const sp = new URLSearchParams();
    for (const k of ["bucket", "q", "region", "lot_type"]) {
      const v = String(fd.get(k) ?? "").trim();
      if (v && !(k === "bucket" && v === "all")) sp.set(k, v);
    }
    navigate(buildHref(sp, {}));
  };

  // Feed grouped by each project's latest event date, newest first (the API's order).
  const days: Array<{ day: string; items: InboxItem[] }> = [];
  for (const it of data.items) {
    const d = it.latest_event_date ?? "";
    const last = days[days.length - 1];
    if (last && last.day === d) last.items.push(it);
    else days.push({ day: d, items: [it] });
  }

  return (
    <div className="pb-6">
      <h1 className="text-[24px] font-semibold leading-[1.3] text-ink">招采雷达 · 项目总览</h1>
      <div className="hidden lg:block">
        <p className="mt-1 text-[13px] text-ink-4">
          在途机会 <span className="num">{data.total}</span> 个 · 待人工核验 <span className="num">{data.facets.verifyPending}</span> 个 ·
          {" "}<Link to="/radar/archive" className="underline decoration-zinc-300 underline-offset-2 hover:text-ink-2">中标档案 →</Link>
        </p>
        <div className="mb-2 mt-4 flex flex-wrap items-center justify-between gap-3">
          <nav className="flex flex-wrap items-center gap-1">
            {BUCKETS.map((b) => {
              const active = (params.get("bucket") ?? "all") === b.key;
              return (
                <Link key={b.key} to={buildHref(params, { bucket: b.key === "all" ? null : b.key })}
                  className={`rounded-full px-3 py-1 text-[13px] transition-colors ${active ? "bg-ink font-semibold text-bg" : "text-ink-3 hover:bg-bg-sunk hover:text-ink"}`}>
                  {b.label}
                </Link>
              );
            })}
            <Link to="/radar/archive" className="ml-1 rounded-full px-3 py-1 text-[13px] text-ink-4 underline decoration-zinc-300 underline-offset-2 hover:text-ink-2">
              中标档案
            </Link>
          </nav>
          <form method="get" action="/radar" className="flex flex-wrap items-center gap-2 text-[13px]">
            <input type="hidden" name="bucket" value={params.get("bucket") ?? "all"} />
            <input name="q" defaultValue={data.q ?? ""} placeholder="搜项目名 / 采购单位"
              className="w-44 rounded-full bg-surface px-3 py-1 ring-1 ring-line placeholder:text-ink-4" />
            <select name="region" defaultValue={data.region ?? ""}
              onChange={(e) => { const f = e.currentTarget.form; if (f) applyFilters(f); }}
              className="rounded-full bg-surface px-2 py-1 ring-1 ring-line">
              <option value="">全部地区</option>
              {data.facets.regions.map((r) => <option key={r.region} value={r.region}>{r.region} ({r.n})</option>)}
            </select>
            <select name="lot_type" defaultValue={data.lotType ?? ""}
              onChange={(e) => { const f = e.currentTarget.form; if (f) applyFilters(f); }}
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
          {day
            ? <DayHeader day={day} today={today} count={items.length} />
            : <div className="flex h-9 items-center text-[14px] font-bold text-ink">日期未知</div>}
          <ol className="lg:pt-1">
            {items.map((it) => (
              <li key={it.id} className="group/slot border-b border-line-soft py-3.5 last:border-b-0 lg:py-0 lg:pb-3 lg:group-last/slot:pb-0">
                <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[22px_minmax(0,1fr)]">
                  <span aria-hidden="true" className="relative hidden lg:block">
                    <span className="absolute -bottom-[25px] left-[10.5px] top-[21px] w-px bg-line-strong group-last/slot:hidden" />
                    <span className="absolute left-[7.5px] top-[17px] size-[7px] rounded-full bg-accent shadow-[0_0_0_4px_var(--bg)] transition-transform duration-300 group-hover/slot:scale-[1.15]" />
                  </span>
                  <article className="relative min-w-0 lg:card lg:card-hover lg:px-[18px] lg:pb-[13px] lg:pt-[14px]">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <Link to={`/radar/${it.id}`} className="text-[15px] font-semibold leading-6 text-ink underline-offset-2 hover:underline">
                        {it.name}
                      </Link>
                      <span className="rounded bg-bg-sunk px-1.5 py-0.5 text-[12px] text-ink-3">{it.stage}</span>
                      {it.verify_status === "待核验" &&
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[12px] text-amber-800 dark:bg-amber-900 dark:text-amber-200">待核验</span>}
                    </div>
                    <p className="mt-1 text-[13px] leading-5 text-ink-3">
                      {[it.buyer, it.region, it.current_round ?? "R1", it.lot_type, it.announce_date && `采购公告 ${it.announce_date}`, it.budget_wan != null && `预算 ${wan(it.budget_wan)}`, it.supplier && `供应商 ${it.supplier}`].filter(Boolean).join(" · ")}
                    </p>
                  </article>
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}

      {data.items.length === 0 && <p className="py-10 text-center text-[13px] text-ink-4">没有符合条件的项目</p>}

      <Pagination page={data.page} pageCount={data.pageCount} href={(pn) => { const sp = new URLSearchParams(params); if (pn > 1) sp.set("page", String(pn)); else sp.delete("page"); const s = sp.toString(); return s ? `/radar?${s}` : "/radar"; }} />
    </div>
  );
}
