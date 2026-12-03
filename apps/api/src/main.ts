import { assertProductionSecrets, config } from "@medinfo/backend/config";
import { closeDb } from "@medinfo/backend/db";
import { installModules } from "@medinfo/backend/modules";
import { SERVER_MODULES } from "@medinfo/site/modules/server";
import { DEPLOYMENT } from "@medinfo/site";
import { feishuLoginConfigured } from "@medinfo/backend/admin/auth";
import { startHeartbeat } from "@medinfo/backend/operations/heartbeat";
import { startWorkerWatchdog } from "@medinfo/backend/operations/watch";
import { buildApp } from "./app.ts";

installModules(SERVER_MODULES);
assertProductionSecrets([
  ["auth", "SESSION_SECRET"],
  ["auth", "IMG_PROXY_SIGN_SECRET"],
  ...DEPLOYMENT.requiredSecrets,
]);
// Somebody must be able to sign in to the admin.
if (config.environmentName === "production" && !(config.adminPassword && config.adminPassword.length >= 12) && !feishuLoginConfigured()) {
  throw new Error("Refusing to start in production: set ADMIN_PASSWORD (at least 12 characters) or configure Feishu sign-in");
}

const app = await buildApp();
await app.listen({ port: config.apiPort, host: process.env.API_HOST || "127.0.0.1" });
startHeartbeat(`api:${config.apiPort}`);
startWorkerWatchdog();

let stopping = false;
const shutdown = async () => {
  if (stopping) return;
  stopping = true;
  await app.close();
  await closeDb();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
