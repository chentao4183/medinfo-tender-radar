// Tender announcement ingestion for the local collector (roadmap T1).
// Bearer token (own secret, only tender:import) and strict payload bounds.
// Items land in tender.import_items and a same-transaction pg-boss job wakes the worker.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { randomUUID } from "node:crypto";
import { credential } from "@medinfo/backend/config";
import { sql } from "@medinfo/backend/db";
import { enqueue, QUEUES } from "@medinfo/backend/jobs/queue";
import { contentHash } from "@medinfo/backend/tender/ingest";
import { sendProblem } from "../http/respond.ts";

const MAX_ITEMS = 50;
const MAX_CONTENT = 50_000;
const URL_ALLOW = /^https?:$/i;

function authorized(req: FastifyRequest): boolean {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const expected = credential("auth", "TENDER_IMPORT_TOKEN") ?? "";
  if (!expected || !token || token.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

interface AnnIn {
  event_key: string; title: string; announced_on?: string; url?: string; content_text?: string; source?: string;
  extracted?: Record<string, unknown>;
}

export function registerTenderImport(app: FastifyInstance) {
  app.post("/api/tender/import", async (req: FastifyRequest, reply: FastifyReply) => {
    if (!authorized(req)) return sendProblem(req, reply, { status: 401, code: "unauthorized", detail: "bad or missing bearer token" });
    const body = (req.body ?? {}) as { announcements?: AnnIn[] };
    const items = body.announcements ?? [];
    if (!items.length || items.length > MAX_ITEMS) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: `announcements must hold 1..${MAX_ITEMS} items` });
    }
    const batchId = randomUUID();
    let received = 0;
    let duplicated = 0;
    for (const a of items) {
      if (!a.event_key || !a.title) {
        return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "each item needs event_key and title" });
      }
      if (a.url && !URL_ALLOW.test(new URL(a.url).protocol)) {
        return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: `url not allowed: ${a.url.slice(0, 80)}` });
      }
      const content = (a.content_text ?? "").slice(0, MAX_CONTENT);
      const announced = a.announced_on && /^\d{4}-\d{2}-\d{2}$/.test(a.announced_on) ? a.announced_on : null;
      const hash = content ? contentHash(content) : contentHash(a.title);
      const ins = await sql.begin(async (tx) => {
        const r = await tx`
          INSERT INTO tender.import_items (batch_id, event_key, source, title, announced_on, url, content_text, content_hash, extracted, status)
          VALUES (${batchId}, ${a.event_key}, ${a.source ?? "外部导入"}, ${a.title}, ${announced}, ${a.url ?? null},
                  ${content}, ${hash}, ${a.extracted ? JSON.stringify(a.extracted) : null}::jsonb, 'received')
          ON CONFLICT (event_key) DO UPDATE SET
            content_text = EXCLUDED.content_text, content_hash = EXCLUDED.content_hash,
            status = 'received', attempts = 0, lease_until = NULL, updated_at = now()
            WHERE tender.import_items.content_hash IS DISTINCT FROM EXCLUDED.content_hash
          RETURNING id`;
        if (!r.length) return r;
        await enqueue(QUEUES.tenderImport, { batchId }, {}, tx);
        return r;
      });
      if (ins.length) received += 1;
      else duplicated += 1;
    }
    return reply.code(202).header("Cache-Control", "no-store").send({ batchId, received, duplicated });
  });
}
