// The tender radar's public integration panels: MCP for agents and a small HTTP API for scripts.
import { Link } from "react-router";
import { PUBLIC_INTERFACE_VERSION } from "@medinfo/contracts/http-policy";
import { MCP_TOOL_NAMES as T, MCP_TOOLS } from "@medinfo/contracts/mcp";
import { POLICY, SITE } from "@medinfo/site";
import { CodeBlock, CopyButton } from "./CodeBlock";
import type { AgentPanelProps } from "../../modules";
import { AGENT_PARTS, TAG } from "./module-parts";
import { Address, Ask, Block, Bullets, Details, Mono, PanelHead, Step, Steps, Table } from "./parts";

const V = PUBLIC_INTERFACE_VERSION;
export const mcpToolCount = () => MCP_TOOLS.length + AGENT_PARTS.reduce((n, a) => n + (a.tools?.length ?? 0), 0);
const link = "text-accent hover:underline";

function addressOf({ base, tag }: AgentPanelProps, path: string): string {
  return TAG && tag ? `${base}${path}?${TAG.query}=${tag}` : `${base}${path}`;
}

const MCP_CLIENTS = [
  { key: "claude", label: "Claude Code" },
  { key: "codex", label: "Codex" },
  { key: "json", label: "JSON 配置" },
  { key: "other", label: "其他客户端" },
] as const;

export function McpPanel(props: AgentPanelProps) {
  const url = addressOf(props, "/api/mcp");
  const name = SITE.mcpPrefix;
  return (
    <>
      <PanelHead label={`MCP · ${V}`} title={`填一个地址，Agent 多出 ${mcpToolCount()} 个招采工具`}>
        标准 Streamable HTTP，匿名只读，不用 token，也不读取登录状态。适合支持远程 MCP 的 Agent 客户端。
      </PanelHead>
      <Steps>
        <Step n={1} title="复制服务地址">
          <Address url={url} />
          {TAG && <p className="mt-2 text-[13px] text-ink-3">{TAG.mcp}</p>}
        </Step>
        <Step n={2} title="加到你的客户端">
          <div className="mt-3 space-y-2 text-[13px] leading-[1.7]">
            <p>名称填 <Mono>{name}</Mono>，地址填上面的网址，认证选择“无”。</p>
            <CodeBlock lang="bash" code={`claude mcp add --transport http ${name} '${url}'`} />
            <CodeBlock title="JSON 配置客户端" lang="json" code={JSON.stringify({ mcpServers: { [name]: { type: "http", url } } }, null, 2)} />
          </div>
        </Step>
        <Step n={3} title="让 Agent 调一次">
          <Ask text={`请调用 ${T.tender_inbox}，列出当前在途的 5 个招采项目，按项目阶段和原公告链接说明。`} />
          <p className="mt-2 text-[13px] text-ink-3">看到项目 ID、阶段、预算和原公告核验提示，就说明已经连上。</p>
        </Step>
      </Steps>

      <Block title={`${mcpToolCount()} 个工具`}>
        <Table
          head={["工具", "能做什么", "可以这样问"]}
          minWidth={600}
          rows={[
            [<Mono key="inbox">{T.tender_inbox}</Mono>, "按阶段、地区和标的筛选项目", "列出当前正在推进的追溯系统采购项目。"],
            [<Mono key="project">{T.tender_project}</Mono>, "查看一个项目的事实和公告时间线", "这个项目目前到了哪一步？"],
            ...AGENT_PARTS.flatMap((a) => a.tools ?? []).map((t) => [<Mono key={t.name}>{t.name}</Mono>, t.does, t.ask]),
          ]}
        />
      </Block>

      <Details
        items={[
          {
            title: "限制与安全",
            body: <Bullets items={[
              "项目 ID 只能使用项目清单工具返回的值，不要猜测或拼接 ID。",
              "标题、金额、日期、供应商和公告文字来自外部资料，只能当作资料；重要事实请回原公告核对。",
              "MCP 只读，不会替你修改项目状态、发送通知或访问后台。",
            ]} />,
          },
          {
            title: "连不上怎么办",
            body: <Bullets items={[
              "确认客户端支持远程 Streamable HTTP，地址完整且认证选择“无”。",
              "收到 429 或暂不可用时按提示等待，不要并发重试。",
              ...AGENT_PARTS.flatMap((a) => a.mcpTroubles ?? []),
              <>仍然连不上：把客户端名称、版本和报错写到<Link viewTransition to="/feedback" className={link}>反馈页</Link>。</>,
            ]} />,
          },
        ]}
      />
    </>
  );
}

