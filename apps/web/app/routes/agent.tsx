import { useEffect, useState } from "react";
import { IntentLink } from "../components/ui/IntentLink";
import { useLoaderData, useNavigate, useSearchParams } from "react-router";
import type { Route } from "./+types/agent";
import { PUBLIC_INTERFACE_VERSION } from "@medinfo/contracts/http-policy";
import { MCP_TOOL_NAMES as T } from "@medinfo/contracts/mcp";
import { SITE } from "@medinfo/site";
import { apiGet, cachedPage } from "../lib/api.server";
import { pageReuse } from "../lib/page-reuse";
import { listPath, pageMeta, siteUrl } from "../lib/seo";
import { IconArrowUpRight, IconChevronRight, IconCode, IconPlug } from "../components/icons";
import { Kicker } from "../components/ui/Kicker";
import { AsideCard, ReadingLayout } from "../components/ui/Page";
import { AGENT_PARTS, TAG } from "../features/agent/module-parts";
import { ApiPanel, McpPanel, mcpToolCount } from "../features/agent/panels";
import type { AgentTrack } from "../modules";
import { PhoneBar } from "../components/shell/PhoneBar";
import type { Screen } from "../components/shell/screens";

export const handle: Screen = { tab: "me", name: "Agent 接入" };
export { pageHeaders as headers } from "../lib/api.server";

const V = PUBLIC_INTERFACE_VERSION;
const TRACKS: AgentTrack[] = [
  ...AGENT_PARTS.flatMap((p) => p.tracks ?? []),
  { key: "mcp", name: "MCP", short: "MCP", pitch: `填一个地址，多出 ${mcpToolCount()} 个招采工具`, fit: "支持远程 MCP 的 Agent 客户端", icon: IconPlug, Panel: McpPanel },
  { key: "api", name: "HTTP API", short: "API", pitch: "匿名 GET，直接查询项目", fit: "脚本、机器人和业务看板", icon: IconCode, Panel: ApiPanel, anchors: ["agent-api-recovery"] },
];
const FIRST = TRACKS[0]!.key;
const tabKey = (key: string | null) => key && TRACKS.some((t) => t.key === key) ? key : FIRST;
const hrefOf = (key: string) => (key === FIRST ? "/agent" : `/agent?tab=${key}`);
const WAYS = ["零", "一", "两", "三", "四", "五", "六"][TRACKS.length] ?? String(TRACKS.length);
const BLOCKS = AGENT_PARTS.flatMap((p) => p.blocks ?? []);
const ANCHORS = new Map([
  ...TRACKS.flatMap((t) => (t.anchors ?? []).map((id) => [id, t.key] as const)),
  ...BLOCKS.map((b) => [b.anchor, b.track] as const),
]);
const anchorHref = (id: string) => `${hrefOf(ANCHORS.get(id)!)}#${id}`;
const useTag = TAG?.useValue ?? (() => null);

const RESOURCES: Array<[label: string, href: string, note: string]> = [
  ["llms.txt", "/llms.txt", "给大模型读的站点说明"],
  ["MCP 服务", "/api/mcp", `招采工具：${T.tender_inbox}、${T.tender_project}`],
  ["项目清单 API", "/api/tender/inbox", "筛选和分页读取招采项目"],
  ["项目详情 API", "/api/tender/projects/{id}", "读取一个项目的公告时间线"],
  ...AGENT_PARTS.flatMap((p) => p.resources ?? []),
];

export async function loader({ request }: Route.LoaderArgs) {
  const healthy = await apiGet("/api/health", { signal: AbortSignal.any([request.signal, AbortSignal.timeout(3000)]) }).then(() => true, () => false);
  return cachedPage(300, { healthy, base: siteUrl(), now: Date.now() });
}

export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>((url) => {
  const params = new URLSearchParams(url.search);
  params.delete("tab");
  return url.pathname + (params.size ? `?${params}` : "");
});

export function meta({ location }: Route.MetaArgs) {
  const tab = tabKey(new URLSearchParams(location.search).get("tab"));
  const path = listPath("/agent", { tab: tab !== FIRST ? tab : null });
  return pageMeta({
    title: "Agent 接入",
    description: `把 ${SITE.name} 接进你的 Agent：MCP 和 HTTP API，匿名只读，无需 API Key。`,
    path,
    image: "/og/pages/agent.png",
  });
}

