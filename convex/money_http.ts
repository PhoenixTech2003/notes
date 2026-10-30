import { httpAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { secret, sha256 } from "./global/todo_link";

/**
 * The endpoints the Money app calls. Each carries the token Money received
 * when the user connected the two apps, except the exchange that issues it.
 */

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fail = (message: string, status = 400) => json({ error: message }, status);

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
}
async function ownerOf(ctx: ActionCtx, request: Request) {
  const token = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  return token ? ctx.runQuery(internal.global.money_link.ownerForToken, { tokenHash: await sha256(token) }) : null;
}

/** Money trades the one-time code for its token and hands over its own. */
export const exchange = httpAction(async (ctx, request) => {
  const body = await readBody(request);
  const { code, state, moneyToken } = body ?? {};
  if (typeof code !== "string" || typeof state !== "string" || typeof moneyToken !== "string" || moneyToken.length < 32)
    return fail("Send a code, its state and a Money token");
  const token = secret();
  const ok = await ctx.runMutation(internal.global.money_link.redeemCode, {
    codeHash: await sha256(code), state, tokenHash: await sha256(token), moneyToken,
  });
  return ok ? json({ token }) : fail("This code has expired or was already used", 401);
});

/** A note from Money, such as a month's review. */
export const note = httpAction(async (ctx, request) => {
  const ownerId = await ownerOf(ctx, request);
  if (!ownerId) return fail("Not connected", 401);
  const body = await readBody(request);
  if (typeof body?.title !== "string" || typeof body.html !== "string") return fail("Send a title and the note's HTML");
  try {
    const noteId = await ctx.runMutation(internal.global.money_link.createNote, {
      ownerId, title: body.title, html: body.html, folder: typeof body.folder === "string" && body.folder.trim() ? body.folder : "Money",
    });
    return json({ noteId });
  } catch {
    return fail("This note could not be saved");
  }
});

export const disconnect = httpAction(async (ctx, request) => {
  const ownerId = await ownerOf(ctx, request);
  if (ownerId) await ctx.runMutation(internal.global.money_link.forget, { ownerId });
  return json({ ok: true });
});
