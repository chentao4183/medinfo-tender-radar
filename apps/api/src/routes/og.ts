// Brand share cards for the tender-radar pages. Content-specific article, report,
// topic and story cards are retired with the old publication surface.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { CARDS } from "@medinfo/site";
import { ogEtag, renderOg, type OgCard } from "@medinfo/backend/media/og";

const PAGES: Record<string, OgCard> = CARDS;

async function send(req: FastifyRequest, reply: FastifyReply, card: OgCard) {
  const tag = `"og-${ogEtag(card)}"`;
  reply.header("ETag", tag).header("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
  if (String(req.headers["if-none-match"] ?? "").split(",").some((t) => t.trim().replace(/^W\//, "") === tag)) return reply.code(304).send();
  return reply.type("image/png").send((await renderOg(card)).png);
}

function notFound(reply: FastifyReply) {
  return reply.code(404).header("Cache-Control", "public, max-age=300").type("text/plain; charset=utf-8").send("Not found");
}

export function registerOg(app: FastifyInstance) {
  app.get("/og/site.png", (req, reply) => {
    const card = PAGES.site;
    return card ? send(req, reply, card) : notFound(reply);
  });

  app.get("/og/pages/:file", async (req, reply) => {
    const file = (req.params as { file: string }).file;
    if (!file.endsWith(".png")) return notFound(reply);
    const card = PAGES[file.slice(0, -4)];
    return card ? send(req, reply, card) : notFound(reply);
  });
}
