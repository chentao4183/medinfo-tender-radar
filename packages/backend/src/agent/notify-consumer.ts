// T6 notification consumer: drains notification_outbox to the bound Feishu chat.
// Lanes (roadmap T6 最小化 + T10 商机推送 + PLAT-20261107-01 截止提醒):
//   leads      — new in-flight opportunities (lead_new), pushed at once regardless of follow state;
//   immediate  — events of followed projects (user_state = following), sent on the next tick;
//   deadline   — 商机截止提醒（deadline_remind），每日扫描入队一次，发送窗口 08:30–21:00，
//                剩 ≤1 天的紧迫档不受窗口抑制；>10 条合并为一条汇总；
//   digest     — everything else, batched once per morning (08:30 北京时间) so ordinary
//                imports never spam the chat. Quiet hours only hold the digest lane; followed
//                projects are always pushed at once.
// The digest message also states collection health — never pretending silence means "no news".
import { listEnabledBots, updateBotState, type BotRow } from "./bots.ts";
import { resolvePushChat, sendFeishuToChat } from "./channel-feishu.ts";
import { sql } from "../db.ts";
import {
  collectDeadlineReminders, deadlineBatchMessage, deadlineDedupeKey, deadlineDigestSections,
  deadlineMessage, type DeadlineProjectRow, type ReminderItem,
} from "../tender/deadlines.ts";

const DIGEST_HOUR = 8;   // 08:30 北京时间
const DIGEST_MINUTE = 30;
const DEADLINE_WINDOW_END = 21 * 60; // 发送窗口 08:30–21:00
const DEADLINE_BATCH_MAX = 10;

const beijingNow = (): { date: string; minutes: number } => {
  const t = new Date(Date.now() + 8 * 3600_000);
  return {
    date: t.toISOString().slice(0, 10),
    minutes: t.getUTCHours() * 60 + t.getUTCMinutes(),
  };
};

interface OutboxRow {
  id: number; project_id: string | null; event_type: string | null; version: number;
  payload: Record<string, unknown> | string; user_state: string | null;
}

async function pendingRows(followingOnly: boolean): Promise<OutboxRow[]> {
  const filter = followingOnly ? " AND d.user_state = 'following'" : " AND coalesce(d.user_state, 'inbox') <> 'following'";
  // The filter is an internal constant clause; this postgres.js build binds template
  // interpolations as values, so the fragment must go through sql.unsafe.
  return sql.unsafe<OutboxRow[]>(`
    SELECT o.id, o.project_id, o.event_type, o.version, o.payload, d.user_state
    FROM tender.notification_outbox o
    LEFT JOIN tender.dispositions d ON d.project_id = o.project_id
    WHERE o.status = 'pending'${filter} AND o.event_type NOT IN ('daily_digest', 'deadline_remind', 'deadline_scan')
    ORDER BY o.id LIMIT 30`);
}

async function pendingLeads(): Promise<OutboxRow[]> {
  return sql.unsafe<OutboxRow[]>(`
    SELECT o.id, o.project_id, o.event_type, o.version, o.payload, NULL::text AS user_state
    FROM tender.notification_outbox o
    WHERE o.status = 'pending' AND o.event_type = 'lead_new'
    ORDER BY o.id LIMIT 30`);
}

