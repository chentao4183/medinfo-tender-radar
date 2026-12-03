// 招投标雷达的分类体系：公告阶段、项目标签、供应商名录，以及防止张冠李戴的身份词典。
// 模型按这里的词表提取招采公告，主题页（topics.json）按标签归类，筛选栏按公告阶段分组。
// 类别 key 是公共筛选和导入契约的一部分；发布后不要随意复用已有 key。

/**
 * 公告阶段（筛选栏、卡片角标和导入校验）。section 是报告或回顾中的分节标题，guide 告诉模型如何归类。
 * 没有明确阶段的公开材料进入 other，不把它强行归为商机或正式结果。
 */
export const CATEGORIES = [
  { key: "intention", label: "意向/调研", section: "前期机会", guide: "采购意向、市场调研、需求征集、论证邀请和预算摸底；只说明机会信号，不把它当成已启动采购。" },
  { key: "procurement", label: "采购公告", section: "采购推进", guide: "招标公告、竞争性谈判、竞争性磋商、询价、单一来源和正式采购文件。" },
  { key: "correction", label: "变更/终止", section: "采购推进", guide: "澄清、更正、延期、变更采购需求、废标、流标、终止和重新采购。" },
  { key: "result", label: "中标/成交", section: "结果与合同", guide: "中标公告、成交公告、中标候选人公示、结果更正、合同公告和履约验收。" },
  { key: "policy", label: "招采规则", section: "规则与政策", guide: "与招标采购直接相关的法律法规、平台规则、评审办法、集采或框架协议规则。" },
  { key: "market", label: "供应商/竞争", section: "供应商与竞争", guide: "公开来源中能够支持的供应商、竞品、区域中标、价格或项目竞争变化。" },
  { key: "other", label: "其他公告", section: "其他公开信息", guide: "与招投标雷达相关但无法可靠归入前述阶段的公开公告或项目进展。" },
] as const;

/**
 * 内容理解一步给每条公告判的“内容类型”（写在 prompts/content-understanding.md 里，改了类型要同步改提示词）。
 * 评分提示词（prompts/selection-score.md）按类型判断项目推进价值，不判断法律效力。
 */
export const ITEM_TYPES = ["tender_intention", "tender_notice", "tender_correction", "tender_result", "tender_contract", "procurement_policy", "supplier_signal", "other_tender"] as const;

// ── 标签词表 ────────────────────────────────────────────────────────────────────────────

/** 每条公告的第一个标签必须是这些阶段标签之一。 */
export const CATEGORY_TAGS = [
  "意向/调研", "采购公告", "变更/终止", "中标/成交", "招采规则", "供应商/竞争", "项目进展", "其他",
] as const;

/** 可选的招采主题标签。 */
export const TOPIC_TAGS = [
  "内镜洗消追溯", "清洗消毒灭菌", "消毒供应中心", "内镜中心", "追溯软件", "维保服务", "设备采购", "信息化项目",
  "医院项目", "区域采购", "集采/框架协议", "国产替代", "联合体/代理",
] as const;

/** 可选的实体标签（公司、机构）：示例供应商与监管机构。 */
export const ENTITY_TAGS = [
  "示例洗消", "演示灭菌", "示例追溯", "演示消毒供应", "示例内镜", "演示维保", "示例代理", "演示集成",
  "NMPA", "器审中心", "国家医保局",
] as const;

/** 模型常写的招采近义词，统一成词表里的写法。 */
export const TAG_SYNONYMS: Readonly<Record<string, string>> = {
  意向: "意向/调研", 调研: "意向/调研", 论证: "意向/调研", 需求征集: "意向/调研",
  招标: "采购公告", 采购: "采购公告", 竞争性谈判: "采购公告", 竞争性磋商: "采购公告", 询价: "采购公告",
  更正: "变更/终止", 澄清: "变更/终止", 延期: "变更/终止", 废标: "变更/终止", 流标: "变更/终止", 终止: "变更/终止",
  中标: "中标/成交", 成交: "中标/成交", 候选人: "中标/成交", 合同: "中标/成交", 履约: "中标/成交",
  政策: "招采规则", 法规: "招采规则", 规则: "招采规则", 评审办法: "招采规则", 集采: "招采规则",
  供应商: "供应商/竞争", 竞品: "供应商/竞争", 竞争: "供应商/竞争", 价格: "供应商/竞争",
  进展: "项目进展", 项目: "项目进展", 采购编号: "项目进展", 公告: "项目进展",
  其他: "其他",
} as const;

/** 模型漏了阶段标签时，按内容类型补一个。 */
export const CATEGORY_BY_ITEM_TYPE: Readonly<Record<string, string>> = {
  tender_intention: "意向/调研", tender_notice: "采购公告", tender_correction: "变更/终止", tender_result: "中标/成交",
  tender_contract: "中标/成交", procurement_policy: "招采规则", supplier_signal: "供应商/竞争", other_tender: "其他",
};

// ── 公司与主体 ──────────────────────────────────────────────────────────────────────────

