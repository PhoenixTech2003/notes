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
import type * as global_mutations from "../global/mutations.js";
import type * as global_queries from "../global/queries.js";
import type * as home_queries from "../home/queries.js";
import type * as http from "../http.js";
import type * as model from "../model.js";
import type * as note_actions from "../note/actions.js";
import type * as note_mutations from "../note/mutations.js";
import type * as note_queries from "../note/queries.js";
import type * as search_queries from "../search/queries.js";
import type * as validators from "../validators.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  "global/mutations": typeof global_mutations;
  "global/queries": typeof global_queries;
  "home/queries": typeof home_queries;
  http: typeof http;
  model: typeof model;
  "note/actions": typeof note_actions;
  "note/mutations": typeof note_mutations;
  "note/queries": typeof note_queries;
  "search/queries": typeof search_queries;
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
};
