// Bot channel registry: chat channels bound to the platform agent (roadmap: 平台 Bot Channel 页).
import { randomUUID } from "node:crypto";
import { sql } from "../db.ts";

export interface BotRow {
  id: string; name: string; channel: string; enabled: boolean;
  config: Record<string, unknown>; state: Record<string, unknown>;
  created_at: Date;
}

// jsonb comes back as a string with this postgres.js build — parse defensively.
type MaybeJson<T> = T | string;
const parseJsonField = <T>(v: MaybeJson<T> | undefined): T =>
  v === undefined || v === null ? ({} as T) : typeof v === "string" ? (JSON.parse(v) as T) : v;

function normalizeBot(r: BotRow): BotRow {
  return { ...r, config: parseJsonField<Record<string, unknown>>(r.config), state: parseJsonField<Record<string, unknown>>(r.state) };
}

export const listBots = async () => (await sql<BotRow[]>`SELECT * FROM tender.bots ORDER BY created_at DESC`).map(normalizeBot);
export const listEnabledBots = async () => (await sql<BotRow[]>`SELECT * FROM tender.bots WHERE enabled ORDER BY created_at`).map(normalizeBot);

export async function getBot(id: string): Promise<BotRow | undefined> {
  const r = (await sql<BotRow[]>`SELECT * FROM tender.bots WHERE id = ${id}`)[0];
  return r ? normalizeBot(r) : undefined;
}

export async function createBot(name: string, channel: string, config?: Record<string, unknown>): Promise<BotRow> {
  const id = randomUUID();
  await sql`INSERT INTO tender.bots (id, name, channel, config) VALUES (${id}, ${name}, ${channel}, ${JSON.stringify(config ?? {})}::jsonb)`;
  return normalizeBot((await getBot(id))!);
}

export async function updateBot(id: string, patch: { name?: string; enabled?: boolean; config?: Record<string, unknown> }): Promise<void> {
  if (patch.name !== undefined) await sql`UPDATE tender.bots SET name = ${patch.name} WHERE id = ${id}`;
  if (patch.enabled !== undefined) await sql`UPDATE tender.bots SET enabled = ${patch.enabled} WHERE id = ${id}`;
  if (patch.config !== undefined) await sql`UPDATE tender.bots SET config = ${JSON.stringify(patch.config)}::jsonb WHERE id = ${id}`;
}

export async function updateBotState(id: string, state: Record<string, unknown>): Promise<void> {
  const pre = await sql`SELECT jsonb_typeof(state) AS t, state FROM tender.bots WHERE id = ${id}`;
  console.log(JSON.stringify({ level: "info", msg: "state write", incomingType: Array.isArray(state) ? "js-array" : typeof state, preType: pre[0]?.t, preText: String(JSON.stringify(pre[0]?.state ?? "")).slice(0, 80) }));
  // Merge in JS, not via jsonb ||: postgres.js double-serializes JSON.stringify'd string params
  // into a jsonb scalar, so `object || scalar` concatenates into an array and the stored state
  // silently degrades (pushChatId unreachable). Read the old object, spread-merge, write whole.
  const cur = pre[0] && pre[0].t === "object" && !Array.isArray(pre[0].state) ? (pre[0].state as Record<string, unknown>) : {};
  const merged = { ...cur, ...state };
  await sql`UPDATE tender.bots SET state = ${sql.json(merged as never)} WHERE id = ${id}`;
}

export async function deleteBot(id: string): Promise<void> {
  await sql`DELETE FROM tender.bots WHERE id = ${id}`;
}
