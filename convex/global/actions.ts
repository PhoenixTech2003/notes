import { ConvexError, v } from "convex/values";
import { action, env } from "../_generated/server";
import { internal } from "../_generated/api";
import { authComponent } from "../auth";
import { callTodo, secret } from "./todo_link";

/** Starts connecting To-do: the browser goes to To-do to approve it. */
export const startTodoConnect = action({
  args: {},
  returns: v.string(),
  handler: async (ctx) => {
    const user = await authComponent.getAuthUser(ctx);
    if (!env.TODO_APP_URL || !env.TODO_API_URL) throw new ConvexError("Connecting to To-do is not set up yet");
    const state = secret();
    await ctx.runMutation(internal.global.todo_link.storeConnect, { ownerId: user._id, state });
    const url = new URL("/connect", env.TODO_APP_URL);
    url.searchParams.set("state", state);
    return url.toString();
  },
});

export const disconnectTodo = action({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const user = await authComponent.getAuthUser(ctx);
    // To-do forgets its side too; a failure there still disconnects here.
    await callTodo(ctx, user._id, "/notes/disconnect", {}).catch(() => null);
    await ctx.runMutation(internal.global.todo_link.forgetLink, { ownerId: user._id });
    return null;
  },
});
