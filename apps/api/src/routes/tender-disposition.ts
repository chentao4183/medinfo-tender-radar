// T5 disposition + review APIs: the user's actions on projects, and the human-review loop
// for pipeline items the engine could not verify. Writes are admin-only (session + CSRF);
// reads stay public.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { audit } from "@medinfo/backend/audit";
import { actorOf } from "@medinfo/backend/admin/auth";
import { sql } from "@medinfo/backend/db";
import { addAction, getDisposition, reviewQueue, setDisposition, type WorkState } from "@medinfo/backend/tender/disposition";
import { adminHandler } from "./admin-auth.ts";
import { sendProblem } from "../http/respond.ts";

const STATES = new Set(["inbox", "following", "closed"]);
const RESULTS = new Set(["won", "lost", "no_fit", "no_response", "unknown"]);

/** The reviewed facts of one project, for audit before/after entries. */
async function projectSnapshot(id: string) {
  const [row] = await sql`SELECT buyer, verify_status, verify_note, award_amount_wan, to_char(next_review_on, 'YYYY-MM-DD') AS next_review_on
    FROM tender.projects WHERE id = ${id}`;
  return row;
}

export function registerTenderDisposition(app: FastifyInstance) {
  app.get("/api/tender/projects/:id/disposition", async (req: FastifyRequest, reply: FastifyReply) => {
    const { id } = req.params as { id: string };
    return reply.header("Cache-Control", "no-store").send({
      disposition: await getDisposition(id),
    });
  });

  app.put("/api/tender/projects/:id/disposition", adminHandler(async (req: FastifyRequest, reply: FastifyReply, admin) => {
    const { id } = req.params as { id: string };
    const b = (req.body ?? {}) as { userState?: string; nextAction?: string; nextOn?: string; note?: string; result?: string };
    if (b.userState !== undefined && !STATES.has(b.userState)) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "userState must be inbox|following|closed" });
    }
    if (b.result !== undefined && b.result !== null && !RESULTS.has(b.result)) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "invalid result" });
    }
    if (b.nextOn !== undefined && b.nextOn !== null && !/^\d{4}-\d{2}-\d{2}$/.test(b.nextOn)) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "nextOn must be YYYY-MM-DD" });
    }
    const exists = await sql`SELECT 1 FROM tender.projects WHERE id = ${id}`;
    if (!exists.length) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "no such project" });
    return reply.header("Cache-Control", "no-store").send({
      disposition: await setDisposition(id, {
        userState: b.userState as WorkState | undefined,
        nextAction: b.nextAction, nextOn: b.nextOn ?? undefined, note: b.note, result: b.result ?? undefined,
      }, { actor: actorOf(admin) }),
    });
  }));

  app.post("/api/tender/projects/:id/actions", adminHandler(async (req: FastifyRequest, reply: FastifyReply, admin) => {
    const { id } = req.params as { id: string };
    const b = (req.body ?? {}) as { action?: string; actionOn?: string; note?: string };
    const action = (b.action ?? "").trim().slice(0, 200);
    if (!action) return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "action required" });
    if (b.actionOn !== undefined && b.actionOn !== null && !/^\d{4}-\d{2}-\d{2}$/.test(b.actionOn)) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "actionOn must be YYYY-MM-DD" });
    }
    const exists = await sql`SELECT 1 FROM tender.projects WHERE id = ${id}`;
    if (!exists.length) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "no such project" });
    await addAction(id, { action, actionOn: b.actionOn ?? null, note: b.note ?? null, createdBy: actorOf(admin) });
    return reply.header("Cache-Control", "no-store").send({ disposition: await getDisposition(id) });
  }));
  app.get("/api/tender/review", async (_req, reply: FastifyReply) => {
    return reply.header("Cache-Control", "no-store").send(await reviewQueue());
  });

  // Human review of a 待核验 project: correct the key facts, then confirm (or park without changes).
  app.post("/api/tender/review/project/:id", adminHandler(async (req: FastifyRequest, reply: FastifyReply, admin) => {
    const { id } = req.params as { id: string };
    const b = (req.body ?? {}) as {
      buyer?: string; supplier?: string; amount_wan?: number; confirm?: boolean; park?: boolean; note?: string;
    };
    const rows = await sql<{ has_result: boolean; buyer: string | null; verify_status: string; verify_note: string | null; award_amount_wan: number | null; next_review_on: string | null }[]>`
      SELECT result_date IS NOT NULL AS has_result, buyer, verify_status, verify_note, award_amount_wan,
             to_char(next_review_on, 'YYYY-MM-DD') AS next_review_on
      FROM tender.projects WHERE id = ${id}`;
    if (!rows.length) return sendProblem(req, reply, { status: 404, code: "not_found", detail: "no such project" });
    const before = rows[0]!;

    if (b.park) {
      await sql`UPDATE tender.projects SET verify_note = ${b.note ?? "人工搁置，稍后处理"}, next_review_on = current_date + 7 WHERE id = ${id}`;
      const after = await projectSnapshot(id);
      await audit(actorOf(admin), "tender.review.park", `tender_project:${id}`, b.note ?? null, before, after);
      return reply.header("Cache-Control", "no-store").send({ ok: true, parked: true });
    }

    // 兜底（前端已拦）：结果已出的项目确认必须录入供应商（金额未披露可空），不许空手标已核验；
    // 非结果项目（早期信号）与搁置不受影响。
    const supplier = typeof b.supplier === "string" ? b.supplier.trim() : "";
    if (b.amount_wan != null && !(typeof b.amount_wan === "number" && Number.isFinite(b.amount_wan) && b.amount_wan >= 0)) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "amount_wan must be a non-negative number" });
    }
    if (b.confirm && !supplier && rows[0]!.has_result) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "result announced: supplier required to confirm" });
    }

    if (b.buyer !== undefined && b.buyer !== null) {
      await sql`UPDATE tender.projects SET buyer = ${b.buyer.trim().slice(0, 60)} WHERE id = ${id}`;
    }
    if (b.note !== undefined && b.note !== null) {
      await sql`UPDATE tender.projects SET verify_note = ${b.note.slice(0, 200)} WHERE id = ${id}`;
    }
    if (supplier) {
      const named = supplier.slice(0, 120);
      const amount = typeof b.amount_wan === "number" ? b.amount_wan : null;
      await sql`
        INSERT INTO tender.lot_awards (project_id, event_id, supplier_raw, supplier_role, amount_wan, amount_basis, counts_as_award, verify_status)
        SELECT ${id},
               (SELECT id FROM tender.events WHERE project_id = ${id} AND event_type = '中标（成交）公告' AND current ORDER BY announced_on DESC LIMIT 1),
               ${named}, 'vendor', ${amount}, 'formal_result', true, 'verified'
        WHERE NOT EXISTS (SELECT 1 FROM tender.lot_awards WHERE project_id = ${id} AND counts_as_award)`;
      await sql`UPDATE tender.projects SET verify_status = '已核验', verify_note = NULL, next_review_on = NULL,
                award_amount_wan = coalesce(award_amount_wan, ${amount}) WHERE id = ${id}`;
    } else if (b.confirm) {
      await sql`UPDATE tender.projects SET verify_status = '已核验', verify_note = NULL, next_review_on = NULL WHERE id = ${id}`;
    }
    const after = await projectSnapshot(id);
    await audit(actorOf(admin), "tender.review.project", `tender_project:${id}`, b.note ?? null, before,
      { ...after, supplier: supplier || null, amount_wan: b.amount_wan ?? null, confirmed: !!b.confirm });
    return reply.header("Cache-Control", "no-store").send({ ok: true, projectId: id });
  }));

  // import_items review rows: rerun through the pipeline, or reject to dead.
  app.post("/api/tender/review/item/:itemId/:verdict", adminHandler(async (req: FastifyRequest, reply: FastifyReply, admin) => {
    const { itemId, verdict } = req.params as { itemId: string; verdict: string };
    if (!/^\d+$/.test(itemId) || !["rerun", "reject"].includes(verdict)) {
      return sendProblem(req, reply, { status: 400, code: "invalid_request", detail: "verdict must be rerun|reject" });
    }
    const before = (await sql`SELECT status, error_code FROM tender.import_items WHERE id = ${Number(itemId)}`)[0] ?? null;
    if (verdict === "rerun") {
      await sql`UPDATE tender.import_items SET status = 'received', attempts = 0, error_code = NULL, lease_until = NULL, updated_at = now() WHERE id = ${Number(itemId)}`;
    } else {
      await sql`UPDATE tender.import_items SET status = 'dead', error_code = 'human_reject', updated_at = now() WHERE id = ${Number(itemId)}`;
    }
    await audit(actorOf(admin), `tender.import_item.${verdict}`, `import_item:${itemId}`, null, before,
      { status: verdict === "rerun" ? "received" : "dead", error_code: verdict === "rerun" ? null : "human_reject" });
    return reply.header("Cache-Control", "no-store").send({ ok: true });
  }));
}
