// 站点身份和读者看得到的文案。换成你的行业时，先改这个文件。
// 网页和后端都读它；改完重新构建（docker compose up --build）即可生效。
// 域名不在这里：部署时用环境变量 SITE_URL 设置。

export const SITE = {
  /** 站名：导航、页面标题、分享图、MCP、后台都用它。 */
  name: "MedInfo",
  /** 招采领域词：拼进页面标题和分享文案。 */
  subject: "招采",
  /** 首页的完整标题（浏览器标签、搜索结果）。 */
  homeTitle: "招采雷达 — 内镜洗消追溯招投标机会与竞争情报",
  /** 竞品视图的标题。 */
  topicsTitle: "竞品与供应商：公开招采项目中的竞争情报",
  /** 反馈表单输入框里的示例。 */
  feedbackExample: "例如：某条采购公告的截止时间需要核验……",
  /** 反馈页标题下面的一句话。 */
  feedbackLead: "发现项目事实、截止时间或跟进流程的问题，都可以告诉我们。",
  /** 反馈表单邮箱框里的提示。 */
  feedbackEmailHint: "留下邮箱，我们可以回信联系你",
  /** 一句话介绍：搜索引擎、分享卡片和 llms.txt 会用。 */
  description: "盯着部署者配置的公开内镜洗消追溯招采公告：按项目归集意向、采购与结果，标注预算与中标金额，识别竞品与商机，重要变化经授权通知送到手上。",
  /** llms.txt 里一句话介绍下面的一段详细介绍（选填）。 */
  llmsIntro: null as string | null,
  /** 一行小字：分享图、海报下方。 */
  tagline: "招投标机会与竞争，一屏看清",
  /** 搜索引擎读到的关键词（首页结构化数据）。 */
  keywords: ["招采雷达", "医疗器械招标", "内镜洗消追溯", "招投标机会", "中标情报", "医疗采购"] as string[],
  /** 网站开始收录的年份（结构化数据的时间范围，选填）。 */
  since: null as string | null,
  /** 界面语言（HTML lang、og:locale）。 */
  locale: "zh-CN",
  /** 默认域名，只在没设置 SITE_URL 时使用。 */
  defaultUrl: "http://localhost:3000",
  /** 标准图标（favicon.ico、icon.png、icon-192.png、apple-icon.png、logo.svg）以外也放在网站根目录的图标，site/brand/ 里的文件名（选填）；manifest.webmanifest 或外站引用了它们时用。 */
  rootIcons: [] as string[],
  /** MCP 工具名的前缀（小写字母、数字、下划线）；已经有人接入后就不要再改。 */
  mcpPrefix: "medinfo",
  /**
   * 公开接口（MCP、HTTP API、llms.txt）的版本号，只升不降。
   * 改了接口里已有的字段或含义时升主版本，并在部署说明里写清。
   */
  interfaceVersion: "4.0.0",
  /** 对外联系邮箱（选填）：llms.txt 和给 Agent 的使用说明里会写。 */
  contactEmail: null as string | null,
  /** 关于页底部的一行小字（选填）。 */
  footerNote: null as string | null,
  /** 中国大陆网站的 ICP 备案号（选填），填了就显示在侧栏底部和“我的”页底部，并链接到工信部备案系统。 */
  icp: null as string | null,
  /** 源码的 GitHub 仓库地址（选填），填了就在侧栏底部和“我的”页底部显示“GitHub 开源”。 */
  github: null as string | null,
  /** 结构化数据里的网站运营者（搜索引擎用）。 */
  organization: {
    name: "MedInfo",
    /** 创始人（选填）。 */
    founder: null as null | { name: string; alternateName?: string; jobTitle?: string; description?: string; url?: string },
  },
  /** 抓取信源时报上的名字和版本（User-Agent 里用），不要冒用别的站。 */
  crawlerName: "MedInfoBot/1.0",
} as const;

/** 使用规则和隐私说明两页（正文在 pages/ 里）。 */
export const POLICY = {
  terms: {
    /** 页面名：导航、页脚、页面标题都用它。 */
    name: "使用规则",
    description: "本站网页、HTTP API 与 MCP 的使用规则。",
    /** llms.txt 里对这一页的一句说明（选填）。 */
    covers: null as string | null,
    /** Agent 接入页的 HTTP API 一栏提醒的使用规则（选填）。 */
    notes: null as null | { api: string },
    /**
     * 讲清哪些用途要先取得授权的话（选填）：llms 接在 llms.txt“使用说明”的版权说明后面，
     * agent 写在给 Agent 的使用说明“使用规则”一节的开头。
     */
    license: null as null | { llms: string; agent: string },
    /**
     * 公开 HTTP API 和 MCP 声明使用规则的响应头（选填）：原样附上，再加一个指向这一页的
     * Link 头（rel="terms-of-service"）；浏览器里的调用方也读得到它们。
     */
    headers: null as null | Record<string, string>,
  },
  privacy: {
    description: "本站如何处理浏览器本地数据、反馈资料与访问日志。",
    /** llms.txt 里对这一页的一句说明（选填）。 */
    covers: null as string | null,
  },
  /**
   * X 帖子本身的文字和图片算不算全文：算的话，只在这篇允许站内全文时显示（信源允许全文、正文也取到了）；
   * 不算的话总是显示，和标题、摘要一样。
   */
  xPostIsFullText: false,
} as const;

