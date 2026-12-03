import { Link, useLoaderData } from "react-router";
import { useState } from "react";
import type { Route } from "./+types/radar-review";
import { cachedPage, loadOr404 } from "../lib/api.server";
import { useTenderMe, writeAuthFailure, writeHeaders } from "../lib/tender-write";

export const handle = { tab: "radar" as const, name: "审核队列" };
export { pageHeaders as headers } from "../lib/api.server";

interface ReviewProject {
  id: string; name: string; buyer: string | null; region: string | null; stage: string;
  round_status: string | null; verify_status: string; verify_note: string | null;
  result_date: string | null; evidence_url: string | null; evidence_title: string | null;
}
interface ReviewItem {
  id: number; event_key: string; title: string; status: string; error_code: string | null; at: string;
}
interface ReviewData { projects: ReviewProject[]; items: ReviewItem[] }

export async function loader({ request }: Route.LoaderArgs) {
  const data = await loadOr404<ReviewData>("/api/tender/review", { signal: request.signal });
  return cachedPage(15, { data });
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "招采雷达 · 审核队列" }, { name: "robots", content: "noindex" }];
}

// 结果项目的录入草稿：供应商必填，金额未披露可留空、填了必须是有效非负数（万）。
function ResultForm({ p, busy, onConfirm, onPark }: {
  p: ReviewProject; busy: boolean;
  onConfirm: (id: string, supplier: string, amount: string) => void;
  onPark: (id: string) => void;
}) {
  const [supplier, setSupplier] = useState("");
  const [amount, setAmount] = useState("");
  const supplierOk = supplier.trim() !== "";
  const amt = amount.trim();
  const amountOk = amt === "" || (Number.isFinite(Number(amt)) && Number(amt) >= 0);
  const ok = supplierOk && amountOk;
  const hintId = `review-hint-${p.id}`;
  return (
    <div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor={`review-supplier-${p.id}`} className="text-xs text-zinc-500">供应商*</label>
        <input id={`review-supplier-${p.id}`} value={supplier} onChange={(e) => setSupplier(e.target.value)}
          placeholder="供应商名称" aria-required="true" aria-describedby={hintId}
          className="w-56 rounded-md bg-surface px-2 py-1 ring-1 ring-line" />
        <label htmlFor={`review-amount-${p.id}`} className="text-xs text-zinc-500">金额(万)</label>
        <input id={`review-amount-${p.id}`} value={amount} onChange={(e) => setAmount(e.target.value)}
          placeholder="未披露可留空" inputMode="decimal" aria-invalid={!amountOk}
          aria-describedby={hintId}
          className="w-24 rounded-md bg-surface px-2 py-1 ring-1 ring-line" />
        <button onClick={() => onConfirm(p.id, supplier.trim(), amt)} disabled={busy || !ok}
          className="rounded-md bg-zinc-900 px-3 py-1 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
          确认核验
        </button>
        <button onClick={() => onPark(p.id)} disabled={busy} className="rounded-md bg-raised px-3 py-1 underline disabled:opacity-40">搁置一周</button>
      </div>
      <p id={hintId} role={amountOk ? undefined : "alert"} className={`mt-1 text-xs ${amountOk ? "text-zinc-500" : "text-red-600"}`}>
        {amountOk ? "供应商为必填；金额未披露可留空。" : "金额需为非负数，未披露可留空。"}
      </p>
    </div>
  );
}

