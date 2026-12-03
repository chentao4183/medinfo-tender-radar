// Lightweight dashboard panels for the workbench: a daily-events trend of plain bars and
// horizontal distribution bars. Hand-drawn SVG/HTML keeps the bundle free of a chart library;
// both inherit the site's colour tokens (currentColor / bg-accent) so dark mode just works.

// One column per day over a normalised height; days without events stay as a faint stub so the
// gaps read as "no announcements", not missing data. Hover titles carry the exact day + count.
export function TrendBars({ series, className = "h-24" }: { series: Array<{ day: string; events: number; projects?: number }>; className?: string }) {
  const W = 300;
  const H = 100;
  const max = Math.max(...series.map((s) => s.events), 1);
  const bw = W / Math.max(series.length, 1);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={`block w-full text-accent ${className}`} role="img" aria-label={`近 ${series.length} 天公告事件趋势`}>
      {series.map((s, i) => {
        const h = s.events === 0 ? 1.5 : Math.max((s.events / max) * (H - 2), 3);
        return (
          <rect key={s.day} x={i * bw + bw * 0.18} y={H - h} width={bw * 0.64} height={h} rx={1.2}
            fill="currentColor" opacity={s.events === 0 ? 0.18 : 0.9}>
            <title>{`${s.day} · ${s.events} 条公告 · ${s.projects ?? 0} 个项目`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

// Label + scaled bar + count rows for stage/region facets; the width is relative to the row
// leader so the ranking shape survives even when all counts are close.
export function HBars({ items }: { items: Array<{ label: string; n: number }> }) {
  const max = Math.max(...items.map((it) => it.n), 1);
  return (
    <ul className="space-y-1.5">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-2 text-[12px] leading-4">
          <span className="w-28 shrink-0 truncate text-ink-3" title={it.label}>{it.label}</span>
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-bg-sunk">
            <span className="block h-full rounded-full bg-accent/70" style={{ width: `${Math.max((it.n / max) * 100, 4)}%` }} />
          </span>
          <span className="num w-7 shrink-0 text-right text-ink-3">{it.n}</span>
        </li>
      ))}
    </ul>
  );
}
