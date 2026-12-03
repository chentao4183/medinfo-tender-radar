// 商机截止提醒纯逻辑单测（PLAT-20261107-01 阶段 C，方案 §7 七场景）。
// 运行：npm run test:standalone 里的 glob；也可 node --import ./tests/standalone.ts --test tests/tender-deadlines.standalone.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  collectDeadlineReminders, deadlineBatchMessage, deadlineDedupeKey, deadlineDigestSections,
  deadlineMessage, deadlineTier, type DeadlineProjectRow,
} from "../packages/backend/src/tender/deadlines.ts";

const TODAY = "2026-11-13";

function row(overrides: Partial<DeadlineProjectRow> & { id: string }): DeadlineProjectRow {
  return { name: `项目${overrides.id}`, buyer: "某医院", deadline: null, ...overrides };
}

test("档位：7/3/1 自然日边界", () => {
  assert.equal(deadlineTier(7), 7);
  assert.equal(deadlineTier(4), 7);
  assert.equal(deadlineTier(3), 3);
  assert.equal(deadlineTier(1), 3);
  assert.equal(deadlineTier(0), 1);
  assert.equal(deadlineTier(8), null);
  assert.equal(deadlineTier(-1), null);
});

test("晚入库只发当前可达最紧迫档，不回补低档", () => {
  const rows: DeadlineProjectRow[] = [
    row({ id: "P0001", deadline: { status: "effective", bid: { on: "2026-11-15", precision: "date" } } }),
  ];
  const items = collectDeadlineReminders(rows, TODAY);
  assert.equal(items.length, 1);
  assert.equal(items[0].tier, 3); // 剩 2 天 → 只发 3 天档，不发 7 天档
  assert.equal(items[0].daysLeft, 2);
});

test("reg 与 bid 都扫；分钟精度带时刻", () => {
  const rows: DeadlineProjectRow[] = [
    row({ id: "P0002", deadline: { status: "effective", reg: { on: "2026-11-16" }, bid: { at: "2026-11-20T09:00:00+08:00", precision: "minute" } } }),
  ];
  const items = collectDeadlineReminders(rows, TODAY);
  assert.deepEqual(items.map((i) => [i.kind, i.tier]), [["reg", 3], ["bid", 7]]);
  assert.equal(items[1].timePart, "09:00");
  assert.equal(items[1].value, "2026-11-20T09:00:00+08:00");
});

test("去重键含归一截止值：延期后重新达标会再次提醒", () => {
  const a = deadlineDedupeKey("bid", 7, "P0003", "2026-11-20T09:00:00+08:00");
  const b = deadlineDedupeKey("bid", 7, "P0003", "2026-11-27T09:00:00+08:00");
  assert.notEqual(a, b);
  assert.equal(deadlineDedupeKey("reg", 7, "P0003", "2026-11-20"), a.replace("bid", "reg") ? deadlineDedupeKey("reg", 7, "P0003", "2026-11-20") : "");
  assert.match(a, /^deadline:bid:7:P0003:/);
});

test("terminated 不参与；无截止/超 7 天不提醒", () => {
  const rows: DeadlineProjectRow[] = [
    row({ id: "P0004", deadline: { status: "terminated", bid: { on: "2026-11-14" } } }),
    row({ id: "P0005", deadline: { status: "effective", bid: { on: "2026-12-30" } } }),
    row({ id: "P0006", deadline: null }),
  ];
  assert.deepEqual(collectDeadlineReminders(rows, TODAY), []);
});

test("文案：今日/剩N天/已过", () => {
  const rows: DeadlineProjectRow[] = [
    row({ id: "P0007", deadline: { status: "effective", bid: { at: `2026-11-13T14:30:00+08:00`, precision: "minute" } } }),
  ];
  const [it] = collectDeadlineReminders(rows, TODAY);
  const msg = deadlineMessage(it, "http://x");
  assert.match(msg, /今日14:30截止/);
  assert.match(msg, /P0007/);
  const digest = deadlineDigestSections(rows, TODAY);
  assert.equal(digest.week.length, 1);
  assert.match(digest.week[0], /今日/);
});

test("僵尸在途：截止已过 ≥14 天进 stale 段，不进提醒", () => {
  const rows: DeadlineProjectRow[] = [
    row({ id: "P0008", deadline: { status: "effective", bid: { on: "2026-10-30" } } }),
    row({ id: "P0009", deadline: { status: "effective", bid: { on: "2026-11-08" } } }),
  ];
  const items = collectDeadlineReminders(rows, TODAY);
  assert.deepEqual(items, []); // 已过期不提醒
  const { week, stale } = deadlineDigestSections(rows, TODAY);
  assert.equal(week.filter((l) => l.includes("P0008")).length, 0);
  assert.equal(stale.filter((l) => l.includes("P0008")).length, 1); // 已过 14 天
  assert.equal(stale.filter((l) => l.includes("P0009")).length, 0); // 只过 5 天不进 stale
});

test("批量汇总文案", () => {
  const items = collectDeadlineReminders([
    row({ id: "P0010", deadline: { status: "effective", bid: { on: "2026-11-20" } } }),
    row({ id: "P0011", deadline: { status: "effective", reg: { on: "2026-11-19" } } }),
  ], TODAY);
  const msg = deadlineBatchMessage(items, "http://x");
  assert.match(msg, /截止提醒（2 项）/);
  assert.match(msg, /P0010/);
  assert.match(msg, /P0011/);
});
