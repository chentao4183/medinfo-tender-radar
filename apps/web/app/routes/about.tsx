import { Link, useLoaderData } from "react-router";
import type { Route } from "./+types/about";
import type { SiteContact } from "@medinfo/contracts/site";
import { ABOUT, POLICY, SITE } from "@medinfo/site";
import { apiGet, cachedPage } from "../lib/api.server";
import { pageReuse } from "../lib/page-reuse";
import { organizationLd, pageMeta } from "../lib/seo";
import { Kicker } from "../components/ui/Kicker";
import { buttonClass } from "../components/ui/Controls";
import { IconArrowRight } from "../components/icons";
import { PhoneBar } from "../components/shell/PhoneBar";
import type { Screen } from "../components/shell/screens";

export const handle: Screen = { tab: "me", name: "关于" };
export { pageHeaders as headers } from "../lib/api.server";
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

export async function loader({ request }: Route.LoaderArgs) {
  const contact = await apiGet<SiteContact>("/api/site/contact", { signal: request.signal }).catch(() => null);
  return cachedPage(300, { contact });
}

export function meta() {
  return pageMeta({ title: "关于", description: ABOUT.description, path: "/about", image: "/og/pages/about.png", jsonLd: organizationLd() });
}

function ContactCard({ src, kind, title, note }: { src: string; kind: string; title: string; note: string }) {
  return (
    <figure className="card flex items-center gap-5 p-5">
      <img src={src} alt={`${kind}二维码`} width={112} height={112} loading="lazy" className="size-[104px] shrink-0 rounded-tile border border-line bg-white object-contain p-1.5 sm:size-[112px]" />
      <figcaption className="min-w-0">
        <div className="text-[12px] text-ink-4">{kind}</div>
        <div className="mt-1 text-[16px] font-semibold leading-snug text-ink">{title}</div>
        <p className="mt-2 text-[13px] leading-[1.7] text-ink-3">{note}</p>
      </figcaption>
    </figure>
  );
}

function Maker({ maker, contact }: { maker: NonNullable<typeof ABOUT.maker>; contact: SiteContact | null }) {
  const codes = [
    contact?.wechatQr && maker.wechat ? <ContactCard key="wechat" src={contact.wechatQr} kind={maker.wechat.kind} title={maker.wechat.title} note={maker.wechat.note} /> : null,
    contact?.feishuQr && maker.feishu ? <ContactCard key="feishu" src={contact.feishuQr} kind={maker.feishu.kind} title={maker.feishu.title} note={maker.feishu.note} /> : null,
  ].filter(Boolean);
  return (
    <section className="mt-16 grid gap-8 border-t border-line pt-10 lg:grid-cols-2">
      <div>
        <Kicker>做这个站的人</Kicker>
        <h2 className="mt-4 text-[28px] font-black leading-tight text-ink">嗨，我是 <span className="text-accent">{maker.name}</span></h2>
        <div className="mt-4 space-y-3 text-[15px] leading-[1.9] text-ink-2">{maker.greeting.map((line) => <p key={line}>{line}</p>)}</div>
      </div>
      {codes.length > 0 && <div className="grid content-start gap-3"><h3 className="text-[15px] font-semibold text-ink">如果觉得有用，欢迎加入</h3>{codes}</div>}
    </section>
  );
}

export default function AboutPage() {
  const { contact } = useLoaderData<typeof loader>();
  const steps = [
    ["01", "采集", ABOUT.steps.collect],
    ["02", "归集", ABOUT.steps.store],
    ["03", "核验", ABOUT.steps.select],
    ["04", "跟进", ABOUT.steps.publish],
  ] as const;
  return (
    <div className="mx-auto max-w-[var(--page-max-reading)] pb-14 lg:pt-3">
      <PhoneBar back={{ to: "/more", label: "我的" }} title={`关于 ${SITE.name}`} />
      <header className="pt-4 lg:pt-0">
        <Kicker>{ABOUT.kicker}</Kicker>
        <h1 data-page-title="" className="mt-5 text-[34px] font-black leading-[1.18] tracking-[-0.03em] text-ink sm:text-[46px] xl:text-[56px]">
          {ABOUT.headline[0]}<br /><span className="text-accent">{ABOUT.headline[1]}</span>
        </h1>
        <p className="mt-5 max-w-[42em] text-[15.5px] leading-[1.85] text-ink-3 xl:text-[17px]">{ABOUT.lead}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/radar" className={buttonClass("primary", "lg")}>打开招采雷达 <IconArrowRight size={15} /></Link>
          <Link to="/radar/chat" className={buttonClass("secondary", "lg")}>问招采助手</Link>
        </div>
      </header>

      <section aria-labelledby="how" className="mt-14">
        <h2 id="how" className="text-[20px] font-bold text-ink">从公告到项目跟进</h2>
        <ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(([no, title, text]) => (
            <li key={no} className="rounded-card border border-line bg-surface p-5">
              <div className="num text-[12px] font-bold tracking-[0.12em] text-accent">{no}</div>
              <h3 className="mt-3 text-[17px] font-bold text-ink">{title}</h3>
              <p className="mt-3 text-[14px] leading-[1.8] text-ink-3">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      {ABOUT.maker && <Maker maker={ABOUT.maker} contact={contact} />}

      <p className="mt-14 well rounded-card px-5 py-4 text-[13px] leading-[1.85] text-ink-3">
        {ABOUT.copyright[0]}<Link to="/feedback" className="text-accent hover:underline">反馈页</Link>{ABOUT.copyright[1]}
      </p>
      <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-[12.5px] text-ink-4">
        <span>{SITE.footerNote}</span>
        <nav className="flex gap-5" aria-label="规则与隐私">
          <Link to="/terms" className="transition-colors hover:text-accent">{POLICY.terms.name}</Link>
          <Link to="/privacy" className="transition-colors hover:text-accent">隐私说明</Link>
        </nav>
      </footer>
    </div>
  );
}
