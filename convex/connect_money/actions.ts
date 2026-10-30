import { ConvexError, v } from "convex/values";
import { action, env } from "../_generated/server";
import { internal } from "../_generated/api";
import { authComponent } from "../auth";
import { secret, sha256 } from "../global/todo_link";

/**
 * Approves Money's request to connect: Notes issues a one-time code and sends
 * the browser back to Money, which trades the code for its token.
 */
export const approveMoneyConnect = action({
  args: { state: v.string() },
  returns: v.string(),
  handler: async (ctx, { state }) => {
    const user = await authComponent.getAuthUser(ctx);
    if (!env.MONEY_APP_URL) throw new ConvexError("Connecting to Money is not set up yet");
    if (!/^[\w-]{16,128}$/.test(state)) throw new ConvexError("This connection link is broken. Start again from Money.");
    const code = secret();
    await ctx.runMutation(internal.global.money_link.storeConnect, { ownerId: user._id, state, codeHash: await sha256(code) });
    const url = new URL("/connect/notes", env.MONEY_APP_URL);
    url.searchParams.set("code", code);
    url.searchParams.set("state", state);
    return url.toString();
  },
});

export const disconnectMoney = action({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const user = await authComponent.getAuthUser(ctx);
    const token = await ctx.runQuery(internal.global.money_link.moneyToken, { ownerId: user._id });
    // Money forgets its side too; a failure there still disconnects here.
    if (token && env.MONEY_API_URL)
      await fetch(new URL("/link/disconnect", env.MONEY_API_URL), {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: "{}",
      }).catch(() => null);
    await ctx.runMutation(internal.global.money_link.forget, { ownerId: user._id });
    return null;
  },
});