export default function RadarReview() {
  const { data } = useLoaderData<typeof loader>();
  const me = useTenderMe();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // 写操作统一守卫：失败给出提示并留在本页，成功才刷新；busy 期间禁止重复提交（Codex C06 计划项）。
  // 接口是管理员专属：401 去登录并回跳本页，403 为会话过期（PLAT-20261110-01）。
  async function run(key: string, fn: () => Promise<Response>, okHint?: () => void): Promise<boolean> {
    if (busy) return false;
    setMsg(null);
    setBusy(key);
    try {
      const res = await fn();
      if (!res.ok) {
        setMsg(writeAuthFailure(res) ?? "操作失败，请重试");
        return false;
      }
      okHint?.();
      location.reload();
      return true;
    } catch {
      setMsg("网络异常，请重试");
      return false;
    } finally {
      setBusy(null);
    }
  }

  const confirm = (id: string, supplier: string, amount: string) =>
    run(`p:${id}`, () => fetch(`/api/tender/review/project/${id}`, {
      method: "POST", headers: writeHeaders(me),
      body: JSON.stringify({ supplier, amount_wan: amount ? Number(amount) : undefined, confirm: true }),
    }));
  const confirmOnly = (id: string) =>
    run(`p:${id}`, () => fetch(`/api/tender/review/project/${id}`, {
      method: "POST", headers: writeHeaders(me),
      body: JSON.stringify({ confirm: true }),
    }));
  const park = (id: string) =>
    run(`p:${id}`, () => fetch(`/api/tender/review/project/${id}`, {
      method: "POST", headers: writeHeaders(me),
      body: JSON.stringify({ park: true }),
    }));
  const verdict = (itemId: number, v: "rerun" | "reject") =>
    run(`i:${itemId}`, () => fetch(`/api/tender/review/item/${itemId}/${v}`, { method: "POST", headers: writeHeaders(me) }));

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6">
      <nav className="mb-3 text-sm"><Link to="/radar" className="underline">‹ 返回项目总览</Link></nav>
      <h1 className="text-lg font-semibold">审核队列</h1>
      <p className="mb-5 text-xs text-zinc-500">管线拿不准的项目和公告,在这里对照证据、补字段、确认或驳回。结果已出的项目录入供应商/金额;调研/意向等早期信号核对公告与字段后直接确认,无需录金额。</p>
      {me !== undefined && !me.authenticated && (
        <p className="mb-4 text-xs text-amber-700 dark:text-amber-300">
          确认、搁置、重跑等操作需要登录。<a href={`/api/auth/login?return=${encodeURIComponent(location.pathname)}`} className="underline">去登录</a>，登录后回到本页。
        </p>
      )}
      {msg && <p className="mb-4 text-sm text-red-600">{msg}</p>}

      <h2 className="mb-2 text-sm font-semibold">待核验项目({data.projects.length})</h2>
      <div className="mb-8 space-y-4">
        {data.projects.map((p) => {
          const needsResultForm = p.result_date != null;
          return (
          <div key={p.id} className="rounded-xl bg-surface p-4 ring-1 ring-line" data-review-project={p.id}>
            <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
              <Link to={`/radar/${p.id}`} className="font-medium underline">{p.name}</Link>
              <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">{p.stage}</span>
              <span className="text-xs text-zinc-500">{p.id} · {p.buyer ?? "单位未知"} · {p.region ?? "—"}</span>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              {needsResultForm
                ? (p.verify_note ? `缺口:${p.verify_note}` : "结果已出但未录入供应商/金额")
                : (p.verify_note ?? "机器建档,人工核对公告与字段后确认;早期信号阶段无供应商/金额可录")}
              {p.evidence_url && <> · 证据:<a href={p.evidence_url} target="_blank" rel="noreferrer" className="underline">{p.evidence_title ?? "原公告"}</a></>}
            </p>
            {needsResultForm ? (
              <ResultForm p={p} busy={busy !== null}
                onConfirm={(id, sup, amount) => void confirm(id, sup, amount)}
                onPark={(id) => void park(id)} />
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                <button onClick={() => void confirmOnly(p.id)} disabled={busy !== null}
                  className="rounded-md bg-zinc-900 px-3 py-1 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
                  确认无误，标记已核验
                </button>
                <button onClick={() => void park(p.id)} disabled={busy !== null} className="rounded-md bg-raised px-3 py-1 underline disabled:opacity-40">搁置一周</button>
              </div>
            )}
          </div>
          );
        })}
        {data.projects.length === 0 && <p className="text-sm text-zinc-500">没有待核验项目 🎉</p>}
      </div>

      <h2 className="mb-2 text-sm font-semibold">管线积压({data.items.length})</h2>
      <div className="space-y-2">
        {data.items.map((it) => (
          <div key={it.id} className="flex flex-wrap items-center gap-x-3 rounded-xl bg-surface p-3 text-sm ring-1 ring-line">
            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">{it.status}</span>
            <span className="min-w-0 flex-1 truncate">{it.title}</span>
            <span className="text-xs text-zinc-500">{it.error_code ?? ""} · {it.at}</span>
            <button onClick={() => void verdict(it.id, "rerun")} disabled={busy !== null} className="underline disabled:opacity-40">重跑</button>
            <button onClick={() => void verdict(it.id, "reject")} disabled={busy !== null} className="underline text-red-600 disabled:opacity-40">驳回</button>
          </div>
        ))}
        {data.items.length === 0 && <p className="text-sm text-zinc-500">没有积压。</p>}
      </div>
    </main>
  );
}
