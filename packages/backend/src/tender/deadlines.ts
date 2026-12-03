// 商机截止提醒纯逻辑（方案 docs/商机截止时间方案_20261107.md §7）。
// 档位 7/3/1 自然日（Asia/Shanghai），只发当前可达的最紧迫档（晚入库不回补已过期低档、不多档连发）；
// 去重键含归一截止值——延期后重新达标会再次提醒；date 精度按「截至当日」（业务日末）。
export interface DeadlineNode {
  on?: string;
  at?: string;
  precision?: "date" | "minute";
}
export interface DeadlineJson {
  status?: string;
  reg?: DeadlineNode;
  bid?: DeadlineNode;
}
export interface DeadlineProjectRow {
  id: string;
  name: string;
  buyer: string | null;
  deadline: DeadlineJson | null;
}
export interface ReminderItem {
  projectId: string;
  name: string;
  buyer: string | null;
  kind: "reg" | "bid";
  tier: 7 | 3 | 1;
  daysLeft: number;
  datePart: string;
  timePart: string | null;
  precision: "date" | "minute";
  value: string; // 归一截止值（on 或 at 原文），入去重键
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86400_000);
}

// 档位：剩 7–4 天发 7 天档、3–1 天发 3 天档、当天发 1 天档；其余不提醒。
export function deadlineTier(daysLeft: number): 7 | 3 | 1 | null {
  if (daysLeft >= 4 && daysLeft <= 7) return 7;
  if (daysLeft >= 1 && daysLeft <= 3) return 3;
  if (daysLeft === 0) return 1;
  return null;
}

export function deadlineDedupeKey(kind: string, tier: number, projectId: string, value: string): string {
  return `deadline:${kind}:${tier}:${projectId}:${value}`;
}

// 从在途项目行收集当前应提醒的（项目，动作，档位）组合；status=terminated 不参与。
export function collectDeadlineReminders(rows: DeadlineProjectRow[], today: string): ReminderItem[] {
  const out: ReminderItem[] = [];
  for (const r of rows) {
    const d = r.deadline;
    if (!d || d.status === "terminated") continue;
    for (const kind of ["reg", "bid"] as const) {
      const n = d[kind];
      if (!n) continue;
      const datePart = n.on ?? n.at?.slice(0, 10);
      if (!datePart) continue;
      const daysLeft = daysBetween(today, datePart);
      const tier = deadlineTier(daysLeft);
      if (!tier) continue;
      out.push({
        projectId: r.id, name: r.name, buyer: r.buyer, kind, tier, daysLeft,
        datePart,
        timePart: n.at ? n.at.slice(11, 16) : null,
        precision: n.precision ?? "date",
        value: n.on ?? n.at ?? datePart,
      });
    }
  }
  return out;
}

const KIND_LABEL = { reg: "报名/获取", bid: "递交" } as const;

function whenText(it: ReminderItem): string {
  const t = it.precision === "minute" && it.timePart ? it.timePart : "";
  return it.daysLeft === 0 ? `今日${t}截止` : `剩${it.daysLeft}天`;
}

export function deadlineMessage(it: ReminderItem, siteUrl: string): string {
  const when = it.precision === "minute"
    ? `${it.datePart} ${it.timePart ?? ""}`.trim()
    : `截至 ${it.datePart}`;
  return [
    `⏰ ${KIND_LABEL[it.kind]}截止${whenText(it)}`,
    `· ${it.name}（${it.projectId}）`,
    `  截止：${when}（北京时间${it.precision === "date" ? "，按当日全天有效" : ""}）`,
    `${siteUrl}/radar/${it.projectId}`,
  ].join("\n");
}

// 同日达标 >10 条时合并为一条汇总，避免轰炸。
export function deadlineBatchMessage(items: ReminderItem[], siteUrl: string): string {
  const lines = items.map((it) =>
    `· ${KIND_LABEL[it.kind]} ${it.datePart}${it.precision === "minute" && it.timePart ? ` ${it.timePart}` : ""} ${it.name}（${it.projectId}）`);
  return [`⏰ 截止提醒（${items.length} 项）`, ...lines, siteUrl].join("\n");
}

// 日报附段：未来 7 天截止 + 截止已过超 14 天仍在途的僵尸行（只报告，不推送）。
export function deadlineDigestSections(
  rows: DeadlineProjectRow[],
  today: string,
): { week: string[]; stale: string[] } {
  const week: string[] = [];
  const stale: string[] = [];
  for (const r of rows) {
    const d = r.deadline;
    if (!d || d.status === "terminated") continue;
    for (const kind of ["reg", "bid"] as const) {
      const n = d[kind];
      if (!n) continue;
      const datePart = n.on ?? n.at?.slice(0, 10);
      if (!datePart) continue;
      const daysLeft = daysBetween(today, datePart);
      const time = n.precision === "minute" && n.at ? ` ${n.at.slice(11, 16)}` : "";
      const line = `· ${KIND_LABEL[kind]} ${datePart}${time}（${daysLeft === 0 ? "今日" : daysLeft > 0 ? `剩${daysLeft}天` : `已过${-daysLeft}天`}）${r.name}（${r.id}）`;
      if (daysLeft >= 0 && daysLeft <= 7) week.push(line);
      if (daysLeft <= -14) stale.push(line);
    }
  }
  week.sort();
  stale.sort();
  return { week, stale };
}