/** 条目卡片和详情页上的几处说法和显示。 */
export const ITEM_COPY = {
  /** 项目判断说明在通知和导出中的标签。 */
  reasonLabel: "项目判断",
  /** 旧内容引擎兼容字段；招采雷达页面不展示模型评分。 */
  showScore: true,
};

/** 关于页的一张二维码卡片。 */
interface ContactCard {
  kind: string;
  title: string;
  note: string;
  /** 站外链接过的根目录文件名（选填），比如 qr-wechat.jpg：这个地址总是跳到现在的二维码。 */
  alias?: string;
}

/** 关于页的招采雷达文案。 */
export const ABOUT = {
  kicker: `关于 ${SITE.name}`,
  /** 页面描述（搜索结果、分享卡片）。 */
  description: `关于 ${SITE.name}：${SITE.description}`,
  /** 大标题：第一行正常颜色，第二行强调色。 */
  headline: ["招投标机会不用再四处搜，", "机会与竞争，一屏看清。"] as [string, string],
  /** 标题下面的一段话。 */
  lead: `${SITE.name} 盯着公开招采公告：采集、提取、归并、核验，把内镜洗消追溯的机会与竞争情报放进一个工作台，并通过授权通知送到你手上。`,
  sourcesFallback: "十几",
  /** 关于页下面的四个产品环节。 */
  steps: {
    collect: "部署者配置的公开招采来源按产品线关键词持续采集：意向、采购、更正、结果、终止，一个不漏；低频访问，遵守来源规则。",
    store: "每条公告都有原链接、日期和编号；同一件事的公告归到同一个项目，意向、当前轮次、结果三个关键日期自动理清。",
    select: "公告要素由模型提取、规则校验：采购单位、预算、中标金额、供应商；拿不准的进待核验队列，绝不假装确定。",
    publish: "新机会自动进入项目总览，重要变化可通过飞书、招采助手和只读接口继续跟进。",
  },
  /**
   * 作者块（选填），null 就不显示。
   * avatarSourceId：一个部署者配置的主体头像来源 id（选填）。
   * 二维码在后台“设置”里上传，或者放进 site/brand/contact/；没有二维码就不显示那张卡片。
   */
  maker: null as null | {
    name: string;
    avatarSourceId?: string | null;
    greeting: string[];
    wechat?: ContactCard;
    feishu?: ContactCard;
  },
  /** 页面底部的来源与更正说明，中间接“反馈页”的链接。 */
  copyright: [`${SITE.name} 只整理部署者配置的公开招采资料，原文权利归各来源所有。如果你发现项目事实需要更正，可以通过`, "联系我们。"] as [string, string],
  /** 页面底部“使用规则”链接的锚点 id（选填）：外部文档写死过这个锚点就填上，以后不要改。 */
  termsAnchor: null as string | null,
} as const;

/** 后台页面上给管理员的提示（选填）。 */
export const ADMIN = {
  /** “反馈”页标题下的一行。 */
  feedbackNote: null as string | null,
  /** 确认框里补的一句本站规定：封禁反馈来源时。 */
  banNote: null as string | null,
  /** 确认框里补的一句本站规定：调整付费服务的请求上限时。 */
  budgetNote: null as string | null,
};

/** Agent 接入页的示例。 */
export const AGENT = {
  /** MCP 工具表里“搜索”一行：能搜什么、可以怎么问。 */
  search: { scope: "按采购单位、供应商、项目或公告编号查询招采事件", ask: "某供应商最近有哪些中标项目？" },
};

/** 运维告警（只发给站长）里随部署而变的几处说法。 */
export const ALERTS = {
  /** 多少分钟没有收录新文章就告警“网站停止收录新内容”（最多一天）；环境变量 ALERT_QUIET_MINUTES 优先。 */
  quietMinutes: 360,
  /** 同一条告警里，“没有”后面补一句平时的收录量；null 就不写。 */
  usualFlow: null as string | null,
  /** worker 停了的告警里，怎么看它的日志。 */
  workerLogs: "看 worker 的日志（docker compose logs worker）",
  /** 某家模型服务拒绝服务或额度用完时，告警里说哪些步骤停了；没写的服务用通用说法。 */
  modelStops: {} as Record<string, string>,
};

/** 后台新建信源时的默认设置。 */
export const SOURCE_DEFAULTS = {
  /** 站内展示全文；false 时只显示摘要和原文链接。 */
  siteFulltext: false,
};

/**
 * 社区站的信源（填信源 id）：算热度时按发帖的账号计，一个账号算一个独立来源，而不是整个信源只算一个。
 * dev 是 dev.to 的文章流，hn 是 Hacker News 的帖子流。
 */
export const COMMUNITY_FEEDS: { dev: string[]; hn: string[] } = {
  dev: [],
  hn: [],
};

