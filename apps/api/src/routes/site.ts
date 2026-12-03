// Site shell endpoints that are not part of the tender data API.
// Project data belongs under /api/tender/*; this file only serves the public shell,
// feedback and deployment-owned contact settings.
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { SiteContact } from "@medinfo/contracts/site";
import { loadChangelog, siteMeta } from "@medinfo/backend/site/meta";
import { loadContact, loadMakerAvatar } from "@medinfo/backend/site/contact";
import { sendJsonWithEtag, sendProblem } from "../http/respond.ts";
import { registerFeedback } from "./feedback.ts";

type Handler = (req: FastifyRequest, reply: FastifyReply) => Promise<unknown>;

function siteHandler(fn: Handler): Handler {
  return async (req, reply) => {
    try {
      return await fn(req, reply);
    } catch (error) {
      req.log.error({ err: error, path: req.url.split("?")[0] }, "site api error");
      return sendProblem(req, reply, { status: 503, code: "temporarily_unavailable", detail: "temporarily unavailable", retryAfter: 10 });
    }
  };
}

export function registerSite(app: FastifyInstance) {
  app.get("/api/site/meta", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, siteMeta(), { etagPrefix: "meta", cacheControl: "public, max-age=60, s-maxage=60" });
  }));

  app.get("/api/site/contact", siteHandler(async (req, reply) => {
    const [contact, makerAvatar] = await Promise.all([loadContact(), loadMakerAvatar()]);
    const body: SiteContact = { ...contact, makerAvatar };
    return sendJsonWithEtag(req, reply, body, { etagPrefix: "contact", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  app.get("/api/site/changelog", siteHandler(async (req, reply) => {
    return sendJsonWithEtag(req, reply, loadChangelog(), { etagPrefix: "changelog", cacheControl: "public, max-age=300, s-maxage=300" });
  }));

  registerFeedback(app);
}