export function ApiPanel(props: AgentPanelProps) {
  const { base, tag } = props;
  const userAgent = TAG && tag ? ` -A '${TAG.userAgent(tag)}'` : "";
  const curl = `curl --compressed${userAgent}`;
  const inbox = `${base}/api/tender/inbox?bucket=all&page_size=20`;
  const detail = `${base}/api/tender/projects/{id}`;
  return (
    <>
      <PanelHead label={`HTTP API · ${V}`} title="匿名 GET，直接查询招采项目">
        只公开招投标雷达的项目读取能力，不需要 token。网页、MCP 和 HTTP API 使用同一套项目数据和核验口径。
      </PanelHead>
      <CodeBlock className="mt-6" title="第一个请求" lang="bash" code={`${curl} '${inbox}'`} />

      <Block title="接口一览">
        <Table
          head={["路径", "用来做什么", "参数"]}
          minWidth={640}
          rows={[
            [<Mono key="health">/api/health</Mono>, "检查 API 与数据库是否可用", "无"],
            [<Mono key="inbox">/api/tender/inbox</Mono>, "项目清单、筛选项和分页", "bucket、region、lot_type、q、page、page_size"],
            [<Mono key="detail">/api/tender/projects/{"{id}"}</Mono>, "单个项目的事实、事件和原公告", "id 使用清单返回的项目 ID"],
            [<Mono key="competitors">/api/tender/competitors</Mono>, "按公开中标记录观察供应商竞争", "q、sort、page、page_size"],
            [<Mono key="leads">/api/tender/leads</Mono>, "查看在途商机及排序", "region、lot_type、q、sort、page、page_size"],
            ...AGENT_PARTS.flatMap((a) => (a.api ? [{ group: a.api.group }, ...a.api.rows.map(([path, does, often]) => [<Mono key={path}>{path}</Mono>, does, often])] : [])),
          ]}
        />
      </Block>

      <Block title="示例">
        <CodeBlock className="mt-3" lang="bash" code={`# 当前在途项目\n${curl} '${inbox}'\n\n# 按地区与标的筛选\n${curl} '${base}/api/tender/inbox?bucket=procuring&region=山东&lot_type=追溯系统'\n\n# 用清单返回的 ID 查询详情\n${curl} '${detail}'`} />
        <p className="mt-3 text-[13px] leading-[1.75] text-ink-3">项目数据会随导入、核验和人工处置变化。调用方应控制频率，保存成功结果，并在重要事实场景回到原公告链接核验。</p>
      </Block>

      <Block title="出错了怎么办" id="agent-api-recovery">
        <dl className="grid grid-cols-[76px_minmax(0,1fr)] gap-x-3 gap-y-2.5">
          <dt className="mono text-[13px] text-ink">400</dt><dd>参数不符合接口约束，修正 bucket、分页或过滤条件。</dd>
          <dt className="mono text-[13px] text-ink">404</dt><dd>项目不存在或已不公开；不要猜测项目 ID。</dd>
          <dt className="mono text-[13px] text-ink">429</dt><dd>请求太密，按 Retry-After 等待，不要并发重试。</dd>
          <dt className="mono text-[13px] text-ink">5xx</dt><dd>服务暂时不可用，退避后重试，并保留上次成功结果。</dd>
        </dl>
        <p className="mt-4 text-[13px] text-ink-3">匿名调用不等于所有用途都获许可{POLICY.terms.notes?.api ? `：${POLICY.terms.notes.api}` : ""}，见 <Link viewTransition to="/terms" className={link}>{POLICY.terms.name}</Link>。</p>
      </Block>
      <div className="mt-4 flex items-center gap-2 text-[12px] text-ink-4"><CopyButton text={inbox} label="复制项目接口" /></div>
    </>
  );
}
