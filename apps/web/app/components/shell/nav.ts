// Site navigation in one place: the tender radar's pages and the site's optional modules.
import type { ReactNode } from "react";
import { webModules } from "../../site-modules";
import { IconBolt, IconChart, IconClock, IconGrid, IconHeart, IconHistory, IconMessage, IconPlug, IconRadar, IconSearch, IconUser } from "../icons";

export interface NavItem {
  to: string;
  label: string;
  icon: (p: { size?: number }) => ReactNode;
  end?: boolean;
  changelog?: boolean;
}

const SECTIONS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "内容",
    items: [
      { to: "/radar/chat", label: "招采助手", icon: IconMessage },
      { to: "/radar", label: "招采雷达", icon: IconRadar },
      { to: "/radar/leads", label: "商机清单", icon: IconBolt },
      { to: "/radar/doubtful", label: "存疑商机", icon: IconSearch },
      { to: "/radar/awaiting", label: "推进跟踪", icon: IconClock },
      { to: "/radar/archive", label: "中标档案", icon: IconHistory },
      { to: "/radar/competitors", label: "竞品视图", icon: IconChart },
    ],
  },
  {
    title: "更多",
    items: [
      { to: "/agent", label: "Agent 接入", icon: IconPlug },
      { to: "/agent/bots", label: "机器人管理", icon: IconGrid },
      { to: "/about", label: "关于", icon: IconHeart },
      { to: "/changelog", label: "更新日志", icon: IconHistory, changelog: true },
    ],
  },
];

export function sidebar(): Array<{ title: string; items: NavItem[] }> {
  const [content, ...rest] = SECTIONS;
  const more = rest.pop()!;
  const sections = [content!, ...rest].map((s) => ({ ...s, items: [...s.items] }));
  for (const m of webModules()) {
    if (!m.sidebar) continue;
    const section = sections.find((s) => s.title === m.sidebar!.section);
    if (section) section.items.push(...m.sidebar.items);
    else sections.push({ title: m.sidebar.section, items: [...m.sidebar.items] });
  }
  return [...sections, more];
}

/** A sidebar entry is lit on its page; the radar overview excludes its dedicated work areas. */
export function sidebarIsActive(item: NavItem, pathname: string): boolean {
  if (item.end) return pathname === item.to;
  if (item.to === "/radar") return /^\/radar(\/|$)/.test(pathname) && !["archive", "competitors", "leads", "doubtful", "awaiting", "chat"].some((part) => pathname.startsWith(`/radar/${part}`));
  if (item.to === "/radar/archive") return pathname.startsWith("/radar/archive");
  if (item.to === "/radar/competitors") return pathname.startsWith("/radar/competitors");
  if (item.to === "/radar/leads") return pathname.startsWith("/radar/leads");
  if (item.to === "/radar/doubtful") return pathname.startsWith("/radar/doubtful");
  if (item.to === "/radar/awaiting") return pathname.startsWith("/radar/awaiting");
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

/** The phone tab bar: radar, opportunities, competitors and the personal/tools area. */
export type TabKey = "radar" | "leads" | "competitors" | "me" | (string & {});

export interface Tab {
  key: TabKey;
  to: string;
  label: string;
  icon: (p: { size?: number }) => ReactNode;
  changelog?: boolean;
}

const ENGINE_TABS: Tab[] = [
  { key: "radar", to: "/", label: "雷达", icon: IconRadar },
  { key: "leads", to: "/radar/leads", label: "商机", icon: IconBolt },
  { key: "competitors", to: "/radar/competitors", label: "竞品", icon: IconChart },
  { key: "me", to: "/more", label: "我的", icon: IconUser, changelog: true },
];

export function tabs(): Tab[] {
  return [...ENGINE_TABS.slice(0, -1), ...webModules().flatMap((m) => m.tabs ?? []), ENGINE_TABS.at(-1)!];
}