// 截止提醒（PLAT-20261107-01）：每日一次扫描入队（deadline-scan:<日期> 数据库级日锁，与 digest
// 同模式；扫描、去重行与入队由 dedupe_key UNIQUE 原子化，崩溃重跑不丢不重）；每 tick 清发送队列。
async function scanDeadlines(bot: BotRow, chatId: string, siteUrl: string): Promise<void> {
  const { date, minutes } = beijingNow();
  const claim = await sql`
    INSERT INTO tender.notification_outbox (dedupe_key, event_type, payload)
    VALUES (${"deadline-scan:" + date}, 'deadline_scan', '{}'::jsonb)
    ON CONFLICT (dedupe_key) DO NOTHING
    RETURNING id`;
  if (claim.length) {
    const rows = await sql<DeadlineProjectRow[]>`
      SELECT p.id, p.name, p.buyer, p.deadline FROM tender.projects p
      WHERE p.stage IN ('调研/论证邀请','意向/需求已公告','采购已公告')
        AND p.round_status IN ('进行中','待核验')
        AND p.deadline->>'status' = 'effective'`;
    const items = collectDeadlineReminders(
      rows.map((r) => ({ ...r, deadline: typeof r.deadline === "string" ? JSON.parse(r.deadline) : r.deadline })),
      date);
    for (const it of items) {
      const key = deadlineDedupeKey(it.kind, it.tier, it.projectId, it.value);
      await sql`
        INSERT INTO tender.notification_outbox (dedupe_key, project_id, event_type, payload)
        VALUES (${key}, ${it.projectId}, 'deadline_remind', ${sql.json({
          kind: it.kind, tier: it.tier, value: it.value, name: it.name, buyer: it.buyer,
          datePart: it.datePart, timePart: it.timePart, precision: it.precision, daysLeft: it.daysLeft,
        })})
        ON CONFLICT (dedupe_key) DO NOTHING`;
    }
    // 日锁标记行只承担「今日已扫描」语义，入队完成即闭环，避免以 pending 滞留被误当事件。
    await sql`UPDATE tender.notification_outbox SET status = 'sent', sent_at = now()
      WHERE dedupe_key = ${"deadline-scan:" + date} AND status = 'pending'`;
  }

  // 发送窗口：剩 ≤1 天（tier 1，当天）不受窗口抑制；窗口外低档保持 pending，下次窗口发送。
  const inWindow = minutes >= DIGEST_HOUR * 60 + DIGEST_MINUTE && minutes <= DEADLINE_WINDOW_END;
  const pending = await sql<{ id: number; payload: Record<string, unknown> | string }[]>`
    SELECT id, payload FROM tender.notification_outbox
    WHERE status = 'pending' AND event_type = 'deadline_remind'
    ORDER BY id LIMIT 30`;
  if (!pending.length) return;
  const items: { id: number; it: ReminderItem }[] = [];
  for (const row of pending) {
    const p = (typeof row.payload === "string" ? JSON.parse(row.payload) : row.payload) as Record<string, unknown>;
    const it: ReminderItem = {
      projectId: String(p.projectId ?? ""),
      name: String(p.name ?? ""),
      buyer: (p.buyer as string | null) ?? null,
      kind: p.kind === "reg" ? "reg" : "bid",
      tier: (p.tier === 7 || p.tier === 3 ? p.tier : 1) as 7 | 3 | 1,
      daysLeft: Number(p.daysLeft ?? 0),
      datePart: String(p.datePart ?? ""),
      timePart: (p.timePart as string | null) ?? null,
      precision: p.precision === "minute" ? "minute" : "date",
      value: String(p.value ?? ""),
    };
    if (it.tier !== 1 && !inWindow) continue;
    items.push({ id: row.id, it });
  }
  if (!items.length) return;
  if (items.length > DEADLINE_BATCH_MAX) {
    try {
      await sendFeishuToChat(bot, chatId, deadlineBatchMessage(items.map((x) => x.it), siteUrl));
      for (const { id } of items) {
        await sql`UPDATE tender.notification_outbox SET status = 'sent', sent_at = now() WHERE id = ${id}`;
      }
    } catch (e) {
      console.log(JSON.stringify({ level: "warn", msg: "deadline batch send failed", error: String(e).slice(0, 120) }));
    }
    return;
  }
  for (const { id, it } of items) {
    try {
      await sendFeishuToChat(bot, chatId, deadlineMessage(it, siteUrl));
      await sql`UPDATE tender.notification_outbox SET status = 'sent', sent_at = now() WHERE id = ${id}`;
    } catch (e) {
      await sql`UPDATE tender.notification_outbox SET attempts = attempts + 1, status = CASE WHEN attempts + 1 >= 5 THEN 'failed' ELSE 'pending' END WHERE id = ${id}`;
      console.log(JSON.stringify({ level: "warn", msg: "deadline notify send failed", error: String(e).slice(0, 120) }));
    }
  }
}

function rowText(r: OutboxRow, siteUrl: string): string {
  const p = (typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload) as { title?: string; url?: string; isNewProject?: boolean };
  const kind = r.event_type ?? "更新";
  return `· ${p.title ?? r.project_id}（${r.project_id}）\n  ${kind}${p.url ? `\n  ${p.url}` : ""}`;
}

