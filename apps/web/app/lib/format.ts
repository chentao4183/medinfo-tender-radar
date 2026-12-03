import { beijingDate, beijingTime, beijingWeekday } from "@medinfo/contracts/time";

/** "9月28日" of a calendar date (YYYY-MM-DD). */
export function monthDay(date: string): string {
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日`;
}

/** "周六" of a calendar date (YYYY-MM-DD). */
export function weekdayShort(date: string): string {
  return beijingWeekday(date).replace("星期", "周");
}

export function relativeTime(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return "刚刚";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} 分钟前`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} 小时前`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} 天前`;
  return beijingDate(iso);
}

export function fullDateTime(iso: string): string {
  return `${beijingDate(iso)} ${beijingTime(iso)}`;
}

/** "9月24日 10:51" (Beijing), for lists that span days. */
export function monthDayTime(iso: string): string {
  return `${monthDay(beijingDate(iso))} ${beijingTime(iso)}`;
}

export function sourceInitial(name: string): string {
  const s = name.replace(/^[^\p{L}\p{N}]+/u, "");
  return (s[0] ?? "A").toUpperCase();
}

/** 统一金额展示：null/undefined → "—"；否则 "X.X 万"（全站唯一口径）。 */
export function wan(w: number | null | undefined): string {
  return w == null ? "—" : `${w.toFixed(1)} 万`;
}

/**
 * 列表行标题清洗（仅展示层，不改 API、不写库）。公告原文 latestTitle 带三类噪声：
 * 1) 内嵌高精度金额串：如「11.900000万元(人民币)」，金额已有独立列，标题里是纯噪声。
 *    仅当数字为整数或小数点后 ≥4 位（结构化直出特征）才删；普通「15万」「15.00万」保留。
 *    紧邻其前的「预算金额」「详细情况」等引导词一并去掉，避免删完留下悬空尾词。
 * 2) 开头的源站编号 token：如「ygc26-zb073」，保守正则，宁漏勿误删。
 * 3) 单位名紧邻重复：仅当标题以「buyer+buyer」开头时折叠为单个 buyer，不做其他改名。
 * 「C包」「【招标】」等多包/标签前缀不在本函数处理范围（另有数据侧方案）。
 */
const TITLE_AMOUNT_NOISE_RE = /(?:预算金额|预算|详细情况)?(\d+(?:\.\d+)?)万元[（(]人民币[)）]/g;
const TITLE_SITE_CODE_RE = /^[a-z]{2,6}\d{2,4}-[a-z]{2,4}\d{2,4}\s*/;

export function displayTitle(title: string, buyer?: string | null): string {
  if (!title) return title;
  // 金额噪声：整数或小数点后 ≥4 位才删（结构化直出特征）；「15.00万元(人民币)」等普通写法原样保留
  let s = title.replace(TITLE_AMOUNT_NOISE_RE, (m, num: string) => {
    const dot = num.indexOf(".");
    return dot < 0 || num.length - dot - 1 >= 4 ? "" : m;
  }).replace(TITLE_SITE_CODE_RE, "");
  if (buyer && s.startsWith(buyer + buyer)) s = s.slice(buyer.length);
  s = s.replace(/\s+/g, " ").trim();
  return s || title;
}
