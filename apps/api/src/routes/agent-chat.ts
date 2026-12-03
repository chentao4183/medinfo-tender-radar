// Platform chat agent API: POST a message, get the platform's answer back (LAN-open for now).
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { chatHistory, chatTurn } from "@medinfo/backend/agent/chat";
import { sendProblem } from "../http/respond.ts";

export function registerAgentChat(app: FastifyInstance) {
  app.post("/api/agent/chat", async (req: FastifyRequest, reply: FastifyReply) => {
    const body = (req.body ?? {}) as { sessionId?: string; message?: string; channel?: string };
    const message = (body.message ?? "").trim().slice(0, 500);
    if (!message) return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "message required" });
    const r = await chatTurn(body.sessionId ?? null, body.channel ?? "web", message);
    return reply.header("Cache-Control", "no-store").send(r);
  });

  app.get("/api/agent/chat", async (req: FastifyRequest, reply: FastifyReply) => {
    const q = (req.query ?? {}) as Record<string, string>;
    const sessionId = (q.sessionId ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(sessionId)) return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "sessionId required" });
    return reply.header("Cache-Control", "no-store").send({ messages: await chatHistory(sessionId) });
  });
}
