// Sitemap for the tender radar's public pages and project detail pages. The process and HTTP caches
// share a five-minute deadline; a saved copy may bridge a restart only for the remainder of that lifetime.
import { mkdir, readFile, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { ABOUT, ACCESS, AGENT, POLICY, SITE } from "@medinfo/site";
import { config, REPO_ROOT } from "../config.ts";
import { sha256, stableJson } from "../lib/ids.ts";
import { loadChangelog } from "../site/meta.ts";
import { sql } from "../db.ts";
import { cached, SHARED_ONLY } from "../lib/cache.ts";
import { escapeXml } from "../lib/text.ts";
import { siteUrl } from "./links.ts";
import { serverModules, type SitemapEntry } from "../modules.ts";

const MAX_URLS = 45_000;
const TTL_MS = 5 * 60 * 1000;
const CACHE_FILE = path.join(config.dataDir, "sitemap-last.xml");

interface SitemapDocument { xml: string; expiresAt: number }
type Entry = SitemapEntry;

let lastGood: SitemapDocument | null = null;

const PUBLIC_PAGES: readonly Entry[] = [
  { loc: "/", changefreq: "hourly", priority: 1 },
  { loc: "/radar", changefreq: "hourly", priority: 0.9 },
  { loc: "/radar/leads", changefreq: "hourly", priority: 0.8 },
  { loc: "/radar/competitors", changefreq: "daily", priority: 0.7 },
  { loc: "/radar/archive", changefreq: "daily", priority: 0.6 },
  { loc: "/radar/review", changefreq: "daily", priority: 0.5 },
  { loc: "/radar/chat", changefreq: "weekly", priority: 0.5 },
];

/**
 * The public discovery inventory: fixed product pages, optional module pages and non-excluded tender
 * projects. Project revisions include the fields that can change the public interpretation of a row.
 */
export async function loadDiscoveryEntries(at = new Date(), limits?: { urls: number }): Promise<Entry[]> {
  const modules = serverModules().flatMap((m) => m.sitemap?.pages ?? []);
  const staticEntries: Entry[] = [
    ...PUBLIC_PAGES,
    ...modules,
    { loc: "/terms", revision: sha256(stableJson([POLICY.terms, await readFile(path.join(REPO_ROOT, "site/pages/terms.md"), "utf8")])), changefreq: "monthly", priority: 0.4 },
    { loc: "/privacy", revision: sha256(stableJson([POLICY.privacy, await readFile(path.join(REPO_ROOT, "site/pages/privacy.md"), "utf8")])), changefreq: "monthly", priority: 0.4 },
    { loc: "/about", revision: sha256(stableJson(ABOUT)), changefreq: "monthly", priority: 0.5 },
    { loc: "/changelog", revision: sha256(stableJson(loadChangelog())), changefreq: "weekly", priority: 0.5 },
    { loc: "/agent", revision: sha256(stableJson([SITE, ACCESS, AGENT])), changefreq: "weekly", priority: 0.7 },
  ];
  const limit = limits ? Math.max(0, limits.urls - staticEntries.length) : null;
  const projects = await sql<{ id: string; updated_at: Date; stage: string; round_status: string | null; verify_status: string }[]>`
    SELECT id, updated_at, stage, round_status, verify_status
    FROM tender.projects
    WHERE coalesce(include_flag, '纳入') <> '排除'
    ORDER BY updated_at DESC NULLS LAST, id
    ${limit === null ? sql`` : sql`LIMIT ${limit}`}`;
  const projectEntries = projects.map((p) => ({
    loc: `/radar/${p.id}`,
    lastmod: p.updated_at,
    revision: sha256(stableJson([p.updated_at.toISOString(), p.stage, p.round_status, p.verify_status])),
    changefreq: "daily",
    priority: 0.6,
  } satisfies Entry));
  return limits ? [...staticEntries, ...projectEntries].slice(0, limits.urls) : [...staticEntries, ...projectEntries];
}

async function build(at: Date): Promise<string> {
  const entries = await loadDiscoveryEntries(at, { urls: MAX_URLS });
  const body = entries.map((e) => {
    const parts = [`<loc>${escapeXml(siteUrl(e.loc))}</loc>`];
    if (e.lastmod) parts.push(`<lastmod>${e.lastmod.toISOString()}</lastmod>`);
    if (e.changefreq) parts.push(`<changefreq>${e.changefreq}</changefreq>`);
    if (e.priority !== undefined) parts.push(`<priority>${e.priority}</priority>`);
    return `<url>\n${parts.join("\n")}\n</url>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

const rebuilding = cached(refreshSitemap, SHARED_ONLY);

export function loadSitemap(): Promise<SitemapDocument> {
  if (lastGood && lastGood.expiresAt > Date.now()) return Promise.resolve(lastGood);
  return rebuilding.get();
}

async function refreshSitemap(): Promise<SitemapDocument> {
  try {
    const at = Date.now();
    const xml = await build(new Date(at));
    lastGood = { xml, expiresAt: at + TTL_MS };
    await mkdir(path.dirname(CACHE_FILE), { recursive: true });
    await writeFile(CACHE_FILE, xml).then(() => utimes(CACHE_FILE, new Date(at), new Date(at))).catch(() => {});
    return lastGood;
  } catch (error) {
    if (lastGood && lastGood.expiresAt > Date.now()) return lastGood;
    const saved = await Promise.all([readFile(CACHE_FILE, "utf8"), stat(CACHE_FILE)]).catch(() => null);
    if (saved && saved[1].mtimeMs + TTL_MS > Date.now()) return (lastGood = { xml: saved[0], expiresAt: saved[1].mtimeMs + TTL_MS });
    throw error;
  }
}
