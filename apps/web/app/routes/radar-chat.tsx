import { useEffect, useRef, useState } from "react";
import type { Route } from "./+types/radar-chat";

export const handle = { tab: "radar" as const, name: "助手" };
export { pageHeaders as headers } from "../lib/api.server";

interface Msg { role: "user" | "assistant"; content: string }

const EXAMPLES = ["最近有哪些新招标", "广东的中标结果", "P0101 什么情况"];
const FAIL_REPLY = "(服务暂时不可用，请重试)";

export function meta({}: Route.MetaArgs) {
  return [{ title: "招采雷达 · 助手" }, { name: "robots", content: "noindex" }];
}

export default function RadarChat() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const sessionId = useRef<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    boxRef.current?.scrollTo(0, boxRef.current.scrollHeight);
  }, [messages]);

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", content: text }]);
    setBusy(true);
    try {
      const res = await fetch("/api/agent/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: sessionId.current, message: text, channel: "web" }),
      });
      if (!res.ok) {
        setMessages((m) => [...m, { role: "assistant", content: FAIL_REPLY }]);
        return;
      }
      const data = await res.json();
      sessionId.current = data.sessionId ?? sessionId.current;
      setMessages((m) => [...m, { role: "assistant", content: data.reply ?? "(无回复)" }]);
    } catch {
      setMessages((m) => [...m, { role: "assistant", content: FAIL_REPLY }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex h-[calc(100vh-8rem)] w-full max-w-3xl flex-col px-4 py-4">
      <header className="mb-2">
        <h1 className="text-lg font-semibold">招采雷达助手</h1>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
          <span>试试：</span>
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button"
              onClick={() => { setInput(ex); inputRef.current?.focus(); }}
              className="cursor-pointer rounded-full bg-raised px-2 py-0.5 text-xs ring-1 ring-line hover:text-zinc-700 dark:hover:text-zinc-300">
              {ex}
            </button>
          ))}
        </div>
      </header>
      <div ref={boxRef} className="flex-1 space-y-3 overflow-y-auto rounded-xl bg-surface p-3 ring-1 ring-line">
        {messages.length === 0 && <p className="text-sm text-zinc-500">问我任何招采情报。</p>}
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "text-right" : ""}>
            <div className={`inline-block max-w-[85%] whitespace-pre-wrap rounded-xl px-3 py-2 text-left text-sm ${m.role === "user" ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : "bg-raised"}`}>
              {m.content}
            </div>
          </div>
        ))}
        {busy && <p className="text-xs text-zinc-500">查询中…</p>}
      </div>
      <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
        <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} placeholder="输入问题…"
          className="flex-1 rounded-lg bg-surface px-3 py-2 text-sm ring-1 ring-line" />
        <button type="submit" disabled={busy}
          className="rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900">
          发送
        </button>
      </form>
    </main>
  );
}