/** 公司主题：id → 显示名、卡片上显示的标签（null 表示只用 entity:<id> 归类）、别名。 */
export const ENTITIES: Record<string, { name: string; displayTag: string | null; aliases: string[]; otherNames?: string[] }> = {
  "demo-wash": { name: "示例洗消科技有限公司", displayTag: "示例洗消", aliases: ["示例洗消", "DemoWash"] },
  "demo-steri": { name: "演示灭菌设备股份有限公司", displayTag: "演示灭菌", aliases: ["演示灭菌", "DemoSteri"] },
  "demo-trace": { name: "示例追溯系统有限公司", displayTag: "示例追溯", aliases: ["示例追溯", "DemoTrace"] },
  "demo-cssd": { name: "演示消毒供应设备有限公司", displayTag: "演示消毒供应", aliases: ["演示消毒供应", "DemoCSSD"] },
  "demo-endo": { name: "示例内镜科技有限公司", displayTag: "示例内镜", aliases: ["示例内镜", "DemoEndo"] },
  "demo-maint": { name: "演示维保服务有限公司", displayTag: "演示维保", aliases: ["演示维保", "DemoMaint"] },
  "demo-agent": { name: "示例采购代理有限公司", displayTag: "示例代理", aliases: ["示例代理", "DemoAgent"] },
  "demo-group": { name: "演示区域集成有限公司", displayTag: "演示集成", aliases: ["演示集成", "DemoGroup"] },
  nmpa: { name: "国家药监局", displayTag: "NMPA", aliases: ["国家药监局", "NMPA", "药监局"] },
  cmde: { name: "器审中心", displayTag: "器审中心", aliases: ["器审中心", "CMDE"] },
  nhsa: { name: "国家医保局", displayTag: "国家医保局", aliases: ["国家医保局", "医保局"] },
};

/**
 * 身份词典：摘要和标题里出现的公司，必须在原文里也出现过，否则退回原标题、丢掉摘要（防止模型张冠李戴）。
 * 供应商简称歧义多，这层校验对本行业尤其重要。
 */
export const IDENTITY_LEXICON: ReadonlyArray<{ id: string; name: string; patterns: RegExp[] }> = [
  { id: "demo-wash", name: "示例洗消", patterns: [/示例洗消|demowash/i] },
  { id: "demo-steri", name: "演示灭菌", patterns: [/演示灭菌|demosteri/i] },
  { id: "demo-trace", name: "示例追溯", patterns: [/示例追溯|demotrace/i] },
  { id: "demo-cssd", name: "演示消毒供应", patterns: [/演示消毒供应|democssd/i] },
  { id: "demo-endo", name: "示例内镜", patterns: [/示例内镜|demoendo/i] },
  { id: "demo-maint", name: "演示维保", patterns: [/演示维保|demomaint/i] },
  { id: "demo-agent", name: "示例代理", patterns: [/示例代理|demoagent/i] },
  { id: "demo-group", name: "演示集成", patterns: [/演示集成|demogroup/i] },
  { id: "nmpa", name: "国家药监局", patterns: [/国家药监局|nmpa|药监局/i] },
  { id: "cmde", name: "器审中心", patterns: [/器审中心|cmde/i] },
  { id: "nhsa", name: "国家医保局", patterns: [/国家医保局|医保局|nhsa/i] },
];

/** 这些域名上的文章，发布方就是对应的公司（托管平台不算）。 */
export const PUBLISHER_DOMAINS: ReadonlyArray<{ entityId: string; domains: readonly string[] }> = [
  { entityId: "demo-wash", domains: ["demowash.example"] },
  { entityId: "demo-steri", domains: ["demosteri.example"] },
  { entityId: "demo-trace", domains: ["demotrace.example"] },
  { entityId: "demo-cssd", domains: ["democssd.example"] },
  { entityId: "demo-endo", domains: ["demoendo.example"] },
  { entityId: "demo-maint", domains: ["demomaint.example"] },
  { entityId: "demo-agent", domains: ["demoagent.example"] },
  { entityId: "demo-group", domains: ["demogroup.example"] },
  { entityId: "nmpa", domains: ["nmpa.gov.cn"] },
  { entityId: "cmde", domains: ["cmde.org.cn"] },
  { entityId: "nhsa", domains: ["nhsa.gov.cn"] },
];

/** 原文里的这些写法也算提到了对应公司。 */
export const IDENTITY_CONTEXT_ALIASES: ReadonlyArray<{ entityId: string; pattern: RegExp }> = [];

/** 招采雷达不把“新品发布”当作固定指标；项目阶段和正式结果由 tender 模块单独统计。 */
export const RELEASE: { category: string; tag: string; unit: string } | null = null;

/** 招采报告可直接使用、但仍不能替代公告证据的通用术语。 */
export const PLAIN_TERMS: readonly string[] = ["招标", "采购", "中标", "成交", "合同", "意向", "调研", "供应商", "预算", "截止时间", "集采"];
