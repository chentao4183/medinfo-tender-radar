import { Link, useLoaderData, useNavigate } from "react-router";
import { useState, type ReactNode } from "react";
import type { Route } from "./+types/radar.$id";
import { cachedPage, loadOr404 } from "../lib/api.server";
import { displayTitle, wan } from "../lib/format";
import { deadlineDisplayText, type DeadlineInfo } from "../lib/deadlines";
import { DispositionPanel } from "../components/tender/DispositionPanel";

export const handle = { tab: "radar" as const, name: "项目详情" };
export { pageHeaders as headers } from "../lib/api.server";

interface Project {
  id: string; orig_ref: string | null; ref_normalized: string | null; name: string;
  buyer: string | null; region: string | null; purchase_mode: string | null; lot_tag: string | null;
  stage: string; round_status: string | null; current_round: string | null;
  intent_date: string | null; announce_date: string | null; result_date: string | null;
  change_count: number | null; duration_days: number | null;
  budget_wan: number | null; award_amount_wan: number | null; award_ratio: number | null;
  agency: string | null; latest_url: string | null; data_year: string | null;
  lot_type: string | null; include_flag: string | null; verify_status: string;
  verify_note: string | null; next_review_on: string | null; remarks: string | null;
  deadline: DeadlineInfo | null; latest_title: string | null;
}
interface EventRow {
  seq_in_project: number | null; event_type: string; raw_stage: string | null;
  announced_on: string | null; title: string; amount_wan: number | null;
  announcement_id: string | null; url: string | null; source: string | null;
  change_kind: string | null; round_tag: string | null; lot_tag: string | null;
  event_key: string; cand_group: string | null; relation_verdict: string | null;
}
interface Award {
  supplier_raw: string; supplier_role: string | null; amount_wan: number | null;
  amount_basis: string | null; counts_as_award: boolean; verify_status: string;
}
interface DispositionRow {
  user_state: string; next_action: string | null; next_on: string | null;
  note: string | null; result: string | null; acted?: boolean; updated_at: string;
}
interface ActionRow { id: number; action: string; action_on: string | null; note: string | null; created_at: string }
interface DetailData {
  project: Project; events: EventRow[]; awards: Award[];
  disposition: DispositionRow | null;
  actions: ActionRow[];
}
interface LoaderData { data: DetailData; from: FromKey }

// 返回链接站内白名单：?from= 只接受四个列表入口，非法值与缺省回落项目总览（防外站跳转）
const FROM_LINKS = {
  archive: { to: "/radar/archive", label: "返回中标档案" },
  leads: { to: "/radar/leads", label: "返回商机清单" },
  doubtful: { to: "/radar/doubtful", label: "返回存疑商机" },
  awaiting: { to: "/radar/awaiting", label: "返回推进跟踪" },
} as const;
type FromKey = keyof typeof FROM_LINKS | "inbox";

export async function loader({ request, params }: Route.LoaderArgs) {
  const param = new URL(request.url).searchParams.get("from");
  const from: FromKey = param && param in FROM_LINKS ? param as FromKey : "inbox";
  const data = await loadOr404<DetailData>(`/api/tender/projects/${params.id}`, { signal: request.signal });
  return cachedPage(60, { data, from });
}

