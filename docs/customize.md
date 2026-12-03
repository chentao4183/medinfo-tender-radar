# 定制招投标雷达

这份仓库的公开产品定位是招投标雷达。当前示例关注医疗器械、医院采购和内镜洗消追溯；如果部署到其他招采领域，优先修改配置和提示词，不要先改通用处理代码。

## 1. 站点身份与公开文案

先改 [`site/site.ts`](../site/site.ts)：

- `SITE.name`：站名、页面标题、HTTP API、MCP 和 Agent 接口使用的名称。
- `SITE.subject`、`homeTitle`、`topicsTitle`、`description`、`tagline`、`keywords`：站点对外叙事。
- `SITE.mcpPrefix`、`interfaceVersion`：公开工具名前缀和接口版本。已有接入后不要随意改前者；兼容性破坏时升主版本。
- `SITE.crawlerName`：采集请求的 User-Agent，不要冒用其他站点名称。
- `ABOUT`、`AGENT`、`POLICY`：关于页、Agent 接入说明、使用规则和隐私说明。
- `site/pages/terms.md`、`site/pages/privacy.md`：运营主体、联系方式、生效日期、数据处理、下架和更正流程必须由部署者确认。

站点地址通过 `SITE_URL` 配置，不要把生产域名硬编码进产品代码。

## 2. 配置行业和信源

行业配置集中在 [`industry/`](../industry/)：

- `taxonomy.ts`：分类、标签、实体和状态展示词。
- `topics.json`：竞品公司、机构、产品线和方向主题。
- `sources.json`：首次启动时导入的公开信源。
- `prompts/`：公告筛选、字段理解、归组、摘要和翻译规则。
- `selection.ts`：不同信源等级的入选门槛。

每个信源都要确认：

1. 抓取地址、频率和 User-Agent 是否符合来源方规则；
2. 是否允许展示标题、摘要、图片、附件或全文；
3. 来源方要求的署名、原文链接和缓存期限；
4. 失败、限流、验证码和下架请求的处理方式。

默认只展示摘要和原文链接。没有明确授权时，不要打开全文或批量再分发。

## 3. 招采项目和事件规则

招采核心逻辑位于：

- `packages/backend/src/tender/`：字段提取、项目身份、事件归并、截止时间、审核、通知和 Agent 查询；
- `apps/api/src/routes/tender*.ts`：导入、雷达读取和写入接口；
- `apps/web/app/routes/radar*.tsx`：雷达、审核、推进跟踪、存疑商机和竞品页面；
- `database/migrations/0084*`、`0108*`、`0109*`：招采表结构和截止时间字段；
- `scripts/tender-replay-core.ts`、`tests/tender-*`：回放和纯逻辑验证。

稳定的产品规则应放在产品仓库并配测试。真实公告、人工判定、客户项目编号、业务跟进记录和生产导入批次不属于公共源码。

## 4. 模型与提示词

提示词只负责提取、理解和生成候选结果；项目 ID、金额、日期、正式中标口径、去重和状态机必须由规则校验。模型输出不能直接覆盖已核验数据。

修改提示词后，用脱敏或合成的样本运行：

```bash
node scripts/eval-selection.ts --gold industry/gold.example.jsonl
node scripts/eval-relations.ts --gold industry/relation-gold.example.jsonl
npm run typecheck
npm test
```

不要把真实采购公告、客户台账或模型付费响应提交为评测样本；需要回放时只提交可公开的最小合成夹具。

## 5. 通知和 Agent

飞书、微信或其他消息通道只接收摘要、项目链接和必要状态，不发送完整原文、个人信息或未审核结果。Webhook、应用密钥和账号名单只放在环境变量或受保护的凭据目录中。

Agent 的意图解析不能直接执行任意 SQL 或改变项目状态。查询走确定性读取层；写入操作必须经过管理员认证、CSRF 防护、审计和失败反馈。

## 6. 发布前检查

```bash
npm run typecheck
npm test
npm run build -w @medinfo/web
node scripts/check-migrations.ts --base main
```

再用全新目录运行 Docker Compose 和 Smoke 测试，并确认：

- `.env`、备份、缓存、运行日志和真实数据没有进入 Git；
- 数据库密码和管理员密码没有安全默认值；
- `SITE_URL`、政策页、公开 API、MCP 和通知开关已按部署环境配置；
- 仓库中没有生产服务器地址、登录态、内部工作流名称或未授权素材。

## 7. 哪些内容不要从运营仓搬过来

不要直接复制运营仓的 `data/`、`runs/`、`records/`、`tasks/`、`outputs/`、备份、采集登录手册、SSH/VM 配置和真实信源名单。

可以在确认脱敏和可公开后，将产品设计结论改写成公共文档，将通用导入协议、规则说明、合成测试夹具和不含凭据的产品脚本迁入本仓库。原始记录和生产脚本继续留在私有运营仓。
