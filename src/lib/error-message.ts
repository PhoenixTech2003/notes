import { ConvexError } from "convex/values";

/** What went wrong, in the words the server chose when it said so. */
export function errorMessage(cause: unknown, fallback = "Please retry.") {
  if (cause instanceof ConvexError && typeof cause.data === "string") return cause.data;
  return cause instanceof Error && !cause.message.includes("Server Error") ? cause.message : fallback;
}
