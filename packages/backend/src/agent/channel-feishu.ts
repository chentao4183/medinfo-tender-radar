// Feishu (Lark) long-connection channel: the worker connects out to Feishu over WebSocket
// (no public callback URL needed) and bridges messages to the platform agent.
// Requires a self-built app with bot capability + im:message permissions; credentials in bot.config.
import { listEnabledBots, updateBotState, type BotRow } from "./bots.ts";
import { chatTurn } from "./chat.ts";

const running = new Map<string, { stop: () => void }>();

export async function startFeishuBots(): Promise<void> {
  for (;;) {
    try {
      await reconcileFeishu();
    } catch (error) {
      console.log(JSON.stringify({ level: "warn", msg: "feishu bots reconcile failed", error: String(error).slice(0, 120) }));
    }
    await new Promise((r) => setTimeout(r, 30_000));
  }
}

async function reconcileFeishu(): Promise<void> {
  const enabled = (await listEnabledBots()).filter((b) => b.channel === "feishu_ws");
  console.log(JSON.stringify({ level: "info", msg: "feishu bots reconcile", enabled: enabled.length, running: running.size }));
  for (const bot of enabled) if (!running.has(bot.id)) await startFeishuBot(bot);
  for (const [id, inst] of running) if (!enabled.some((b) => b.id === id)) {
    inst.stop();
    running.delete(id);
  }
}

async function startFeishuBot(bot: BotRow): Promise<void> {
  const cfg = bot.config as { appId?: string; appSecret?: string };
  if (!cfg?.appId || !cfg?.appSecret) {
    await updateBotState(bot.id, { status: "need_credentials", error: "请在配置里填写 App ID / App Secret" });
    return;
  }
  console.log(JSON.stringify({ level: "info", msg: "feishu bot starting", bot: bot.name }));
  const lark = await import("@larksuiteoapi/node-sdk");
  const handled = new Set<string>();
  const client = new lark.Client({ appId: cfg.appId, appSecret: cfg.appSecret });
  const dispatcher = new lark.EventDispatcher({});
  dispatcher.register({
    "im.message.receive_v1": async (data: any) => {
      const m = data?.message;
      if (!m || m.message_type !== "text") return;
      if (handled.has(m.message_id)) return;
      handled.add(m.message_id);
      if (handled.size > 500) handled.clear();
      console.log(JSON.stringify({ level: "info", msg: "feishu msg keys", keys: Object.keys(m), chat_id: m.chat_id ?? null, top_chat_id: (data as { chat_id?: string })?.chat_id ?? null }));
      let text = "";
      try { text = String(JSON.parse(m.content)?.text ?? "").trim(); } catch { return; }
      if (!text) return;
      await updateBotState(bot.id, { pushChatId: m.chat_id });
      const { reply } = await chatTurn(null, "feishu:" + bot.id, text);
      await client.im.message.create({
        params: { receive_id_type: "chat_id" },
        data: { receive_id: m.chat_id, msg_type: "text", content: JSON.stringify({ text: reply }) },
      });
    },
  });
  const ws = new lark.WSClient({ appId: cfg.appId, appSecret: cfg.appSecret, loggerLevel: lark.LoggerLevel?.warn });
  // WSClient.start resolves on connection established and keeps the process alive.
  const stop = (() => {
    let stopped = false;
    return () => {
      stopped = true;
      ws.close?.();
    };
  })();
  void ws.start({ eventDispatcher: dispatcher }).catch((e: unknown) => {
    console.log(JSON.stringify({ level: "warn", msg: "feishu ws closed", error: String(e).slice(0, 120) }));
    running.delete(bot.id);
  });
  running.set(bot.id, { stop });
  await updateBotState(bot.id, { status: "online", error: null });
}

/** Send a text message to one chat as the bot described by the row. */
export async function sendFeishuToChat(bot: BotRow, chatId: string, text: string): Promise<void> {
  const cfg = bot.config as { appId?: string; appSecret?: string };
  const lark = await import("@larksuiteoapi/node-sdk");
  const client = new lark.Client({ appId: cfg.appId!, appSecret: cfg.appSecret! });
  await client.im.message.create({
    params: { receive_id_type: "chat_id" },
    data: { receive_id: chatId, msg_type: "text", content: JSON.stringify({ text }) },
  });
}

/** The chat the bot should push to: prefer a fresh chat.list (stale ids die when the
 *  user deletes the conversation or the app is republished), fall back to the stored one. */
export async function resolvePushChat(bot: BotRow): Promise<string | null> {
  const stored = (bot.state as { pushChatId?: string })?.pushChatId ?? null;
  const cfg = bot.config as { appId?: string; appSecret?: string };
  if (!cfg.appId || !cfg.appSecret) return stored;
  const lark = await import("@larksuiteoapi/node-sdk");
  const client = new lark.Client({ appId: cfg.appId, appSecret: cfg.appSecret });
  let fresh: string | null = null;
  try {
    const res = await client.im.chat.list({ params: { page_size: 5 } });
    fresh = (res.data?.items ?? [])[0]?.chat_id ?? null;
  } catch {
    // flappy TLS: fall back to the stored id
  }
  if (fresh && fresh !== stored) await updateBotState(bot.id, { pushChatId: fresh });
  return fresh ?? stored;
}
