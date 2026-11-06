/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuth from "@convex-dev/better-auth/test";
import { expect, test } from "vitest";
import { api, components } from "./_generated/api";
import { authComponent } from "./auth";
import schema from "./schema";
const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const t = convexTest(schema, modules);
  betterAuth.register(t);
  async function user(email: string) {
    const now = Date.now();
    const record = await t.mutation(components.betterAuth.adapter.create, {
      input: { model: "user", data: { name: email, email, emailVerified: true, createdAt: now, updatedAt: now } },
    });
    const session = await t.mutation(components.betterAuth.adapter.create, {
      input: { model: "session", data: { userId: record._id, token: email, expiresAt: now + 86400000, createdAt: now, updatedAt: now } },
    });
    return t.withIdentity({ subject: record._id, sessionId: session._id });
  }
  return { t, user };
}

const rect = { page: 1, x: 10, y: 10, width: 100, height: 12 };

test("an uploaded template keeps its fields, only for its owner", async () => {
  const { t, user } = await setup();
  const owner = await user("owner@example.com");
  const other = await user("other@example.com");
  const ownerId = await owner.run((ctx) => authComponent.getAuthUser(ctx).then((u) => u._id));
  const pageSize = { width: 595, height: 842 };
  // convex-test keeps no content types, so the upload checks can't pass here.
  const { id, pdfId } = await t.run(async (ctx) => {
    const pdfId = await ctx.storage.store(new Blob(["%PDF-1.7"], { type: "application/pdf" }));
    const pageId = await ctx.storage.store(new Blob(["png"], { type: "image/png" }));
    const id = await ctx.db.insert("uploadedTemplates", {
      ownerId, name: "Lease", pdfId, pageSize, pages: [{ storageId: pageId, width: 1654, height: 2339 }], fields: [],
    });
    return { id, pdfId };
  });

  const name = { kind: "text" as const, id: "a", label: "Name", rect };
  const paid = { kind: "choice" as const, id: "b", label: "Paid", options: [{ value: "Yes", rect }, { value: "No", rect: { ...rect, x: 200 } }] };
  const fields = [name, paid];
  await owner.mutation(api.template_editor.mutations.saveUploadedTemplate, { id, name: "Lease", description: "Two-page lease", fields });
  const [saved] = await owner.query(api.global.queries.uploadedTemplates, {});
  expect(saved).toMatchObject({ id, name: "Lease", description: "Two-page lease", pageSize, fields });
  expect(await other.query(api.global.queries.uploadedTemplates, {})).toEqual([]);

  await expect(other.mutation(api.template_editor.mutations.saveUploadedTemplate, { id, name: "Mine", description: "", fields: [] }))
    .rejects.toThrow("Template not found");
  await expect(owner.mutation(api.template_editor.mutations.saveUploadedTemplate, { id, name: "Lease", description: "", fields: [{ ...name, rect: { ...rect, page: 2 } }] }))
    .rejects.toThrow("outside its page");
  await expect(owner.mutation(api.template_editor.mutations.saveUploadedTemplate, { id, name: "Lease", description: "", fields: [name, name] }))
    .rejects.toThrow("its own id");

  await expect(owner.mutation(api.template_editor.mutations.saveUploadedTemplate, { id, name: "Lease", description: "", fields: [{ ...name, color: "red" }] }))
    .rejects.toThrow("colour");
  await expect(owner.mutation(api.template_editor.mutations.saveUploadedTemplate, { id, name: "Lease", description: "", fields: [{ ...name, fontSize: 90 }] }))
    .rejects.toThrow("text size");
  await owner.mutation(api.template_editor.mutations.saveUploadedTemplate, { id, name: "Lease", description: "", fields: [{ ...name, color: "#b3261e", fontSize: 12 }] });
  expect((await owner.query(api.global.queries.uploadedTemplates, {}))[0].fields[0]).toMatchObject({ color: "#b3261e", fontSize: 12 });

  await owner.mutation(api.template_editor.mutations.deleteUploadedTemplate, { id });
  expect(await owner.query(api.global.queries.uploadedTemplates, {})).toEqual([]);
  expect(await t.run((ctx) => ctx.storage.getUrl(pdfId))).toBeNull();
});

test("an upload must be a PDF", async () => {
  const { t, user } = await setup();
  const owner = await user("owner@example.com");
  const fileId = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "text/plain" })));
  await expect(owner.mutation(api.global.mutations.createUploadedTemplate, {
    name: "Note", pdfId: fileId, pageSize: { width: 595, height: 842 }, pages: [{ storageId: fileId, width: 1, height: 1 }],
  })).rejects.toThrow("Use a PDF");
});