/** 招采雷达各页分享图（/og/pages/*.png）上的文字。 */
export const CARDS: Record<string, { kicker: string; title: string; subtitle: string; accent?: "hot" | "amber" }> = {
  site: { kicker: "招采雷达", title: SITE.tagline, subtitle: SITE.description },
  radar: { kicker: "项目总览", title: "在途项目与最新公告", subtitle: "按阶段、地区、标的和采购单位筛选项目。" },
  leads: { kicker: "商机清单", title: "值得跟进的招采项目", subtitle: "从采购意向到正式采购，集中查看下一步动作。" },
  competitors: { kicker: "竞品视图", title: "供应商中标与竞争变化", subtitle: "按公开中标记录聚合供应商、项目和金额。" },
  archive: { kicker: "中标档案", title: "已出结果的历史项目", subtitle: "按公开结果和终止公告回看项目生命周期。" },
  review: { kicker: "审核队列", title: "待核验的项目事实", subtitle: "集中处理结果、金额、截止时间和来源证据。" },
  chat: { kicker: "招采助手", title: "用问题查询招采项目", subtitle: "通过招采助手和只读接口获取项目进展。" },
  about: { kicker: "关于", title: `关于 ${SITE.name}`, subtitle: SITE.description },
  terms: { kicker: "使用规则", title: `${SITE.name} 使用规则`, subtitle: "网页、HTTP API 与 MCP 的使用范围。" },
  privacy: { kicker: "隐私说明", title: `${SITE.name} 隐私说明`, subtitle: "访问日志、浏览器本地数据与反馈资料的处理方式。" },
  changelog: { kicker: "更新日志", title: `${SITE.name} 更新日志`, subtitle: "功能更新、优化、公告与下线记录。" },
  feedback: { kicker: "反馈", title: "告诉我们哪里可以更好", subtitle: "内容、功能、接入，或来源方的更正与下架请求。" },
  agent: { kicker: "Agent 接入", title: `把 ${SITE.name} 接进你的 Agent`, subtitle: "MCP 与 HTTP API，按招采项目读取公开信息。" },
};

/** 公开接口的访问约定里随部署而变的几处：给 Agent 的使用说明、llms.txt 会写。 */
export const ACCESS = {
  /** 同一 IP 每分钟大约能请求多少次，超过会收到 429 并带 Retry-After（选填，由部署的反向代理限流）；null 表示不限流，说明里不提。 */
  ratePerMinute: null as number | null,
  /** 请写程序同步数据的人报上的 User-Agent（选填），写在 JSON 接口的说明后面。 */
  userAgent: null as string | null,
};

/** 这个部署自己的几处安排（选填）。 */
export const DEPLOYMENT = {
  /** 凭据分组文件（models.env、collectors.env……）默认放在哪个目录，相对仓库根目录；环境变量 MEDINFO_CREDENTIALS_DIR 优先，都没有就只读环境变量。 */
  credentialsDir: null as string | null,
  /** 凭据分组的文件名（放在凭据目录下，选填）：没写的分组用“分组名.env”，比如 models.env。 */
  credentialFiles: {} as Partial<Record<string, string>>,
  /** 这个部署额外要求的凭据（[分组, 环境变量名]）；生产 API 启动时检查，默认没有额外要求。 */
  requiredSecrets: [] as const,
  /** 线上 api 收到的 Host（CDN 回源用的域名，选填）；本地开发时，网页开发服务器转给 api 的请求也换成它，和线上一致。 */
  originHost: null as string | null,
  /** 反向代理把没登录的后台访问转去登录时，用哪个请求头带上原来的地址（选填，登录后回到那里）。 */
  loginReturnHeader: null as string | null,
  /**
   * 图片代理从原站取图的流量上限：超过后没缓存的图先返回 503，等这一分钟或这一天过去，当天额度用完会进运营日报；
   * null 就不设上限。环境变量 IMGPROXY_UPSTREAM_MB_PER_MINUTE、IMGPROXY_UPSTREAM_GB_PER_DAY 优先。
   */
  imageUpstreamBudget: null as null | { mbPerMinute: number; gbPerDay: number },
  /**
   * 已实测应由服务器直接连接、不走出网代理（EGRESS_PROXY_URL）的域名，采集和图片共用（选填）。
   * 每次重定向重新按目标域名选路，直连仍检查实际连接地址。
   */
  directFetchHosts: [] as string[],
  /**
   * 精选评测（scripts/eval-selection.ts）不带参数时用的金标集：文件（相对仓库根目录）、抽样条数、只抽哪一份、门槛扫描范围。
   * null 就用 .data/gold.jsonl 的全部样本（最多 200 条），在 40–90 之间扫描。
   */
  selectionGold: null as null | { file: string; sample: number; split: string; sweep: [number, number] },
};

/** 兼容内部分类适配的配置；招采雷达对外接口直接使用行业包的阶段 key。 */
export const PUBLIC_CATEGORIES = {
  merge: {},
} as const;

/** 组合行业词和页面名词：英文词之间保留空格，中文词不加空格。 */
export function withSubject(noun: string): string {
  return /[A-Za-z0-9]$/.test(SITE.subject) ? `${SITE.subject} ${noun}` : `${SITE.subject}${noun}`;
}