export async function consumeNotifications(siteUrl: string): Promise<void> {
  const bots = (await listEnabledBots()).filter((b) => b.channel === "feishu_ws");
  if (!bots.length) return;
  const bot = bots[0];
  const chatId = await resolvePushChat(bot);
  if (!chatId) return;

  // T10: new in-flight opportunities are pushed at once, independent of follow state / quiet hours.
  const leads = await pendingLeads();
  for (const r of leads) {
    try {
      await sendFeishuToChat(bot, chatId, `🔔 新商机\n${rowText(r, siteUrl)}`);
      await sql`UPDATE tender.notification_outbox SET status = 'sent', sent_at = now() WHERE id = ${r.id}`;
    } catch (e) {
      await sql`UPDATE tender.notification_outbox SET attempts = attempts + 1, status = CASE WHEN attempts + 1 >= 5 THEN 'failed' ELSE 'pending' END WHERE id = ${r.id}`;
      console.log(JSON.stringify({ level: "warn", msg: "lead notify send failed", error: String(e).slice(0, 120) }));
    }
  }

  const following = await pendingRows(true);
  for (const r of following) {
    try {
      await sendFeishuToChat(bot, chatId, `📌 关注项目更新\n${rowText(r, siteUrl)}`);
      await sql`UPDATE tender.notification_outbox SET status = 'sent', sent_at = now() WHERE id = ${r.id}`;
    } catch (e) {
      await sql`UPDATE tender.notification_outbox SET attempts = attempts + 1, status = CASE WHEN attempts + 1 >= 5 THEN 'failed' ELSE 'pending' END WHERE id = ${r.id}`;
      console.log(JSON.stringify({ level: "warn", msg: "notify send failed", error: String(e).slice(0, 120) }));
    }
  }

  // 商机截止提醒：每日扫描入队 + 窗口内发送（PLAT-20261107-01 阶段 C）。
  await scanDeadlines(bot, chatId, siteUrl);

  const { date, minutes } = beijingNow();
  if (minutes < DIGEST_HOUR * 60 + DIGEST_MINUTE) return;
  const marker = await sql`SELECT 1 FROM tender.notification_outbox WHERE dedupe_key = ${"digest:" + date} LIMIT 1`;
  if (marker.length) return;
  await sql`
    INSERT INTO tender.notification_outbox (dedupe_key, event_type, payload)
    VALUES (${"digest:" + date}, 'daily_digest', '{}'::jsonb)
    ON CONFLICT (dedupe_key) DO NOTHING`;
  const digestRow = (await sql`
    SELECT id FROM tender.notification_outbox WHERE dedupe_key = ${"digest:" + date} AND status = 'pending' LIMIT 1`)[0];
  if (!digestRow) return;

  const rest = await pendingRows(false);
  const review = await sql`SELECT count(*) AS n FROM tender.import_items WHERE status IN ('review', 'retry')`;
  const watermark = await sql`
    SELECT max(last_date) AS last FROM (
      SELECT max(announced_on) AS last_date FROM tender.events
      WHERE announced_on <= current_date) t`;
  const lastData = watermark[0]?.last
    ? new Date(watermark[0].last as string).toISOString().slice(0, 10)
    : null;
  const stale = !lastData || (Date.now() - new Date(lastData).getTime()) > 14 * 86400_000;
  const dlRows = await sql<DeadlineProjectRow[]>`
    SELECT p.id, p.name, p.buyer, p.deadline FROM tender.projects p
    WHERE p.stage IN ('调研/论证邀请','意向/需求已公告','采购已公告')
      AND p.round_status IN ('进行中','待核验') AND p.deadline IS NOT NULL`;
  const dlSections = deadlineDigestSections(
    dlRows.map((r) => ({ ...r, deadline: typeof r.deadline === "string" ? JSON.parse(r.deadline) : r.deadline })),
    date);

  const lines = rest.map((r) => rowText(r, siteUrl));
  const body = [
    `☀️ 招采雷达日报(${date})`,
    rest.length ? `\n过去一天的新事件 ${rest.length} 条:\n${lines.join("\n")}` : "\n过去一天没有新公告。",
    dlSections.week.length ? `\n未来 7 天截止 ${dlSections.week.length} 项:\n${dlSections.week.join("\n")}` : "",
    dlSections.stale.length ? `\n⚠ 截止已过超 14 天仍在途（需人工核验清理）:\n${dlSections.stale.slice(0, 5).join("\n")}` : "",
    `\n待人工核验:${Number(review[0].n)} 条`,
    `最新公告日期:${lastData ?? "无"}${stale ? "(⚠ 超过两周没有新数据,检查采集通道)" : ""}`,
  ].filter(Boolean).join("\n");
  try {
    await sendFeishuToChat(bot, chatId, body);
    await sql`UPDATE tender.notification_outbox SET status = 'sent', sent_at = now() WHERE id = ${digestRow.id}`;
    await sql`UPDATE tender.notification_outbox SET status = 'sent', sent_at = now() WHERE status = 'pending' AND project_id IS NOT NULL`;
  } catch (e) {
    await sql`UPDATE tender.notification_outbox SET status = 'failed' WHERE id = ${digestRow.id}`;
    console.log(JSON.stringify({ level: "warn", msg: "digest send failed", error: String(e).slice(0, 120) }));
  }
}

let started = false;
export function startNotifyConsumer(siteUrl: string): void {
  if (started) return;
  started = true;
  const tick = async () => {
    try { await consumeNotifications(siteUrl); }
    catch (e) { console.log(JSON.stringify({ level: 'warn', msg: 'notify consumer failed', error: String(e).slice(0, 120) })); }
  };
  void tick();
  setInterval(tick, 60_000);
}
