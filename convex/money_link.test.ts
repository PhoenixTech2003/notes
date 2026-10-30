/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
const modules = import.meta.glob("./**/*.ts");

describe("Money link", () => {
  test("a code is redeemed once", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.global.money_link.storeConnect, { ownerId: "user-a", state: "state-0123456789abcdef", codeHash: "code" });
    const args = { codeHash: "code", state: "state-0123456789abcdef", tokenHash: "token", moneyToken: "m".repeat(40) };
    expect(await t.mutation(internal.global.money_link.redeemCode, args)).toBe(true);
    expect(await t.mutation(internal.global.money_link.redeemCode, args)).toBe(false);
    expect(await t.query(internal.global.money_link.ownerForToken, { tokenHash: "token" })).toBe("user-a");
  });

  test("notes from Money land in one Money folder, with only simple tags", async () => {
    const t = convexTest(schema, modules);
    const create = (title: string) => t.mutation(internal.global.money_link.createNote, {
      ownerId: "user-a", title, folder: "Money", html: '<h2>Where it went</h2><p>Groceries: MK 32,000</p><script>alert(1)</script><img src="x">',
    });
    const first = await create("Money review: October 2026");
    await create("Money review: November 2026");
    await t.run(async (ctx) => {
      const folders = await ctx.db.query("folders").collect();
      expect(folders.map(folder => folder.name)).toEqual(["Money"]);
      const body = await ctx.db.query("noteContents").withIndex("by_noteId", q => q.eq("noteId", first as Id<"notes">)).unique();
      expect(body?.content).toBe("<h2>Where it went</h2><p>Groceries: MK 32,000</p>alert(1)");
    });
  });
});
