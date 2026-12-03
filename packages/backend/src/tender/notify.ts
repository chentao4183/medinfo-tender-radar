// Tender opportunity notifications to IM group bots. The reader is a sales/market person on
// their phone: one digest message, plain words, project links to /radar.
// Channels: Feishu / WeCom (企业微信) / DingTalk custom bot webhooks — detected from the URL.
// Personal-WeChat bots are deliberately not supported (no official API, account-ban risk).
// Everything is off unless TENDER_NOTIFY_WEBHOOKS is set (comma-separated URLs).

export interface OpportunityNotice {
  id: string;
  name: string;
  buyer: string | null;
  region: string | null;
  stage: string;
  current_round: string | null;
  announce_date: string | null;
  budget_wan: number | null;
  award_amount_wan: number | null;
  supplier: string | null;
  latest_event_date: string | null;
}

export const tenderNotifyWebhooks = (): string[] =>
  (process.env.TENDER_NOTIFY_WEBHOOKS || "")
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v.startsWith("http"));

const wan = (v: number | null | undefined) => (v == null ? null : `${Number(v).toFixed(2)}万`);

/** One line per project, shared by every channel (markdown-light: bold + newlines only). */
export function formatOpportunity(i: OpportunityNotice, siteUrl: string): string {
  const parts = [
    `**${i.name}**`,
    [
      i.buyer,
      i.region,
      i.current_round ?? "R1",
      i.announce_date ?? i.latest_event_date,
      i.budget_wan != null ? `预算${wan(i.budget_wan)}` : null,
      i.supplier ? `供应商 ${i.supplier}` : null,
    ].filter(Boolean).join(" · "),
  ];
  return siteUrl ? `${parts.join("\n")}\n${siteUrl}/radar/${i.id}` : parts.join("\n");
}

export function formatDigest(title: string, items: OpportunityNotice[], siteUrl: string): string {
  if (!items.length) return `${title}\n近几日没有新增项目。`;
  return `${title}（${items.length} 个）\n\n${items.map((i) => formatOpportunity(i, siteUrl)).join("\n\n")}`;
}

async function post(url: string, payload: unknown): Promise<"sent" | "failed"> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return "failed";
    const body = (await res.json().catch(() => null)) as { code?: number; StatusCode?: number; errcode?: number } | null;
    const code = body?.code ?? body?.StatusCode ?? body?.errcode;
    return code === undefined || code === 0 ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

/** Send a text/markdown digest to every configured group bot. Fails per channel, never throws. */
export async function sendTenderDigest(title: string, text: string): Promise<{ sent: string[]; failed: string[] }> {
  const sent: string[] = [];
  const failed: string[] = [];
  for (const url of tenderNotifyWebhooks()) {
    let payload: unknown;
    if (url.includes("qyapi.weixin.qq.com")) payload = { msgtype: "markdown", markdown: { content: text } };
    else if (url.includes("oapi.dingtalk.com")) payload = { msgtype: "markdown", markdown: { title, text } };
    else payload = { msg_type: "text", content: { text } }; // feishu custom bot, and the safe default
    const host = new URL(url).host;
    (await post(url, payload)) === "sent" ? sent.push(host) : failed.push(host);
  }
  return { sent, failed };
}
