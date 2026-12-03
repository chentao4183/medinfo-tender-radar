// Tender import jobs: pg-boss only wakes the worker; tender.import_items is the queue's
// single source of truth (roadmap §2.6). The handler drains until the queue is empty.
import type { PgBoss } from "pg-boss";
import { QUEUES, work } from "../jobs/queue.ts";
import { drainImportQueue } from "./ingest.ts";

export function registerTenderJobs(boss: PgBoss): void {
  void work(boss, QUEUES.tenderImport, { localConcurrency: 1 }, async () => {
    const processed = await drainImportQueue();
    if (processed > 0) console.log(JSON.stringify({ level: "info", msg: "tender import drained", processed }));
  });
}
