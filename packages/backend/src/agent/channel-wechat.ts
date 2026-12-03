// WeChat (UOS scan) channel adapter: runs in the worker, bridges personal WeChat to the
// platform agent. wechaty is loaded lazily so the worker boots even before it is installed.
// Scan the QR from the Bot management page; the session then lives in this worker.
import { listEnabledBots, updateBotState, type BotRow } from "./bots.ts";
import { chatTurn } from "./chat.ts";

const running = new Map<string, { stop: () => void }>();

export async function startAgentBots(): Promise<void> {
  // reconcile loop: matches running wechaty instances with enabled bots every 30s
  for (;;) {
    try {
      await reconcile();
    } catch (error) {
      console.log(JSON.stringify({ level: "warn", msg: "agent bots reconcile failed", error: String(error).slice(0, 120) }));
    }
    await new Promise((r) => setTimeout(r, 30_000));
  }
}

async function reconcile(): Promise<void> {
  const enabled = (await listEnabledBots()).filter((b) => b.channel === "wechat_uos");
  console.log(JSON.stringify({ level: "info", msg: "agent bots reconcile", enabled: enabled.length, running: running.size }));
  for (const bot of enabled) if (!running.has(bot.id)) await startBot(bot);
  for (const [id, inst] of running) if (!enabled.some((b) => b.id === id)) {
    inst.stop();
    running.delete(id);
  }
}

async function startBot(bot: BotRow): Promise<void> {
  console.log(JSON.stringify({ level: "info", msg: "wechat bot starting", bot: bot.name }));
  let wechaty: typeof import("wechaty");
  try {
    wechaty = await import("wechaty");
  } catch {
    await updateBotState(bot.id, { status: "error", error: "worker 缺少 wechaty 依赖；请从本地提交依赖清单并按部署手册重新部署" });
    return;
  }
  const whitelist = Array.isArray((bot.config as { contacts?: unknown })?.contacts)
    ? ((bot.config as { contacts: unknown[] }).contacts as string[]) : null;

  const instance = wechaty.WechatyBuilder.build({ name: "medinfo-" + bot.id.slice(0, 8), puppet: "wechaty-puppet-wechat" });

  instance
    .on("scan", (qrcode: string, status: number) => {
      void updateBotState(bot.id, { status: status === 200 ? "waiting_scan_confirm" : "waiting_scan", qr: qrcode });
    })
    .on("login", (user) => {
      void updateBotState(bot.id, { status: "online", account: user.name(), qr: null });
    })
    .on("logout", () => {
      void updateBotState(bot.id, { status: "logged_out" });
    })
    .on("error", (e: unknown) => {
      void updateBotState(bot.id, { status: "error", error: String(e).slice(0, 200) });
    })
    .on("message", async (msg) => {
      try {
        if (msg.self() || msg.type() !== 7) return; // 7 = Text; skip self and non-text
        const contact = msg.talker().name();
        if (whitelist && !whitelist.includes(contact)) return;
        const text = msg.text().trim();
        if (!text) return;
        const { reply } = await chatTurn(null, "wechat:" + bot.id, text);
        await msg.say(reply);
      } catch (e) {
        console.log(JSON.stringify({ level: "warn", msg: "wechat message failed", error: String(e).slice(0, 120) }));
      }
    });

  await instance.start();
  running.set(bot.id, {
    stop: () => {
      void instance.stop().catch(() => {});
    },
  });
  await updateBotState(bot.id, { status: "starting" });
}
