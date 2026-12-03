// Worker process: queues and schedules for collection, processing, events, reports and ops, and the site's
// modules (site/modules/server.ts).
import { assertProductionSecrets } from "@medinfo/backend/config";
import { closeDb } from "@medinfo/backend/db";
import { getBoss, stopBoss, workModuleQueues } from "@medinfo/backend/jobs/queue";
import { installModules } from "@medinfo/backend/modules";
import { SERVER_MODULES } from "@medinfo/site/modules/server";
import { registerContentJobs } from "@medinfo/backend/jobs/content";
import { registerSourceJobs } from "@medinfo/backend/jobs/sources";
import { registerEventJobs } from "@medinfo/backend/jobs/events";
import { registerNotifyJobs } from "@medinfo/backend/jobs/notify";
import { registerPublicationJobs } from "@medinfo/backend/jobs/publication";
import { registerTenderJobs } from "@medinfo/backend/tender/jobs";
import { startAgentBots } from "@medinfo/backend/agent/channel-wechat";
import { startFeishuBots } from "@medinfo/backend/agent/channel-feishu";
import { startNotifyConsumer } from "@medinfo/backend/agent/notify-consumer";
import { registerSchedules } from "./schedules.ts";
import { ensureContentTargets } from "@medinfo/backend/notify/deliver";
import { startHeartbeat } from "@medinfo/backend/operations/heartbeat";

installModules(SERVER_MODULES);
assertProductionSecrets([["auth", "IMG_PROXY_SIGN_SECRET"]]);

await ensureContentTargets();
const boss = await getBoss();
await registerContentJobs(boss);
if (process.env.COLLECT_ENABLED === "true") await registerSourceJobs(boss);
await registerEventJobs(boss);
await registerNotifyJobs(boss);
await registerPublicationJobs(boss);
await registerTenderJobs(boss);
await workModuleQueues(boss);
void startAgentBots();
void startFeishuBots();
void startNotifyConsumer(process.env.SITE_URL || "http://localhost:3000");
await registerSchedules(boss);
const heartbeat = startHeartbeat("worker");
console.log(JSON.stringify({ level: "info", msg: "worker started", pid: process.pid }));

let stopping = false;
const shutdown = async () => {
  if (stopping) return;
  stopping = true;
  const started = performance.now();
  console.log(JSON.stringify({ level: "info", msg: "worker stopping" }));
  clearInterval(heartbeat);
  await stopBoss();
  const closing = performance.now();
  await closeDb();
  console.log(JSON.stringify({ level: "info", msg: "worker stopped", elapsedMs: Math.round(performance.now() - started),
    databaseCloseMs: Math.round(performance.now() - closing) }));
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
