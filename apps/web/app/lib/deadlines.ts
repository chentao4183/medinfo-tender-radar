// 商机截止时间展示口径（方案 docs/商机截止时间方案_20261107.md）：
// date 精度 =「截至当日」（北京时间日末参与计算，展示不编造时刻）；minute 精度 = 精确时刻(+08:00)。
// status=terminated 表示已终止作废；reg/bid 各自独立。日期差按北京时间自然日计算。
export interface DeadlineNode {
  on?: string;
  at?: string;
  precision?: "date" | "minute";
  source_event_key?: string | null;
}
export interface DeadlineInfo {
  status?: string;
  reg?: DeadlineNode;
  bid?: DeadlineNode;
}

export function beijingToday(): string {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
}

export interface NextAction {
  kind: "reg" | "bid";
  datePart: string; // YYYY-MM-DD
  timePart: string | null; // HH:MM（minute 精度）
  precision: "date" | "minute";
  daysLeft: number;
  expired: boolean;
}

// 下一行动截止：reg/bid 中最近的未来值；全部过期时取最晚的一个（用于「已截止」展示）。
export function nextDeadlineAction(d: DeadlineInfo | null | undefined): NextAction | null {
  if (!d || d.status === "terminated") return null;
  const today = beijingToday();
  const nowHM = new Date(Date.now() + 8 * 3600_000).toISOString().slice(11, 16);
  const cands: NextAction[] = [];
  for (const kind of ["reg", "bid"] as const) {
    const n = d[kind];
    if (!n) continue;
    const datePart = n.on ?? n.at?.slice(0, 10);
    if (!datePart) continue;
    const daysLeft = Math.round((Date.parse(datePart) - Date.parse(today)) / 86400_000);
    let expired = daysLeft < 0;
    if (!expired && daysLeft === 0 && n.at) expired = nowHM > n.at.slice(11, 16);
    cands.push({
      kind, datePart,
      timePart: n.at ? n.at.slice(11, 16) : null,
      precision: n.precision ?? "date",
      daysLeft, expired,
    });
  }
  if (!cands.length) return null;
  const future = cands.filter((c) => !c.expired).sort((a, b) => a.daysLeft - b.daysLeft);
  return future[0] ?? cands.sort((a, b) => b.daysLeft - a.daysLeft)[0];
}

const KIND_LABEL = { reg: "报名/获取", bid: "递交" } as const;

// 徽标文案与色调：颜色之外保留文字标签（方案 §7）。red=≤3 天，amber=≤7 天，gray=已截止。
export function deadlineBadge(a: NextAction): { text: string; tone: "red" | "amber" | "gray" | "ink" } {
  const label = KIND_LABEL[a.kind];
  if (a.expired) return { text: `${label}已截止`, tone: "gray" };
  if (a.daysLeft === 0 && a.precision === "minute") return { text: `${label}今日${a.timePart ?? ""}前`, tone: "red" };
  if (a.daysLeft === 0) return { text: `${label}今日截止`, tone: "red" };
  const text = `${label}剩${a.daysLeft}天`;
  if (a.daysLeft <= 3) return { text, tone: "red" };
  if (a.daysLeft <= 7) return { text, tone: "amber" };
  return { text, tone: "ink" };
}

const BADGE_CLASS: Record<string, string> = {
  red: "bg-red-100 text-red-700 dark:bg-red-900 dark:text-red-200",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200",
  gray: "bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500",
  ink: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
};

export function deadlineBadgeClass(tone: string): string {
  return BADGE_CLASS[tone] ?? BADGE_CLASS.ink;
}

// 单个截止节点的展示文本（详情页两行用）；作废状态追加标记。
export function deadlineDisplayText(node: DeadlineNode | undefined, status?: string): string {
  if (!node) return "—";
  const base = node.at
    ? `${node.at.slice(0, 10)} ${node.at.slice(11, 16)}`
    : `截至 ${node.on ?? ""}`;
  return status === "terminated" ? `${base}（已作废）` : base;
}
