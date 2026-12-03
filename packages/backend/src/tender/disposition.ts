// T5 disposition loop: work states (inbox/following/closed), an append-only action log, next
// action, and outcome. "Acted" is derived from the action log — never hand-set (north-star rule).
// Every manual change is audited (who, before, after) alongside the admin APIs.
import { audit } from "../audit.ts";
import { sql } from "../db.ts";

export type WorkState = "inbox" | "following" | "closed";

export interface DispositionView {
  projectId: string;
  userState: WorkState;
  nextAction: string | null;
  nextOn: string | null;
  note: string | null;
  result: string | null;
  acted: boolean;
  actions: Array<{ id: number; action: string; action_on: string | null; note: string | null; created_at: string }>;
  updatedAt: string;
}

export async function getDisposition(projectId: string): Promise<DispositionView | null> {
  const d = (await sql`
    SELECT d.project_id, d.user_state, d.next_action, to_char(d.next_on, 'YYYY-MM-DD') AS next_on,
           d.note, d.result, to_char(d.updated_at, 'YYYY-MM-DD HH24:MI') AS updated_at
    FROM tender.dispositions d WHERE d.project_id = ${projectId}`)[0];
  if (!d) return null;
  const actions = await sql`
    SELECT id, action, to_char(action_on, 'YYYY-MM-DD') AS action_on, note,
           to_char(created_at, 'YYYY-MM-DD HH24:MI') AS created_at
    FROM tender.action_log WHERE project_id = ${projectId} ORDER BY id DESC`;
  return {
    projectId, userState: d.user_state as WorkState, nextAction: d.next_action, nextOn: d.next_on,
    note: d.note, result: d.result, acted: actions.length > 0,
    actions: actions as unknown as DispositionView["actions"], updatedAt: d.updated_at,
  };
}

export async function setDisposition(
  projectId: string,
  patch: { userState?: WorkState; nextAction?: string | null; nextOn?: string | null; note?: string | null; result?: string | null },
  opts: { actor?: string } = {},
): Promise<DispositionView> {
  const before = await getDisposition(projectId);
  await sql`
    INSERT INTO tender.dispositions (project_id, user_state) VALUES (${projectId}, 'inbox')
    ON CONFLICT (project_id) DO NOTHING`;
  if (patch.userState !== undefined) {
    await sql`UPDATE tender.dispositions SET user_state = ${patch.userState}, updated_at = now() WHERE project_id = ${projectId}`;
  }
  if (patch.nextAction !== undefined) {
    await sql`UPDATE tender.dispositions SET next_action = ${patch.nextAction} WHERE project_id = ${projectId}`;
  }
  if (patch.nextOn !== undefined) {
    await sql`UPDATE tender.dispositions SET next_on = ${patch.nextOn}::date WHERE project_id = ${projectId}`;
  }
  if (patch.note !== undefined) {
    await sql`UPDATE tender.dispositions SET note = ${patch.note} WHERE project_id = ${projectId}`;
  }
  if (patch.result !== undefined) {
    await sql`UPDATE tender.dispositions SET result = ${patch.result}, closed_at = CASE WHEN ${patch.result} IS NULL THEN closed_at ELSE now() END WHERE project_id = ${projectId}`;
  }
  const after = (await getDisposition(projectId))!;
  await audit(opts.actor ?? "web", "tender.disposition.set", `tender_project:${projectId}`, patch.note ?? null, before, after);
  return after;
}

export async function addAction(
  projectId: string,
  input: { action: string; actionOn?: string | null; note?: string | null; createdBy?: string },
): Promise<void> {
  await sql`
    INSERT INTO tender.dispositions (project_id, user_state) VALUES (${projectId}, 'inbox')
    ON CONFLICT (project_id) DO NOTHING`;
  await sql`
    INSERT INTO tender.action_log (project_id, action, action_on, note, created_by)
    VALUES (${projectId}, ${input.action}, ${input.actionOn ?? null}::date, ${input.note ?? null}, ${input.createdBy ?? "web"})`;
  // First real action promotes the work state: inbox → following.
  await sql`
    UPDATE tender.dispositions SET user_state = 'following', updated_at = now()
    WHERE project_id = ${projectId} AND user_state = 'inbox'`;
  // The action log is append-only, so the entry itself is the "after".
  await audit(input.createdBy ?? "web", "tender.disposition.action", `tender_project:${projectId}`, input.note ?? null, null,
    { action: input.action, actionOn: input.actionOn ?? null, note: input.note ?? null });
}

// 审核队列「待核验」口径唯一出处（勿在别处复制）：机器未能核验（verify_status='待核验'），
// 或已公告结果日期但没有正式中标记录（不存在 counts_as_award 的 lot_awards）。
// tagged template 的插值会被当作参数值，SQL 片段须经 sql.unsafe 拼接（与 tender.ts 同一约定）。
const REVIEW_PENDING_WHERE = `WHERE p.verify_status = '待核验' OR (p.result_date IS NOT NULL AND NOT EXISTS
    (SELECT 1 FROM tender.lot_awards a WHERE a.project_id = p.id AND a.counts_as_award))`;

/** Review-queue pending count: same caliber as reviewQueue. Shared by all「待核验」entry points. */
export async function reviewPendingCount(): Promise<number> {
  const rows = await sql.unsafe(`SELECT count(*) AS n FROM tender.projects p ${REVIEW_PENDING_WHERE}`);
  return Number(rows[0]?.n ?? 0);
}

/** Review queue: projects the pipeline could not verify, with their evidence link. */
export async function reviewQueue() {
  const projects = await sql.unsafe(`
    SELECT p.id, p.name, p.buyer, p.region, p.stage, p.round_status, p.verify_status, p.verify_note,
           to_char(p.result_date, 'YYYY-MM-DD') AS result_date,
           e.url AS evidence_url, e.title AS evidence_title
    FROM tender.projects p
    LEFT JOIN LATERAL (SELECT x.url, x.title FROM tender.events x
                       WHERE x.project_id = p.id AND x.event_type = '中标（成交）公告' AND x.current
                       ORDER BY x.announced_on DESC LIMIT 1) e ON true
    ${REVIEW_PENDING_WHERE}
    ORDER BY p.next_review_on NULLS FIRST, p.id`);
  const items = await sql`
    SELECT id, event_key, title, status, error_code, to_char(updated_at, 'YYYY-MM-DD HH24:MI') AS at
    FROM tender.import_items WHERE status IN ('review', 'retry', 'dead') ORDER BY updated_at DESC LIMIT 50`;
  return { projects, items };
}
