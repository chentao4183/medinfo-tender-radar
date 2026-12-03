# 招投标雷达部署

这份文档只说明产品仓的通用部署方式。生产信源、采集浏览器、服务器连接、备份位置和通知凭据属于私有运营边界，不写入公共仓库。

## 正式部署环境

本项目的正式部署目标是 Linux server 或 VM 上的 Node.js 24、PostgreSQL 和 systemd 服务。
API、Web 和 Worker 分别作为服务运行，服务单元名称、代码路径、凭据、代理和网络策略由部署者在私有环境中配置。

正式部署不以 Docker 为前提。
当前项目维护环境的本机和 server 都没有 Docker，因此正式环境规则按 systemd 直跑维护和验证。
不要在服务器上直接修改产品源码；代码应从经过审查的版本控制提交快进同步，再执行迁移、构建和服务重启。

## Docker Compose：技术性验证（未经过正式环境验证）

Docker Compose 只用于技术性兼容验证，需要 Docker Compose、Node.js 24 和一个 OpenAI 兼容模型服务。
这条路径尚未经过本项目正式部署环境验证，也不是正式生产部署方式。
当前本机和 server 都没有 Docker，不能把 Docker Smoke 结果解释为正式环境验收结果。

验证时必须使用独立目录、独立数据卷、独立端口和合成数据，不得复用正式 `.env`、数据库、附件或真实信源。

先准备验证环境文件：

```bash
node scripts/init-env.ts --llm-key <model-api-key>
```

验证环境至少要设置以下值：

- `ADMIN_PASSWORD`
- `SESSION_SECRET`
- `IMG_PROXY_SIGN_SECRET`
- `POSTGRES_PASSWORD`
- 模型服务的 Base URL 和 API Key

不要把 `.env`、凭据目录、运行日志或数据卷提交到 Git。默认示例信源为空；部署者确认来源规则后，再从后台或受保护的导入接口配置招采信源。

启动并检查服务：

```bash
docker compose up -d --build
docker compose ps
docker compose logs --tail=100 api worker web
```

打开 `SITE_URL` 对应的地址，确认首页、`/radar`、`/admin`、数据库健康检查和一次合成公告导入均可用。
验证结束后删除该 Compose 项目及其测试数据卷。

## 环境与开关

开发和 CI 默认应关闭会访问外部服务的开关：

- `COLLECT_ENABLED`
- `MODEL_CALLS_ENABLED`
- `FEISHU_CONTENT_PUSH_ENABLED`
- `FEISHU_INTERNAL_ENABLED`
- `INDEXNOW_SUBMIT_ENABLED`

只有明确写成 `true` 才启用。启用采集前，先确认公告信源的访问频率和展示许可；启用模型前，先确认数据不会把客户资料、凭据或不必要的个人信息发送给模型服务；启用通知前，先确认通知内容只包含必要摘要、项目链接和状态。

当前代码仍使用若干历史兼容环境变量名称，实际变量以 `.env.example`、`packages/backend/src/config.ts` 和部署版本为准。后续若迁移变量命名，应同时提供旧变量兼容期、启动告警和回滚方案。

## 信源与采集器

公共仓库只提供 `web_list`、`json_list` 和 `external` 的导入契约与合成示例。需要登录、验证码、浏览器 profile、代理、SSH 端口转发或站点专用脚本时，放在私有运营仓，并通过受保护的导入接口提交结果。

生产采集遇到验证码、限流、登录失效、来源结构变化或连续空结果时，应停止自动重试并人工确认。不要把“访问失败”解释成“没有新增公告”。

## 正式部署与迁移更新

正式环境更新前先备份数据库和需要保留的附件，并记录当前产品提交 SHA。
只在一个执行者窗口内执行迁移，并按部署者配置的 systemd 服务单元重启：

```bash
git pull --ff-only
npm ci
npm run db:migrate
npm run build -w @medinfo/web
sudo systemctl restart <api-unit> <worker-unit> <web-unit>
sudo systemctl is-active <api-unit> <worker-unit> <web-unit>
```

上面的 `<*-unit>` 是部署者私有配置中的 systemd 服务单元名，不应把真实服务器名称、路径或凭据写入公共仓库。

已发布迁移是部署历史，不能编辑或删除。新增迁移使用新文件名，并遵守在线迁移安全检查。破坏性变更必须先写升级、验证和回退步骤；大批量数据修正应在私有运营仓执行，不放进启动迁移。

更新后至少验证：

1. API 健康检查和数据库迁移状态；
2. 管理员登录、雷达首页、项目详情和审核队列；
3. 一条合成公告的幂等导入、审核和回放；
4. 截止时间和正式结果字段的展示；
5. 通知开关关闭时不会向外发送请求；
6. 日志中没有密码、Token、Cookie、完整公告正文或内网地址。

## 备份与恢复

生产备份应至少包含数据库转储和业务文件的对应版本，并与应用提交 SHA、迁移状态和加密存储位置建立关联。备份策略、异地副本、保留期限和恢复演练记录属于私有运营仓。

恢复前停止写入，确认目标数据库和数据目录不是生产源；恢复后重新执行迁移检查、项目数量/事件数量对账、审核队列抽查和通知去重检查。不要在服务器上直接修改产品源码或绕过迁移账本。

## 全新目录验收

发布前应在没有本机 `.env`、缓存和生产数据的全新目录完成：

```bash
npm ci
npm run typecheck
npm run test:standalone
npm test
npm run build -w @medinfo/web
node scripts/check-migrations.ts --base main
```

对于全新的 `_test` 或 `_ci` 数据库，迁移器会在执行迁移前幂等创建空的 `tender` schema。
不需要在 CI、Docker 或正式部署前手工补建这个 schema；正式数据库仍应由迁移器统一管理。

如果有 Docker，再用合成公告执行 Docker Smoke。
Docker Smoke 只验证 Compose 技术兼容性，未经过正式部署环境验证，不能替代 server/VM 上的 systemd 验证。
若测试依赖 PostgreSQL，数据库名必须以 `_test` 或 `_ci` 结尾。
不要用生产数据库、真实信源或付费模型服务代替发布验收。

## 发布边界

发布前还要阅读 [开源边界](open-source-boundary.md)，完成历史扫描、依赖和许可证核对、政策页复核、来源授权检查，并确认公共 GitHub 历史不会带出运营仓数据或内部工作流。公共仓库的可见性和历史重写不由本文件自动改变。
