import { IntentLink } from "../../components/ui/IntentLink";
import { IconChevronRight } from "../../components/icons";

export function DayHeader({ day, today, count }: { day: string; today: string; count: number | null }) {
  const [year, month, date] = day ? day.split("-") : [];
  const label = day === today ? "今天" : year && month && date ? `${year}年${Number(month)}月${Number(date)}日` : "日期未知";
  return (
    <div className="flex h-9 items-center justify-between border-b border-line-strong text-[14px] font-bold text-ink">
      <span>{label}</span>
      {count != null && <span className="num text-[12px] font-normal text-ink-4">{count} 条</span>}
    </div>
  );
}

export function Pagination({ page, pageCount, href }: { page: number; pageCount: number; href: (p: number) => string }) {
  if (pageCount <= 1) return null;
  const pages = [...new Set([1, pageCount, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pageCount))].sort((a, b) => a - b);
  const btn = "inline-flex h-9 min-w-9 items-center justify-center rounded-full px-2.5 text-[13px] transition-colors";
  return (
    <nav aria-label="分页" className="mt-6 flex flex-wrap items-center justify-center gap-3 lg:gap-1">
      {page > 1 && <IntentLink to={href(page - 1)} className={`${btn} h-11 border border-line-strong bg-surface px-5 text-[14px] text-ink-2 lg:h-9 lg:px-3 lg:text-[13px]`}>上一页</IntentLink>}
      <span className="num px-1 text-[13px] text-ink-4 lg:hidden">{page} / {pageCount}</span>
      {pages.map((p, i) => (
        <span key={p} className="hidden items-center gap-1 lg:flex">
          {i > 0 && p - pages[i - 1]! > 1 && <span className="px-0.5 text-ink-4">…</span>}
          <IntentLink to={href(p)} aria-current={p === page ? "page" : undefined} className={`num ${btn} ${p === page ? "bg-ink font-semibold text-bg" : "text-ink-3 hover:bg-bg-sunk hover:text-ink"}`}>{p}</IntentLink>
        </span>
      ))}
      {page < pageCount && <IntentLink to={href(page + 1)} className={`${btn} h-11 gap-0.5 border border-line-strong bg-surface px-5 text-[14px] text-ink-2 lg:h-9 lg:px-3 lg:text-[13px]`}>下一页 <IconChevronRight size={14} /></IntentLink>}
    </nav>
  );
}
