# 给 Agent 的说明

这是一个招投标雷达产品：采集或导入公开招采公告，用模型提取字段，用确定性规则归并项目和事件，经过人工审核后通过网站、公开 API、Agent 和 MCP 提供查询。当前示例聚焦内镜洗消追溯。先读 README，再按任务读 `docs/` 里对应的文档。

## 先分清你要做哪一种事

- **照着本仓的设计搭一套自己的系统**：先读 [`docs/build-your-own.md`](docs/build-your-own.md)（六步顺序、避坑清单、上线门禁）。[`skills/build-tender-radar/SKILL.md`](skills/build-tender-radar/SKILL.md) 是可直接加载的技能包，含工作流与检查清单。
- **配置一次本仓的部署**：按 [`docs/customize.md`](docs/customize.md) 做，见下一节。
- **修改本仓代码或提 PR**：读本文剩余全部章节和 `CONTRIBUTING.md`。

## 最常见的任务：配置一个招投标雷达部署

按 `docs/customize.md` 的顺序做。站点身份和公开文案在 `site/`；招采分类、主题、示范信源、提示词和精选门槛在 `industry/`；项目、事件、审核、处置和导入逻辑在 `packages/backend/src/tender/`、`apps/api/src/routes/tender*.ts` 和对应网页路由。通常不需要改通用读取层；只有所有部署都需要的通用能力才进入公共代码。

这些事要问使用者本人，不要替他决定：站名；要盯哪些信源；公告全文、图片和附件能否展示；什么结果算正式结果；跟进状态和通知规则；条款和隐私说明的内容（`site/pages/` 是模板，上线前需要他本人确认）。

改评分标准时保留原有结构（内容类型、五个维度加权、噪声压制、安全边界），替换的是“什么算重要”“什么算噪声”的例子。门槛要用使用者标注的样本重新校准（`docs/selection.md`），不要凭感觉改数字。

## 运行与检查

- Node.js 24 直接运行 TypeScript，后端没有构建步骤。npm workspaces：`apps/*`、`packages/*`、`industry`、`site`、`modules/*`。
- 本机运行和 Docker 见 `docs/deploy.md`。
- 改完至少跑：
  ```bash
  npm run typecheck
  DATABASE_URL=postgres://127.0.0.1:5432/<名字>_test npm test   # 名字必须以 _test 或 _ci 结尾；没有会自动建好并迁移，账号要能建库
  npm run build -w @medinfo/web && node --test apps/web/tests/*.test.ts
  node scripts/smoke.ts --base http://localhost:3000             # 站点跑起来以后
  ```
- `tests/` 里部分测试用的是示例行业的分类、标签和公司，改了 `industry/taxonomy.ts` 后把这些例子换成新行业的对应项。

## 要守住的规则

- 前端（`apps/web`）只通过 HTTP 读 `apps/api`，数据库、模型调用和密钥只在后端。
- 所有公开出口都从 `packages/backend/src/publication/` 这一个读取层读，新增公开出口也一样。
- 读者打开页面不触发模型调用；模型只在 worker 的任务里调用。
- 付费请求都经过回执（`providers/receipts.ts`）和预算熔断，不要绕开。
- 安全阀只有设成 `true` 才打开。开发时保持关闭：`COLLECT_ENABLED`、`MODEL_CALLS_ENABLED`、`FEISHU_*_ENABLED`、`INDEXNOW_SUBMIT_ENABLED`。测试里推送一直关着，采集和模型调用只连本地假服务，不访问任何外部服务。
- 信源默认只展示摘要和原文链接（`site_fulltext` 关）；只有来源明确允许时才打开全文。
- 公开内容匿名，管理员和访客看到的一样；后台只允许管理员。
- 停用或替换一个功能、机制时，同一个改动删掉它的代码、测试、文档和存下的状态（库表与列、定时任务、settings、环境变量和 `.env.example` 里的项）；会删掉使用者已有数据的，在 `docs/deploy.md` 的更新说明里写明。加锁、重试、兼容旧格式、开关和兜底，先要有证据：真实部署里发生过，或平台的语义决定它会发生。
- 数据库迁移放在 `database/migrations/`（只属于某个模块的表放在它的 `migrations/`），按完整文件名排序执行和记账；编号相同的不同文件分别执行，新增迁移使用新的文件名，已经发布的迁移不改。从 `0055` 起，每个文件只放一条允许在线执行的语句，PR 会检查；索引使用 `CONCURRENTLY IF NOT EXISTS`，大批数据回填不放进发布迁移。约束验证和破坏性变更先按 [迁移约定](docs/architecture.md#数据库与迁移) 设计，不能修改历史文件或关闭检查绕过。
- 不要提交 `.env`、密钥、真实台账、生产数据库、运行回执和 `.data/`。
- 不要把运营仓的服务器地址、登录流程、内部 Agent 话术或未授权信源名单写入公共代码。

## 写代码

匹配周围代码的写法、命名和注释密度。选能清楚解决问题的简单方案，只定义正在使用的抽象。验证改动涉及的重要行为，不为简单的样式改动写测试。

## 给本仓库提 PR

要向本仓库提交 PR 时，先读 `CONTRIBUTING.md`。下面是评审里最常被退回或返工的情况：

- **只收对招投标雷达长期成立的改进。** 新开关、新的配置入口和新功能再小也算产品行为，先开 Issue 讲清场景。部署自己的规定、数字和例子留在自己的 `industry/`、`site/`，不把真实运营现场写进共享代码、注释和测试。
- **先找现有的。** 加函数、插口或配置前先搜一遍，常见能力多半已有一份：模块发自己的文件用 `apps/api/src/routes/static.ts` 的 `sendFile`，接中转站填 `LLM_BASE_URL`。再写一份，两处迟早不一致。
- **测试只证明你想到的情况。** 动了采集、日期、正文清洗、精选或归组的，拿一批公开的真实订阅和网页跑改动前后，在 PR 里写有多少条结果变了、变的是否都对。中文网页的时间常不带时区，按信源时区读（默认 `+08:00`），上面的 “CST” 一般指北京时间；测试结果不能取决于运行机器的时区。
- **改全。** 新的环境变量写进 `.env.example`，新的站点配置写进 `site/`；改了配置字段的意思，示例配置跟着改，让已部署的站升级后行为不变（比如改成只给声明了 `vision` 的模型附图，本来就能看图的预设要补上声明）；改一个读者看到的名字或入口，出现它的地方一起改。
