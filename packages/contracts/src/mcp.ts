// The MCP tool names, from the site's prefix (site/site.ts): llms.txt, the agent page and the server
// list the same names. The built-in surface is deliberately limited to tender-radar reads.
import { SITE } from "@medinfo/site";

/** A tool's full name: the site's prefix, then what it does. */
export const mcpToolName = (tool: string): string => `${SITE.mcpPrefix}_${tool}`;

export const MCP_TOOL_NAMES = {
  tender_inbox: mcpToolName("get_tender_inbox"),
  tender_project: mcpToolName("get_tender_project"),
} as const;

/** The engine's tools, in the order the server lists them. */
export const MCP_TOOLS = Object.values(MCP_TOOL_NAMES).map((name) => ({ name }));