export function meta({ params }: Route.MetaArgs) {
  return [{ title: `招采雷达 · ${params.id ?? "项目"}` }, { name: "robots", content: "noindex" }];
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

const NOTE_CLAMP_CHARS = 200;

/** 备注类长文本：whitespace-pre-line 保留原文换行；超过 200 字默认折叠，点「展开」看全文。 */
function CollapsibleNote({ label, text, className }: { label: string; text: string; className: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > NOTE_CLAMP_CHARS;
  return (
    <div className={className}>
      <p className={`whitespace-pre-line ${long && !open ? "line-clamp-4" : ""}`}>{label}：{text}</p>
      {long &&
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
          className="mt-1 block underline underline-offset-2">{open ? "收起" : "展开"}</button>}
    </div>
  );
}

export default function RadarProject() {
  const { data, from } = useLoaderData<typeof loader>();
  const p = data.project;

  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-6">
      <nav className="mb-3 text-sm">
        {from === "inbox"
          ? <Link to="/radar" className="underline">‹ 返回项目总览</Link>
          : <Link to={FROM_LINKS[from].to} className="underline">‹ {FROM_LINKS[from].label}</Link>}
      </nav>

      <header className="mb-4">
        {/* 标题展示层清洗（金额噪声/源站编号/单位名紧邻重复）；buyer 为「未公开」时按 null 处理 */}
        <h1 className="text-xl font-semibold">{displayTitle(p.latest_title || p.name, p.buyer && p.buyer !== "未公开" ? p.buyer : null)}</h1>
        {p.latest_title && p.latest_title !== p.name && (
          <p className="mt-0.5 text-xs text-zinc-500">建档名：{p.name}</p>
        )}
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-zinc-500">
          <span>{p.id}</span>
          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">{p.stage}</span>
          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">{p.current_round ?? "R1"} · {p.round_status ?? ""}</span>
          {p.verify_status === "待核验" &&
            <span title={p.verify_note ?? "机器自动建档，字段未人工核实"} className="cursor-help rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-900 dark:text-amber-200">待核验</span>}
          {p.lot_type && <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">{p.lot_type}</span>}
        </p>
      </header>

      <section className="mb-6 rounded-xl bg-surface p-4 ring-1 ring-line">
        <h2 className="mb-3 text-sm font-medium">市场情报三节点</h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Fact label="意向/需求首次公告">{p.intent_date ?? "—"}</Fact>
          <Fact label="当前轮次采购公告">{p.announce_date ?? "—"}</Fact>
          <Fact label="首次结果公告">{p.result_date ?? "—"}</Fact>
        </dl>
      </section>

      <section className="mb-6 rounded-xl bg-surface p-4 ring-1 ring-line">
        <h2 className="mb-3 text-sm font-medium">项目事实</h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Fact label="采购单位">{p.buyer ?? "—"}</Fact>
          <Fact label="地区">{p.region ?? "—"}</Fact>
          <Fact label="采购方式">{p.purchase_mode ?? "—"}</Fact>
          <Fact label="采购历时">{p.duration_days != null ? `${p.duration_days} 天` : "—"}</Fact>
          <Fact label="预算">{wan(p.budget_wan)}</Fact>
          <Fact label="中标金额">{wan(p.award_amount_wan)}</Fact>
          <Fact label="折扣率">{p.award_ratio != null ? p.award_ratio.toFixed(3) : "—"}</Fact>
          <Fact label="代理机构">{p.agency ?? "—"}</Fact>
          <Fact label="项目编号">{p.ref_normalized ?? p.orig_ref ?? "—"}</Fact>
          <Fact label="变更次数">{p.change_count ?? "—"}</Fact>
          <Fact label="数据年份">{p.data_year ?? "—"}</Fact>
          <Fact label="核验状态">{p.verify_status}{p.next_review_on ? ` · 复查 ${p.next_review_on}` : ""}</Fact>
          <Fact label="报名/获取截止">
            {deadlineDisplayText(p.deadline?.reg, p.deadline?.status)}
            {p.deadline?.reg?.source_event_key && <span className="ml-1 text-xs text-zinc-400">来源 {p.deadline.reg.source_event_key}</span>}
          </Fact>
          <Fact label="投标/递交截止">
            {deadlineDisplayText(p.deadline?.bid, p.deadline?.status)}
            {p.deadline?.bid?.source_event_key && <span className="ml-1 text-xs text-zinc-400">来源 {p.deadline.bid.source_event_key}</span>}
          </Fact>
        </dl>
        {p.verify_note && <CollapsibleNote className="mt-3 text-sm text-amber-700 dark:text-amber-300" label="待核验事项" text={p.verify_note} />}
        {p.remarks && <CollapsibleNote className="mt-2 text-xs text-zinc-500" label="备注" text={p.remarks} />}
      </section>

      {data.awards.length > 0 &&
        <section className="mb-6 rounded-xl bg-surface p-4 ring-1 ring-line">
          <h2 className="mb-3 text-sm font-medium">中标 / 供应商</h2>
          <ul className="space-y-2">
            {data.awards.map((a, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-3 text-sm">
                <span className="font-medium">{a.supplier_raw}</span>
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">{a.supplier_role ?? "unknown"}</span>
                <span>{wan(a.amount_wan)}</span>
                {!a.counts_as_award && <span className="text-xs text-amber-700 dark:text-amber-300">拟定,不计业绩</span>}
              </li>
            ))}
          </ul>
        </section>}

      <section className="mb-6">
        <h2 className="mb-3 text-sm font-medium">公告事件时间线({data.events.length})</h2>
        {data.events.length === 0
          ? <p className="rounded-xl bg-surface px-4 py-6 text-center text-sm text-zinc-500 ring-1 ring-line">暂无公告事件——该条目由人工登记，未挂公告原文</p>
          : <ol className="space-y-3">
              {data.events.map((e) => (
                <li key={e.event_key} className="rounded-xl bg-surface p-3 ring-1 ring-line">
                  <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
                    <span className="whitespace-nowrap font-medium">{e.announced_on ?? "日期未知"}</span>
                    <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">{e.event_type}</span>
                    {e.round_tag && <span className="text-xs text-zinc-500">{e.round_tag}</span>}
                    {e.amount_wan != null && <span className="text-xs">{wan(e.amount_wan)}</span>}
                  </div>
                  {e.url
                    ? <a href={e.url} target="_blank" rel="noreferrer" className="mt-1 block text-sm underline decoration-zinc-300 underline-offset-2">{e.title}</a>
                    : <p className="mt-1 text-sm">{e.title}</p>}
                  <p className="mt-1 text-xs text-zinc-500">
                    {e.source ?? "公告来源"}{e.announcement_id ? ` · 公告号 ${e.announcement_id}` : ""}
                    {e.lot_tag ? ` · ${e.lot_tag}` : ""}
                  </p>
                </li>
              ))}
            </ol>}
      </section>

      {p.verify_status === "待核验" && <VerifyNotice id={p.id} note={p.verify_note} nextReview={p.next_review_on} />}
      <DispositionPanel projectId={p.id} initial={data.disposition ?? undefined} actions={data.actions ?? []} />
    </main>
  );
}

function VerifyNotice({ id, note, nextReview }: { id: string; note: string | null; nextReview: string | null }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const what = note ?? "机器自动建档，字段未人工核实（标题/单位/链接已由采集流程核过，预算等商务字段以公告原文为准）";
  const confirm = async () => {
    setBusy(true);
    try {
      await fetch(`/api/tender/review/project/${id}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      await fetch(`/api/tender/projects/${id}/actions`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "核验确认：公告与字段人工核对无误，转已核验" }),
      });
      navigate(0);
    } finally { setBusy(false); }
  };
  return (
    <section className="mb-6 rounded-xl bg-amber-50 p-4 ring-1 ring-amber-200 dark:bg-amber-900/30 dark:ring-amber-800">
      <h2 className="mb-1 text-sm font-medium text-amber-800 dark:text-amber-200">数据待人工核验</h2>
      <p className="text-sm text-amber-700 dark:text-amber-300">{what}{nextReview ? ` · 复查 ${nextReview}` : ""}</p>
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        <Link to="/radar/review" className="rounded-md bg-raised px-3 py-1 underline ring-1 ring-amber-300 dark:ring-amber-700">去核验队列</Link>
        <button onClick={() => { void confirm(); }} disabled={busy}
          className="rounded-md bg-zinc-900 px-3 py-1 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">确认无误，标记已核验</button>
      </div>
    </section>
  );
}
