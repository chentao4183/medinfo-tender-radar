# MedInfo Tender Radar

An open-source tender intelligence application for medical-device and hospital procurement workflows. It groups public procurement notices into project timelines, extracts buyers, budgets, suppliers, amounts and dates, and turns reviewed records into actionable project files.

The current example focuses on endoscope reprocessing and traceability. Replace the industry vocabulary, sources and prompts to run a radar for another procurement domain.

## What it does

- Ingests notices from collectors or an import API while preserving source URLs, notice IDs and publication dates.
- Uses models for field extraction and deterministic rules for amounts, dates, project identity and award semantics.
- Groups intent, procurement, correction, result and cancellation notices into one project event chain.
- Sends uncertain matches and fields to a review queue with correction, approval, rejection and replay actions.
- Provides radar, project detail, follow-up, doubtful-opportunity, competitor and deadline views.
- Exposes reviewed data through a read-only API, MCP, Agent access and optional Feishu notifications.
- Uses PostgreSQL, an asynchronous queue, idempotent imports, lease recovery and audit logs.

## Scope

This is a tender radar, not a procurement platform. It does not replace the original notice, legal advice or human verification. Summaries and extracted fields should always be checked against the source notice.

The repository does not contain production databases, real ledgers, operations tasks, server credentials, browser sessions, webhooks, API keys, backups or run receipts. Industry configuration is example configuration; each deployment must review source terms, crawl frequency and content-display rights.

## Information flow

```mermaid
flowchart LR
  S[Public tender sources or external import] --> I["Import buffer<br/>Deduplication and receipts"]
  I --> E["Model candidate extraction<br/>Buyer/project/budget/supplier/date"]
  E --> R["Deterministic rules<br/>Identity/round/stage/amount/deadline"]
  R --> Q{"Human review needed?"}
  Q -->|Yes| V["Review queue<br/>Evidence comparison and correction"]
  Q -->|No| P[Project and event timeline]
  V --> P
  P --> O[Follow-up state/action log/notification outbox]
  P --> X[Radar/pages/API/MCP/Agent]
  O --> X
```

The model proposes candidate fields; it does not directly decide project identity, amounts, dates or official results.
Deterministic rules and human review control which facts enter project files, follow-up workflows and public outputs.
See the [architecture guide](docs/architecture.md) for the detailed data flow, code boundaries and invariants.

## Technical validation

The Docker Compose path is for technical validation only. It needs Docker, Node.js 24 and an OpenAI-compatible model API.
It has not been validated as this project's official deployment environment and does not imply production support.

```bash
git clone https://github.com/chentao4183/medinfo-tender-radar.git medinfo-tender-radar
cd medinfo-tender-radar
node scripts/init-env.ts --llm-key <your model API key>
docker compose up -d --build
```

Open <http://localhost:3000>. The administrator entry point is `/admin`. The first run creates the database and applies migrations; the open-source default has no production sources, so configure your own notices as described in [Sources](docs/sources.md).

## Official deployment environment

The official deployment target is a Linux server or VM running Node.js 24, PostgreSQL and systemd services.
The API, web and worker run as separate services; service units, paths, credentials and network policy are configured privately by each deployer.

The current project maintenance environment has no Docker on either the local machine or the server.
Docker Compose is therefore retained only as a technical validation path. It has not been validated as the official environment and is not the official production deployment method.

Official deployments must set random `ADMIN_PASSWORD`, `SESSION_SECRET`, `IMG_PROXY_SIGN_SECRET` and `POSTGRES_PASSWORD` values.
Never commit `.env`; read [the deployment guide](docs/deploy.md) and [the open-source boundary](docs/open-source-boundary.md) before deploying.

## Repository layout

| Directory | Contents |
|---|---|
| `apps/api/` | API, administration, import and tender routes |
| `apps/web/` | Website and tender-radar pages |
| `apps/worker/` | Collection, processing, notifications and schedules |
| `packages/backend/` | Database access, notice processing, tender logic and public read layer |
| `packages/contracts/` | API, site and Agent contracts |
| `database/migrations/` | PostgreSQL migrations |
| `industry/` | Taxonomy, sources, prompts and selection rules |
| `site/` | Site identity, copy, branding, policy pages and public files |
| `skills/` | Agent-loadable skill for building a radar from this repository |
| `tests/` | Backend, web, migration and tender-rule tests |

To build a similar system for your own domain, see [Build your own radar: pitfalls and gates](docs/build-your-own.md) — six steps, 26 hard-won pitfalls and release gates.

## Checks

```bash
npm ci
npm run typecheck
npm test
npm run build -w @medinfo/web
```

Tests use an isolated `_test` or `_ci` database and must not connect to production or real paid services.
Docker Compose and page smoke tests are technical validation; CI is defined in [.github/workflows/check.yml](.github/workflows/check.yml).
Official deployment verification follows the server/VM, PostgreSQL and systemd rules in [the deployment guide](docs/deploy.md).

## Contributing

Bug reports, general tender capabilities, import contracts, review workflows, accessibility, tests and documentation improvements are welcome. Do not submit real customer data, production source lists, operational rules or server procedures. Read [CONTRIBUTING.md](CONTRIBUTING.md) first.

Report security issues privately according to [SECURITY.md](SECURITY.md).

## License and third-party content

The code is licensed under the [MIT License](LICENSE). See [NOTICE](NOTICE) and the [dependency license inventory](docs/dependency-licenses.md) for third-party material. Opening the code does not grant permission to redistribute source notices, images, logos or supplier information; each deployment must review source terms and provide a correction or takedown channel.
