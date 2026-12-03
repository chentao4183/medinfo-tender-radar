// 商机阶段展示名的唯一出处（UI-20261107-01-C02 统一、C03 定名，2026-11-07）。
// 数据正本 stage 枚举见台账「市场情报阶段」与 tender.projects.stage；这里只管展示名，
// 各页面一律从本文件取，禁止页面内各自定义，防止叫法漂移。
// 「在途」一词全站保留给三阶段集合（在途商机/有效商机），不用于单一阶段。

// stage 枚举 → 展示名（2026-11-07 Codex 命名评审定稿：outputs/codex_review_stagenames_r1.txt）
// 「采购窗口期」= 已发采购公告、报名/递交截止前可行动的窗口；兼容招标/询价/竞采/磋商/比选。
export const STAGE_DISPLAY: Record<string, string> = {
  "调研/论证邀请": "调研论证",
  "意向/需求已公告": "采购意向",
  "采购已公告": "采购窗口期",
  "结果已公告": "结果已公告",
  "核心节点待核验": "核心节点待核验",
};

// 看板阶段键 → 展示名（leads 看板与 /radar 总览桶共用）
export const BOARD_STAGE_LABEL: Record<string, string> = {
  survey: STAGE_DISPLAY["调研/论证邀请"],
  intent: STAGE_DISPLAY["意向/需求已公告"],
  proc: STAGE_DISPLAY["采购已公告"],
  procuring: STAGE_DISPLAY["采购已公告"],
  all: "全部机会",
};