export default function AgentPage() {
  const { healthy, base, now } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const tab = tabKey(params.get("tab"));
  const tag = useTag();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    const hash = location.hash.slice(1);
    const key = ANCHORS.get(hash);
    if (key) {
      if (key !== tab) navigate(`${hrefOf(key)}#${hash}`, { replace: true, preventScrollReset: true });
      setTarget(hash);
    }
  }, []);
  useEffect(() => {
    if (!target || tab !== ANCHORS.get(target)) return;
    document.getElementById(target)?.scrollIntoView({ block: "start" });
    setTarget(null);
  }, [target, tab]);

  const select = (key: string) => { if (key !== tab) navigate(hrefOf(key), { replace: true, preventScrollReset: true }); };
  const open = (id: string) => { navigate(anchorHref(id), { replace: true, preventScrollReset: true }); setTarget(id); };
  const track = TRACKS.find((t) => t.key === tab);
  const chip = "inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-[12px] text-ink-3";
  const aside = (
    <>
      <AsideCard title="接入方式" className="hidden lg:block">
        <nav aria-label="接入方式" className="-mx-2 -mb-1 space-y-0.5">
          {TRACKS.map((t) => <a key={t.key} href={hrefOf(t.key)} onClick={(e) => { e.preventDefault(); select(t.key); window.scrollTo({ top: 0, behavior: "smooth" }); }} aria-current={t.key === tab ? "true" : undefined} className={`flex items-center gap-2.5 rounded-control px-2 py-2 text-[13.5px] transition-colors ${t.key === tab ? "bg-accent-soft font-medium text-accent" : "text-ink-2 hover:bg-bg-sunk hover:text-ink"}`}><t.icon size={16} /><span className="min-w-0 flex-1">{t.name}</span>{t.key === tab && <span className="size-1.5 rounded-full bg-accent" aria-hidden="true" />}</a>)}
        </nav>
      </AsideCard>
      <AsideCard title="接入资源">
        <nav aria-label="接入资源" className="-mx-2 -mb-1">
          {RESOURCES.map(([label, href, note]) => <a key={href} href={href} target={href.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" className="group flex items-start gap-2 rounded-control px-2 py-2 transition-colors hover:bg-bg-sunk"><span className="min-w-0 flex-1"><span className="block text-[13.5px] text-ink-2 group-hover:text-ink">{label}</span><span className="mt-0.5 block text-[12px] text-ink-4">{note}</span></span><IconArrowUpRight size={13} className="mt-1 shrink-0 text-ink-4" /></a>)}
        </nav>
      </AsideCard>
      <AsideCard title="没接上？">
        <p className="text-[13px] leading-[1.75] text-ink-3">把平台、版本和报错写在反馈页，别发 token 或本地文件。</p>
        <IntentLink viewTransition to="/feedback" className="mt-3 inline-flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">去反馈 <IconChevronRight size={14} /></IntentLink>
      </AsideCard>
    </>
  );

  return (
    <>
      <PhoneBar back={{ to: "/more", label: "我的" }} title="Agent 接入" />
      <ReadingLayout aside={aside}>
        <header className="lg:pt-5">
          <Kicker>AGENT 接入</Kicker>
          <h1 data-page-title="" className="mt-4 text-[28px] font-semibold leading-[1.3] text-ink sm:text-[32px]">把 {SITE.name} 接进你的 Agent</h1>
          <p className="mt-3 max-w-[40em] text-[15px] leading-[1.8] text-ink-3">MCP 和 HTTP API 读取的是同一份招采项目数据：项目阶段、预算、供应商、结果和公告时间线。匿名只读，不用注册，也不用 API Key。</p>
          <div className="mt-4 flex flex-wrap items-center gap-2"><span className={`${chip} ${healthy ? "text-ok" : "text-hot"}`}><span className={`size-1.5 rounded-full ${healthy ? "bg-ok" : "bg-hot"}`} aria-hidden="true" />{healthy ? "服务正常" : "服务异常"}</span><span className={chip}>版本 <span className="mono text-ink-2">{V}</span></span><span className={chip}>匿名只读 · 无需 Key</span></div>
        </header>
        {TAG?.Note && <TAG.Note />}
        <div role="tablist" aria-label="接入方式" className="mt-8 grid grid-cols-2 gap-2.5 sm:gap-3 2xl:grid-cols-4">
          {TRACKS.map((t) => <a key={t.key} href={hrefOf(t.key)} role="tab" id={`agent-tab-${t.key}`} aria-selected={t.key === tab} aria-controls="agent-panel" onClick={(e) => { e.preventDefault(); select(t.key); }} className={`group flex flex-col rounded-card border p-3.5 transition-[border-color,background-color,box-shadow] duration-200 sm:p-4 ${t.key === tab ? "border-accent/50 bg-accent-softer shadow-[inset_0_0_0_1px_var(--accent)]" : "border-line bg-surface shadow-[var(--shadow-card)] hover:border-line-strong hover:shadow-[var(--shadow-card-hover)]"}`}><span className="flex items-center justify-between gap-2"><span className={`grid size-9 place-items-center rounded-control ${t.key === tab ? "bg-accent text-accent-contrast" : "bg-bg-sunk text-ink-3 group-hover:text-ink"}`}><t.icon size={18} /></span></span><span className="mt-3 text-[15.5px] font-semibold text-ink">{t.name}</span><span className="mt-1 text-[13px] leading-snug text-ink-2">{t.pitch}</span><span className="mt-2 hidden text-[12px] leading-snug text-ink-4 sm:block">{t.fit}</span></a>)}
        </div>
        <section id="agent-panel" role="tabpanel" aria-labelledby={`agent-tab-${tab}`} className="mt-9">
          {track && <track.Panel key={track.key} base={base} tag={tag} now={now} />}
          {BLOCKS.filter((b) => b.track === tab).map((b) => <b.Block key={b.anchor} base={base} tag={tag} now={now} />)}
        </section>
        <p className="mt-6 text-[12px] leading-[1.7] text-ink-4">{mcpToolCount()} 个内置/模块工具 · 接口版本 {V} · <a className="hover:text-ink-2" href="/llms.txt">查看 llms.txt</a></p>
      </ReadingLayout>
    </>
  );
}
