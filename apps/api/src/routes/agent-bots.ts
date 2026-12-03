// Bot management API for the platform's own Bot Channel page. Writes are admin-only
// (session + CSRF) and audited; reads stay public.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { audit } from "@medinfo/backend/audit";
import { actorOf } from "@medinfo/backend/admin/auth";
import { createBot, deleteBot, getBot, listBots, updateBot, updateBotState } from "@medinfo/backend/agent/bots";
import QRCode from "qrcode";
import { adminHandler } from "./admin-auth.ts";
import { sendProblem } from "../http/respond.ts";

const CHANNELS = new Set(["wechat_uos", "webhook", "feishu_ws"]);

export function registerAgentBots(app: FastifyInstance) {
  app.get("/api/agent/bots", async (_req, reply: FastifyReply) => {
    return reply.header("Cache-Control", "no-store").send({ bots: await listBots() });
  });

  app.post("/api/agent/bots", adminHandler(async (req: FastifyRequest, reply: FastifyReply, admin) => {
    const b = (req.body ?? {}) as { name?: string; channel?: string; config?: Record<string, unknown> };
    const name = (b.name ?? "").trim().slice(0, 40);
    const channel = (b.channel ?? "").trim();
    if (!name) return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "name required" });
    if (!CHANNELS.has(channel)) return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "channel must be wechat_uos or webhook" });
    const bot = await createBot(name, channel, b.config);
    await audit(actorOf(admin), "agent.bot.create", `bot:${bot.id}`, null, null, { name, channel });
    return reply.header("Cache-Control", "no-store").send({ bot });
  }));

  app.patch("/api/agent/bots/:id", adminHandler(async (req: FastifyRequest, reply: FastifyReply, admin) => {
    const { id } = req.params as { id: string };
    const before = await getBot(id);
    if (!before) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "no such bot" });
    const b = (req.body ?? {}) as { name?: string; enabled?: boolean; config?: Record<string, unknown> };
    await updateBot(id, { name: b.name?.trim().slice(0, 40), enabled: b.enabled, config: b.config });
    const after = await getBot(id);
    await audit(actorOf(admin), "agent.bot.update", `bot:${id}`, null, before, after);
    return reply.header("Cache-Control", "no-store").send({ bot: after });
  }));

  app.get("/api/agent/bots/:id/qr", async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    const bot = await getBot(id);
    const qr = (bot?.state as { qr?: string } | undefined)?.qr;
    if (!qr) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "no pending qr" });
    const png = await QRCode.toBuffer(qr, { width: 240, margin: 1 });
    return reply.header("Cache-Control", "no-store").header("Content-Type", "image/png").send(png);
  });

  app.delete("/api/agent/bots/:id", adminHandler(async (req: FastifyRequest, reply: FastifyReply, admin) => {
    const { id } = req.params as { id: string };
    const before = await getBot(id);
    await deleteBot(id);
    await audit(actorOf(admin), "agent.bot.delete", `bot:${id}`, null, before, null);
    return reply.header("Cache-Control", "no-store").send({ ok: true });
  }));
}
