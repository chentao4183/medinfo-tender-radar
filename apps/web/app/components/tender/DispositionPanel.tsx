import { useNavigate } from "react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTenderMe, writeAuthFailure, writeHeaders } from "../../lib/tender-write";

interface ActionRow { id: number; action: string; action_on: string | null; note: string | null; created_at: string }
interface Disposition {
  user_state: string; next_action: string | null; next_on: string | null;
  note: string | null; result: string | null; acted?: boolean; updated_at: string;
}

const STATES: Array<{ key: string; label: string }> = [
  { key: "inbox", label: "待处理" },
  { key: "following", label: "跟进中" },
  { key: "closed", label: "已关闭" },
];
const RESULTS: Array<{ key: string; label: string }> = [
  { key: "won", label: "赢" }, { key: "lost", label: "输" },
  { key: "no_fit", label: "不匹配" }, { key: "no_response", label: "无响应" }, { key: "unknown", label: "待定" },
];

export function DispositionPanel({ projectId, initial, actions }: {
  projectId: string; initial?: Disposition & { acted?: boolean }; actions: ActionRow[];
}) {
  const [d, setD] = useState<Disposition & { acted?: boolean } | null>(initial ?? null);
  const [actionText, setActionText] = useState("");
  const [actionOn, setActionOn] = useState("");
  const [nextAction, setNextAction] = useState(initial?.next_action ?? "");
  const [nextOn, setNextOn] = useState(initial?.next_on ?? "");
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<{ kind: "error" | "saved"; text: string } | null>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 请求代际：projectId 切换后旧请求的响应作废，不回写新项目的面板（Codex U3）
  const epochRef = useRef(0);
  const navigate = useNavigate();
  const me = useTenderMe();

  const call = useCallback(async (path: string, method: string, body?: unknown): Promise<boolean> => {
    if (savedTimer.current) { clearTimeout(savedTimer.current); savedTimer.current = null; }
    const epoch = epochRef.current;
    setMsg(null);
    setPending(true);
    try {
      const res = await fetch(path, { method, headers: writeHeaders(me), body: body ? JSON.stringify(body) : undefined });
      const data = await res.json().catch(() => null);
      if (epochRef.current !== epoch) return false;
      if (!res.ok) {
        setMsg({ kind: "error", text: writeAuthFailure(res) ?? "保存失败，请重试" });
        return false;
      }
      if (!data?.disposition) {
        setMsg({ kind: "error", text: "保存失败，请重试" });
        return false;
      }
      setD(data.disposition);
      setNextAction(data.disposition.next_action ?? "");
      setNextOn(data.disposition.next_on ?? "");
      return true;
    } catch {
      if (epochRef.current !== epoch) return false;
      setMsg({ kind: "error", text: "保存失败，请重试" });
      return false;
    } finally {
      if (epochRef.current === epoch) setPending(false);
    }
  }, [me]);

  useEffect(() => () => { if (savedTimer.current) clearTimeout(savedTimer.current); }, []);
  useEffect(() => {
    epochRef.current += 1;
    if (savedTimer.current) { clearTimeout(savedTimer.current); savedTimer.current = null; }
    setD(initial ?? null); setNextAction(initial?.next_action ?? ""); setNextOn(initial?.next_on ?? ""); setMsg(null); setPending(false);
  }, [projectId]);

  const st = d?.user_state ?? "inbox";
  const needsLogin = me !== undefined && !me.authenticated;
  return (
    <section className="mb-6 rounded-xl bg-surface p-4 ring-1 ring-line">
      <h2 className="mb-3 text-sm font-medium">我的跟进 <span className="text-xs font-normal text-zinc-500">跟进状态，与数据核验无关</span></h2>
      {needsLogin && (
        <p className="mb-3 text-xs text-amber-700 dark:text-amber-300">
          保存跟进需要登录。<a href={`/api/auth/login?return=${encodeURIComponent(location.pathname)}`} className="underline">去登录</a>，登录后回到本页。
        </p>
      )}
      <div className="mb-3 flex flex-wrap gap-2 text-sm">
        {STATES.map((s) => (
          <button key={s.key} disabled={pending}
            onClick={async () => { const ok = await call(`/api/tender/projects/${projectId}/disposition`, "PUT", { userState: s.key }); if (ok) navigate(0); }}
            className={`rounded-full px-3 py-1 ring-1 disabled:opacity-40 ${st === s.key ? "bg-zinc-900 text-white ring-zinc-900 dark:bg-zinc-100 dark:text-zinc-900 dark:ring-zinc-100" : "bg-raised ring-line"}`}>
            {s.label}
          </button>
        ))}
        {d?.acted && <span className="self-center text-xs text-zinc-500">已有行动记录</span>}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <input value={nextAction} onChange={(e) => setNextAction(e.target.value)} placeholder="下一步动作,如:周五前联系设备科"
          className="min-w-52 flex-1 rounded-md bg-surface px-2 py-1 ring-1 ring-line" />
        <input type="date" value={nextOn} onChange={(e) => setNextOn(e.target.value)} className="rounded-md bg-surface px-2 py-1 ring-1 ring-line" />
        <button disabled={pending}
          onClick={async () => {
            const ok = await call(`/api/tender/projects/${projectId}/disposition`, "PUT", { nextAction, nextOn: nextOn || null });
            if (!ok) return;
            setMsg({ kind: "saved", text: "已保存" });
            savedTimer.current = setTimeout(() => setMsg(null), 2000);
          }}
          className="rounded-md bg-raised px-3 py-1 underline disabled:opacity-40">
          {pending ? "保存中…" : msg?.kind === "saved" ? "已保存" : "保存下一步"}
        </button>
        {msg?.kind === "error" && <span className="text-xs text-red-600">{msg.text}</span>}
        {d?.result && <span className="text-xs">结果:{RESULTS.find((r) => r.key === d.result)?.label ?? d.result}</span>}
      </div>
      {st === "closed" && (
        <div className="mb-3 flex flex-wrap gap-2 text-sm">
          {RESULTS.map((r) => (
            <button key={r.key} disabled={pending}
              onClick={async () => { const ok = await call(`/api/tender/projects/${projectId}/disposition`, "PUT", { result: r.key }); if (ok) navigate(0); }}
              className={`rounded px-2 py-1 text-xs ring-1 disabled:opacity-40 ${d?.result === r.key ? "bg-accent-softer ring-accent" : "bg-raised ring-line"}`}>{r.label}</button>
          ))}
        </div>
      )}
      <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        <input value={actionText} onChange={(e) => setActionText(e.target.value)} placeholder="记一条行动,如:电话联系设备科"
          className="min-w-52 flex-1 rounded-md bg-surface px-2 py-1 ring-1 ring-line" />
        <input type="date" value={actionOn} onChange={(e) => setActionOn(e.target.value)} className="rounded-md bg-surface px-2 py-1 ring-1 ring-line" />
        <button onClick={async () => {
            if (!actionText.trim()) return;
            const ok = await call(`/api/tender/projects/${projectId}/actions`, "POST", { action: actionText.trim(), actionOn: actionOn || null });
            if (ok) { setActionText(""); setActionOn(""); navigate(0); }
          }}
          disabled={pending || !actionText.trim()}
          className="rounded-md bg-zinc-900 px-3 py-1 text-white disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900">
          {pending ? "保存中…" : "记行动"}
        </button>
      </div>
      {actions.length > 0 && (
        <ul className="space-y-1 text-sm text-ink-2">
          {actions.map((a) => (
            <li key={a.id}>· {a.action}{a.action_on ? `（${a.action_on}）` : ""}{a.note ? ` — ${a.note}` : ""} <span className="text-xs text-zinc-400">{a.created_at}</span></li>
          ))}
        </ul>
      )}
    </section>
  );
}
