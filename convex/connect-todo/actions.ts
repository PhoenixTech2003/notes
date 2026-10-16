import { ConvexError, v } from "convex/values";
import { action, env } from "../_generated/server";
import { internal } from "../_generated/api";
import { authComponent } from "../auth";
import { secret, sha256 } from "../global/todo_link";

/** Finishes connecting To-do with the code it sent the browser back with. */
export const finishTodoConnect = action({
  args: { code: v.string(), state: v.string() },
  returns: v.null(),
  handler: async (ctx, { code, state }) => {
    const user = await authComponent.getAuthUser(ctx);
    if (!env.TODO_API_URL) throw new ConvexError("Connecting to To-do is not set up yet");
    const started = await ctx.runMutation(internal.global.todo_link.consumeConnect, { ownerId: user._id, state });
    if (!started) throw new ConvexError("This connection expired or was started on another account. Connect again.");
    const notesToken = secret();
    const response = await fetch(new URL("/notes/exchange", env.TODO_API_URL), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, state, notesToken }),
    });
    const body: unknown = await response.json().catch(() => null);
    const token = body && typeof body === "object" && "token" in body && typeof body.token === "string" ? body.token : null;
    if (!response.ok || !token) throw new ConvexError("To-do did not accept this connection. Connect again.");
    await ctx.runMutation(internal.global.todo_link.saveLink, {
      ownerId: user._id, todoToken: token, notesTokenHash: await sha256(notesToken),
    });
    return null;
  },
});
