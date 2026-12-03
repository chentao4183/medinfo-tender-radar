import { Link, useLoaderData, useSearchParams } from "react-router";
import type { Route } from "./+types/radar-competitors";
import { cachedPage, loadOr404 } from "../lib/api.server";
import { wan } from "../lib/format";
import { Pagination } from "../features/tender/controls";

export const handle = { tab: "radar" as const, name: "竞品视图" };
export { pageHeaders as headers } from "../lib/api.server";

interface CompetitorRow {
  supplier: string;
  is_filed: boolean;
  biz_forms: string | null;
  employees: string | null;
  company_region: string | null;
  award_count: number;
  project_count: number;
  amount_wan: number | null;
  amount_known: number;
  regions: string[] | null;
  latest_result: string | null;
  first_result: string | null;
}
interface CompetitorsData {
  sort: string; q: string | null;
  page: number; pageSize: number; total: number; pageCount: number;
  items: CompetitorRow[];
  summary: {
    suppliers: number; awards: number; amountWan: number | null;
    amountKnown: number; disclosureRate: number | null;
  };
}

const SORTS = [
  { key: "amount", label: "金额合计" },
  { key: "count", label: "中标次数" },
  { key: "projects", label: "涉及项目" },
  { key: "latest", label: "最新中标" },
];

function buildHref(params: URLSearchParams, overrides: Record<string, string | null>) {
  const sp = new URLSearchParams(params);
  for (const [k, v] of Object.entries(overrides)) {
    if (v === null || v === "") sp.delete(k);
    else sp.set(k, v);
  }
  sp.delete("page");
  const s = sp.toString();
  return s ? `/radar/competitors?${s}` : "/radar/competitors";
}

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const p = (k: string) => url.searchParams.get(k)?.trim() || null;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries({ sort: p("sort"), q: p("q"), page: p("page") })) {
    if (v) qs.set(k, v);
  }
  const data = await loadOr404<CompetitorsData>(`/api/tender/competitors${qs.size ? `?${qs}` : ""}`, { signal: request.signal });
  return cachedPage(60, { data });
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "招采雷达 · 竞品视图" }, { name: "robots", content: "noindex" }];
}

export default function RadarCompetitors() {
  const { data } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const pct = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(0)}%`);

  const summaryCards = [
    { label: "供应商家数", value: String(data.summary.suppliers) },
    { label: "正式中标次数", value: String(data.summary.awards) },
    { label: "金额合计（可观察）", value: wan(data.summary.amountWan) },
    { label: "金额披露率", value: pct(data.summary.disclosureRate) },
  ];

  return (
    <div className="pb-6">
      <h1 className="text-[24px] font-semibold leading-[1.3] text-ink">竞品视图</h1>
      <p className="mt-1 hidden lg:block text-[13px] leading-[1.5] text-muted">
        按正式中标供应商聚合，口径=公开中标可观察下限（与本地业绩透视表一致）。仅统计正式成交项目。
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {summaryCards.map((c) => (
          <div key={c.label} className="rounded-xl border border-line bg-paper px-4 py-3">
            <div className="text-[12px] leading-[1.4] text-muted">{c.label}</div>
            <div className="mt-1 text-[22px] font-semibold leading-none text-ink">{c.value}</div>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-1">
          {SORTS.map((s) => {
            const active = (data.sort ?? "amount") === s.key;
            const href = buildHref(params, { sort: s.key });
            return (
              <Link
                key={s.key}
                to={href}
                className={
                  active
                    ? "rounded-full bg-accent px-3 py-1 text-[13px] font-medium text-accent-contrast"
                    : "rounded-full px-3 py-1 text-[13px] text-ink-3 hover:bg-bg-sunk hover:text-ink"
                }
              >
                {s.label}
              </Link>
            );
          })}
        </div>
        <form method="get" action="/radar/competitors" className="ml-auto flex items-center gap-2">
          <input
            name="q"
            defaultValue={data.q ?? ""}
            placeholder="搜索供应商"
            className="h-8 w-48 rounded-lg border border-line bg-paper px-3 text-[13px] outline-none focus:border-ink"
          />
          <button type="submit" className="h-8 rounded-lg bg-accent px-3 text-[13px] text-accent-contrast">搜索</button>
          {data.q && (
            <Link to={buildHref(params, { q: null })} className="text-[13px] text-muted">
              清空
            </Link>
          )}
        </form>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-line bg-paper">
        <table className="w-full min-w-[960px] border-collapse text-[13px]">
          <thead>
            <tr className="border-b border-line text-left text-[12px] text-muted">
              <th className="px-3 py-2 font-medium">#</th>
              <th className="px-3 py-2 font-medium">供应商</th>
              <th className="px-3 py-2 font-medium">业务形态</th>
              <th className="px-3 py-2 text-right font-medium">参保</th>
              <th className="px-3 py-2 text-right font-medium">中标次数</th>
              <th className="px-3 py-2 text-right font-medium">涉及项目</th>
              <th className="whitespace-nowrap px-3 py-2 text-right font-medium">金额合计</th>
              <th className="px-3 py-2 font-medium">主要区域</th>
              <th className="whitespace-nowrap px-3 py-2 font-medium">最新中标</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((it, i) => (
              <tr key={it.supplier} className="border-b border-line last:border-0 hover:bg-subtle">
                <td className="px-3 py-2 text-muted">{i + 1 + (data.page - 1) * data.pageSize}</td>
                <td className="px-3 py-2 font-medium text-ink">
                  {it.supplier}
                  {it.is_filed
                    ? <span className="ml-1.5 rounded bg-accent-soft px-1.5 py-0.5 text-[11px] text-accent">已建档</span>
                    : <span className="ml-1.5 rounded bg-bg-sunk px-1.5 py-0.5 text-[11px] text-ink-4">未建档</span>}
                </td>
                <td className="px-3 py-2 text-muted">{it.biz_forms || "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums text-muted">{it.employees ?? "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{it.award_count}</td>
                <td className="px-3 py-2 text-right tabular-nums">{it.project_count}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-ink">{wan(it.amount_wan)}</td>
                <td className="px-3 py-2 text-muted">{(it.regions ?? []).join("、") || "—"}</td>
                <td className="whitespace-nowrap px-3 py-2 text-muted">{it.latest_result ?? "—"}</td>
              </tr>
            ))}
            {data.items.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-8 text-center text-muted">暂无正式中标供应商数据</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {data.pageCount > 1 && (
        <div className="mt-4">
          <Pagination page={data.page} pageCount={data.pageCount} href={(pn) => { const sp = new URLSearchParams(params); if (pn > 1) sp.set("page", String(pn)); else sp.delete("page"); const s = sp.toString(); return s ? `/radar/competitors?${s}` : "/radar/competitors"; }} />
        </div>
      )}
    </div>
  );
}
