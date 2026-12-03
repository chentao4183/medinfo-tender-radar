import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/agent-bots";
import { useTenderMe, writeAuthFailure, writeHeaders } from "../lib/tender-write";

export const handle = { tab: "me" as const, name: "机器人管理" };
export { pageHeaders as headers } from "../lib/api.server";

interface Bot {
  id: string; name: string; channel: string; enabled: boolean;
  config: Record<string, unknown>; state: Record<string, unknown>;
}

export function meta({}: Route.MetaArgs) {
  return [{ title: "招采雷达 · 机器人管理" }, { name: "robots", content: "noindex" }];
}

const CHANNEL_LABEL: Record<string, string> = {
  wechat_uos: "微信（扫码）", webhook: "Webhook", feishu_ws: "飞书（长连接）",
};
const STATE_LABEL: Record<string, string> = {
  waiting_scan: "等待扫码", waiting_scan_confirm: "等待手机确认", online: "在线",
  starting: "启动中", logged_out: "已掉线", error: "异常",
};

type Notice = { kind: "error" | "success"; text: string };

async function responseDetail(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null) as { detail?: unknown } | null;
  return typeof body?.detail === "string" && body.detail.trim() ? body.detail : fallback;
}

export default function AgentBots() {
  const me = useTenderMe();
  const [bots, setBots] = useState<Bot[]>([]);
  const [name, setName] = useState("");
  const [channel, setChannel] = useState("wechat_uos");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busyBot, setBusyBot] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [qrTick, setQrTick] = useState(Date.now());
  const [appId, setAppId] = useState("");
  const [appSecret, setAppSecret] = useState("");

  const load = useCallback(async (announceFailure: boolean) => {
    try {
      const res = await fetch("/api/agent/bots");
      if (!res.ok) throw new Error(await responseDetail(res, "机器人列表加载失败"));
      const data = await res.json() as { bots?: unknown };
      if (!Array.isArray(data.bots)) throw new Error("机器人列表返回格式不正确");
      setBots(data.bots as Bot[]);
    } catch (error) {
      if (announceFailure) {
        setNotice({ kind: "error", text: error instanceof Error ? error.message : "机器人列表加载失败" });
      }
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load(true);
    const t = setInterval(() => { void load(false); setQrTick(Date.now()); }, 5000); // 扫码状态轮询
    return () => clearInterval(t);
  }, [load]);

  async function create() {
    if (!name.trim() || creating) return;
    setNotice(null);
    setCreating(true);
    try {
      const res = await fetch("/api/agent/bots", {
        method: "POST", headers: writeHeaders(me),
        body: JSON.stringify({ name, channel, config: channel === "feishu_ws" ? { appId: appId.trim(), appSecret: appSecret.trim() } : undefined }),
      });
      if (!res.ok) {
        throw new Error(writeAuthFailure(res) ?? await responseDetail(res, "创建失败，请重试"));
      }
      setName(""); setAppId(""); setAppSecret("");
      await load(false);
      setNotice({ kind: "success", text: `已创建机器人「${name.trim()}」` });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "创建失败，请重试" });
    } finally {
      setCreating(false);
    }
  }
  async function toggle(b: Bot) {
    if (busyBot) return;
    setNotice(null);
    setConfirmDelete(null);
    setBusyBot(b.id);
    try {
      const res = await fetch(`/api/agent/bots/${b.id}`, {
        method: "PATCH", headers: writeHeaders(me), body: JSON.stringify({ enabled: !b.enabled }),
      });
      if (!res.ok) {
        throw new Error(writeAuthFailure(res) ?? await responseDetail(res, `${b.enabled ? "停用" : "启用"}失败，请重试`));
      }
      await load(false);
      setNotice({ kind: "success", text: `已${b.enabled ? "停用" : "启用"}「${b.name}」` });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "操作失败，请重试" });
    } finally {
      setBusyBot(null);
    }
  }
  async function remove(b: Bot) {
    if (busyBot) return;
    setNotice(null);
    setBusyBot(b.id);
    try {
      const res = await fetch(`/api/agent/bots/${b.id}`, { method: "DELETE", headers: writeHeaders(me, false) });
      if (!res.ok) {
        throw new Error(writeAuthFailure(res) ?? await responseDetail(res, "删除失败，请重试"));
      }
      setBots((current) => current.filter((item) => item.id !== b.id));
      setConfirmDelete(null);
      setNotice({ kind: "success", text: `已删除机器人「${b.name}」` });
    } catch (error) {
      setNotice({ kind: "error", text: error instanceof Error ? error.message : "删除失败，请重试" });
    } finally {
      setBusyBot(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6">
      <nav className="mb-3 text-sm"><Link to="/radar/chat" className="underline">‹ 返回助手</Link></nav>
      <h1 className="mb-1 text-lg font-semibold">机器人管理</h1>
      <p className="mb-4 text-xs text-zinc-500">把聊天工具接入平台助手。个人微信走扫码绑定（UOS 协议，部分账号不可用，建议绑定小号）。</p>
      {me !== undefined && !me.authenticated && (
        <p className="mb-3 text-xs text-amber-700 dark:text-amber-300">
          新建、启停、删除机器人需要登录。<a href={`/api/auth/login?return=${encodeURIComponent(location.pathname)}`} className="underline">去登录</a>，登录后回到本页。
        </p>
      )}

      <div className="mb-5 flex flex-wrap gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="机器人名称"
          className="min-w-40 flex-1 rounded-lg bg-surface px-3 py-2 text-sm ring-1 ring-line" />
        <select value={channel} onChange={(e) => setChannel(e.target.value)}
          className="rounded-lg bg-surface px-2 py-2 text-sm ring-1 ring-line">
          <option value="wechat_uos">微信（扫码）</option>
          <option value="feishu_ws">飞书（长连接）</option>
        </select>
        {channel === "feishu_ws" && (
          <>
            <input value={appId} onChange={(e) => setAppId(e.target.value)} placeholder="App ID"
              className="w-40 rounded-lg bg-surface px-3 py-2 text-sm ring-1 ring-line" />
            <input value={appSecret} onChange={(e) => setAppSecret(e.target.value)} placeholder="App Secret" type="password"
              className="w-40 rounded-lg bg-surface px-3 py-2 text-sm ring-1 ring-line" />
          </>
        )}
        <button onClick={() => void create()} disabled={!name.trim() || creating}
          className="rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
          {creating ? "创建中…" : "新建"}
        </button>
      </div>
      {notice && <p className={`mb-3 text-sm ${notice.kind === "error" ? "text-red-600" : "text-green-700 dark:text-green-400"}`}>{notice.text}</p>}

      <div className="space-y-4">
        {loading && <p className="text-sm text-zinc-500">加载中…</p>}
        {!loading && bots.map((b) => {
          const state = (b.state || {}) as { status?: string; qr?: string; error?: string };
          const st = String(state.status ?? "-");
          const qr = typeof state.qr === "string" ? state.qr : "";
          const confirming = confirmDelete === b.id;
          return (
            <div key={b.id} className="rounded-xl bg-surface p-4 ring-1 ring-line">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-medium">{b.name}</span>
                  <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-xs dark:bg-zinc-800">{CHANNEL_LABEL[b.channel] ?? b.channel}</span>
                  <span className={`ml-2 inline-block rounded px-1.5 py-0.5 text-xs ${b.enabled ? "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200" : "bg-zinc-100 dark:bg-zinc-800"}`}>
                    {b.enabled ? STATE_LABEL[st] ?? st : "已停用"}
                  </span>
                </div>
                <div className="flex flex-none gap-2 whitespace-nowrap text-sm">
                  <button onClick={() => { setConfirmDelete(null); void toggle(b); }} disabled={busyBot !== null}
                    className="underline disabled:opacity-40">{busyBot === b.id ? "处理中…" : b.enabled ? "停用" : "启用"}</button>
                  {confirming
                    ? <>
                        <button onClick={() => void remove(b)} disabled={busyBot !== null}
                          className="rounded bg-red-600 px-2 py-0.5 text-white disabled:opacity-40">确认删除</button>
                        <button onClick={() => setConfirmDelete(null)} disabled={busyBot !== null}
                          className="underline disabled:opacity-40">取消</button>
                      </>
                    : <button onClick={() => { setNotice(null); setConfirmDelete(b.id); }} disabled={busyBot !== null}
                        className="text-red-600 underline disabled:opacity-40">删除</button>}
                </div>
              </div>
              {b.enabled && b.channel === "wechat_uos" && st.startsWith("waiting_scan") && (
                <div className="mt-3 flex items-center gap-4">
                  <img src={`/api/agent/bots/${b.id}/qr?t=${qrTick}`} alt="微信扫码" className="h-40 w-40 rounded bg-white p-1" />
                  <p className="text-xs text-zinc-500">用手机微信扫码登录<br />扫码后在手机上确认</p>
                </div>
              )}
              {typeof state.error === "string" && state.error &&
                <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{state.error}</p>}
            </div>
          );
        })}
        {!loading && bots.length === 0 && <p className="text-sm text-zinc-500">还没有机器人,上面新建一个。</p>}
      </div>
    </main>
  );
}
