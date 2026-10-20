import { parseAsString } from "nuqs/server";

/** The agent's pending sign-in request, as the MCP server links to it. */
export const connectAgentParsers = {
  request: parseAsString,
};
