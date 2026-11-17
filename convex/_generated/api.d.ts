/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as connect_money_actions from "../connect_money/actions.js";
import type * as connect_todo_actions from "../connect_todo/actions.js";
import type * as global_actions from "../global/actions.js";
import type * as global_agent_body from "../global/agent_body.js";
import type * as global_agent_diagram from "../global/agent_diagram.js";
import type * as global_agent_edits from "../global/agent_edits.js";
import type * as global_agent_tools from "../global/agent_tools.js";
import type * as global_diagram_store from "../global/diagram_store.js";
import type * as global_migrations from "../global/migrations.js";
import type * as global_money_link from "../global/money_link.js";
import type * as global_mutations from "../global/mutations.js";
import type * as global_queries from "../global/queries.js";
import type * as global_sync_model from "../global/sync_model.js";
import type * as global_todo_calendar from "../global/todo_calendar.js";
import type * as global_todo_link from "../global/todo_link.js";
import type * as global_uploaded_templates from "../global/uploaded_templates.js";
import type * as http from "../http.js";
import type * as mcp from "../mcp.js";
import type * as model from "../model.js";
import type * as money_http from "../money_http.js";
import type * as note_actions from "../note/actions.js";
import type * as note_mutations from "../note/mutations.js";
import type * as note_queries from "../note/queries.js";
import type * as template_editor_mutations from "../template_editor/mutations.js";
import type * as todo_http from "../todo_http.js";
import type * as validators from "../validators.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  "connect_money/actions": typeof connect_money_actions;
  "connect_todo/actions": typeof connect_todo_actions;
  "global/actions": typeof global_actions;
  "global/agent_body": typeof global_agent_body;
  "global/agent_diagram": typeof global_agent_diagram;
  "global/agent_edits": typeof global_agent_edits;
  "global/agent_tools": typeof global_agent_tools;
  "global/diagram_store": typeof global_diagram_store;
  "global/migrations": typeof global_migrations;
  "global/money_link": typeof global_money_link;
  "global/mutations": typeof global_mutations;
  "global/queries": typeof global_queries;
  "global/sync_model": typeof global_sync_model;
  "global/todo_calendar": typeof global_todo_calendar;
  "global/todo_link": typeof global_todo_link;
  "global/uploaded_templates": typeof global_uploaded_templates;
  http: typeof http;
  mcp: typeof mcp;
  model: typeof model;
  money_http: typeof money_http;
  "note/actions": typeof note_actions;
  "note/mutations": typeof note_mutations;
  "note/queries": typeof note_queries;
  "template_editor/mutations": typeof template_editor_mutations;
  todo_http: typeof todo_http;
  validators: typeof validators;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
  mcp: import("@convex-dev/mcp/_generated/component.js").ComponentApi<"mcp">;
};
