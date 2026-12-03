# MedInfo 招投标雷达

一个面向医疗器械与医院采购场景的招投标雷达。它把公开招采公告按项目归并，提取采购单位、预算、供应商、金额和关键日期，经过规则校验与人工审核后，形成可跟进的项目档案。

本仓库是产品代码仓。当前示例聚焦内镜洗消追溯，也可以替换行业词、分类、信源和提示词，部署成其他招投标情报站。

## 能做什么

- 采集器或导入接口接收公告，保留原文链接、公告编号和发布日期。
- 用模型提取公告字段，用确定性规则做金额、日期、项目身份和结果口径校验。
- 将意向、采购、更正、结果和终止等公告归并到同一个项目事件链。
- 对不确定的归并、字段和结果进入审核队列，支持纠正、批准、驳回和重跑。
- 提供招采雷达、项目详情、推进跟踪、存疑商机、竞品视图和截止时间提醒。
- 通过公开 API、MCP、Agent 查询入口和可选的飞书通知访问已核验数据。
- 通过 PostgreSQL、异步队列、幂等导入、租约回收和审计日志保证可恢复性。

## 产品边界

这是招投标雷达，不是招采平台，也不替代采购公告、法律意见或人工核验。页面、接口和通知中的摘要都应以原公告为准。

仓库不包含生产数据库、真实台账、运营任务、服务器登录信息、浏览器登录态、Webhook、API Key、备份和运行回执。信源配置与行业词表属于示例配置，发布前仍需由部署者确认抓取频率、内容展示和再分发许可。

## 信息业务流程

```mermaid
flowchart LR
  S[公开招采信源或外部导入] --> I["导入缓冲<br/>去重与回执"]
  I --> E["模型候选提取<br/>单位/项目/预算/供应商/日期"]
  E --> R["确定性规则<br/>项目身份/轮次/阶段/金额/截止"]
  R --> Q{"需要人工核验?"}
  Q -->|是| V["审核队列<br/>证据对照与纠正"]
  Q -->|否| P[项目与事件链]
  V --> P
  P --> O[跟进状态/行动日志/通知 outbox]
  P --> X[雷达页面/API/MCP/Agent]
  O --> X
```

模型只提出候选字段，不直接决定项目身份、金额、日期或正式结果。
确定性规则和人工审核共同控制事实进入项目档案、跟进和公开出口。
详细的数据流、代码边界和业务不变量见[架构说明](docs/architecture.md)。

## 快速技术验证

Docker Compose 路径只用于技术性验证，需要 Docker、Node.js 24 和一个 OpenAI 兼容的模型 API。
它没有经过本项目正式部署环境验证，不代表正式部署支持。

```bash
git clone https://github.com/chentao4183/medinfo-tender-radar.git medinfo-tender-radar
cd medinfo-tender-radar
node scripts/init-env.ts --llm-key <你的模型 API Key>
docker compose up -d --build
```

打开 <http://localhost:3000>。管理员入口是 `/admin`。首次运行会创建数据库并执行迁移；开源默认不导入生产信源，按[信源说明](docs/sources.md)配置自己的公告来源。

## 正式部署环境

本项目的正式部署口径是 Linux server 或 VM 上的 Node.js 24、PostgreSQL 和 systemd 服务。
API、Web 和 Worker 作为独立服务运行，具体服务单元、路径、凭据和网络策略由部署者在私有环境中配置。

当前项目维护环境的本机和 server 都没有 Docker。
因此 Docker Compose 只作为技术性验证路径保留，尚未经过正式环境验证，也不是本项目的正式生产部署方式。

正式部署必须设置随机的 `ADMIN_PASSWORD`、`SESSION_SECRET`、`IMG_PROXY_SIGN_SECRET` 和 `POSTGRES_PASSWORD`。
不要把 `.env` 提交到 Git；部署前请阅读 [部署说明](docs/deploy.md) 和 [开源边界](docs/open-source-boundary.md)。

## 目录

| 目录 | 内容 |
|---|---|
| `apps/api/` | API、管理员接口、导入接口和招采雷达接口 |
| `apps/web/` | 网站和招采雷达页面 |
| `apps/worker/` | 采集、异步处理、通知和定时任务 |
| `packages/backend/` | 数据库访问、公告处理、招采领域逻辑和公开读取层 |
| `packages/contracts/` | API、站点和 Agent 契约 |
| `database/migrations/` | PostgreSQL 迁移 |
| `industry/` | 行业分类、信源、提示词和精选规则 |
| `site/` | 站点名称、页面文案、品牌、条款和公开静态文件 |
| `skills/` | 可被 Agent 直接加载的搭建技能包 |
| `tests/` | 后端、网页、迁移和招采规则测试 |

想参考本仓为自己的垂直领域搭一套类似系统，见 [搭建与避坑手册](docs/build-your-own.md)：含六步顺序、26 条真实踩坑清单和上线门禁。

## 开发检查

```bash
npm ci
npm run typecheck
npm test
npm run build -w @medinfo/web
```

测试使用独立的 `_test` 或 `_ci` 数据库，不应连接生产库或真实付费服务。
Docker Compose 和页面 Smoke 测试属于技术性验证，CI 配置见 [.github/workflows/check.yml](.github/workflows/check.yml)。
正式部署验证应按 [部署说明](docs/deploy.md) 的 server/VM、PostgreSQL 和 systemd 规则执行。

## 贡献

欢迎提交可复现的问题、招采领域通用能力、导入协议、审核流程、可访问性、测试和文档改进。真实客户数据、生产信源名单、运营规则和服务器操作不要提交到公共仓库。请先阅读 [CONTRIBUTING.md](CONTRIBUTING.md)。

安全问题请按 [SECURITY.md](SECURITY.md) 的私密渠道报告。

## 许可与第三方内容

代码使用 [MIT 许可证](LICENSE)。第三方字体、依赖和其他素材的说明见 [NOTICE](NOTICE) 与 [依赖许可证盘点](docs/dependency-licenses.md)。公告原文、图片、Logo、信源站点和供应商信息不因代码开源而自动获得再分发许可；部署者需要自行确认来源规则，并为来源方提供更正或下架渠道。
