/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuth from "@convex-dev/better-auth/test";
import type { Infer } from "convex/values";
import { describe, expect, test, vi } from "vitest";
import { api, components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import type { noteWrite, syncFolder, syncNote } from "./global/sync_model";
import schema from "./schema";
const modules = import.meta.glob("./**/*.ts");
type Folder = Infer<typeof syncFolder>;
type Note = Infer<typeof syncNote>;
type NoteWrite = Infer<typeof noteWrite>;

async function setup() {
  const t = convexTest(schema, modules);
  betterAuth.register(t);
  async function user(email: string) {
    const now = Date.now();
    const record = await t.mutation(components.betterAuth.adapter.create, {
      input: {
        model: "user",
        data: {
          name: email,
          email,
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
        },
      },
    });
    const session = await t.mutation(components.betterAuth.adapter.create, {
      input: {
        model: "session",
        data: {
          userId: record._id,
          token: email,
          expiresAt: now + 86400000,
          createdAt: now,
          updatedAt: now,
        },
      },
    });
    const client = t.withIdentity({
      subject: record._id,
      sessionId: session._id,
    });
    // Metadata writes use an idempotency key; editor content uses its own transport.
    return Object.assign(client, {
      folder: (changes: Partial<Folder> = {}) =>
        client.mutation(api.global.mutations.syncFolderWrite, {
          record: {
            id: crypto.randomUUID(),
            remoteId: "",
            name: "Folder",
            parentId: null,
            createdAt: 0,
            updatedAt: 0,
            deleted: false,
            ...changes,
            writeId: crypto.randomUUID(),
          },
        }),
      note: (changes: Partial<Note> & Pick<Note, "folderId">) =>
        client.mutation(api.global.mutations.syncNoteWrite, {
          record: {
            id: changes.id ?? crypto.randomUUID(),
            title: changes.title ?? "",
            folderId: changes.folderId,
            deleted: changes.deleted ?? false,
            ...(changes.templateKey ? { templateKey: changes.templateKey } : {}),
            ...(Object.keys(changes.templateValues ?? {}).length
              ? { templateValues: changes.templateValues }
              : {}),
            writeId: crypto.randomUUID(),
          },
        }),
      async changes(since = 0) {
        const page = { paginationOpts: { numItems: 100, cursor: null }, since };
        return {
          folders: (await client.query(api.global.queries.syncFolders, page))
            .page,
          notes: (await client.query(api.global.queries.syncNotes, page)).page,
        };
      },
    });
  }
  return {
    t,
    alice: await user("alice@test.invalid"),
    bob: await user("bob@test.invalid"),
  };
}

describe("workspace sync", () => {
  test("creates records under client IDs and replays writes idempotently", async () => {
    const { alice } = await setup();
    const root = await alice.folder({ name: "Root" });
    expect(root.remoteId).not.toBe("");
    const note = await alice.note({
      folderId: root.id,
      title: "Hello",
    });
    expect(note).toMatchObject({
      folderId: root.id,
      revision: 1,
      excerpt: "",
    });
    const replay = { id: note.id, writeId: note.writeId, title: "Ignored" };
    expect(
      await alice.mutation(api.global.mutations.syncNoteWrite, {
        record: replay,
      }),
    ).toMatchObject({ title: "Hello", revision: 1 });
    const { folders, notes } = await alice.changes();
    expect(folders.map((f) => f.id)).toEqual([root.id]);
    expect(notes).toEqual([note]);
  });

  test("moves notes without changing their revision, and moves folder trees", async () => {
    const { alice } = await setup();
    const root = await alice.folder({ name: "Root" });
    const destination = await alice.folder({ name: "Destination" });
    const child = await alice.folder({ name: "Child", parentId: root.id });
    const note = await alice.note({
      folderId: child.id,
      title: "Keep me",
      content: "",
    });
    const moved = await alice.folder({ ...root, parentId: destination.id });
    expect(moved.parentId).toBe(destination.id);
    const movedNote = await alice.note({ ...note, folderId: destination.id });
    expect(movedNote).toMatchObject({
      folderId: destination.id,
      title: "Keep me",
      content: "",
      revision: 1,
    });
    expect(
      await alice.note({ ...movedNote, title: "Still editable" }),
    ).toMatchObject({ revision: 2 });
  });

  test("rejects cycles, cross-owner writes, and anonymous access", async () => {
    const { t, alice, bob } = await setup();
    const root = await alice.folder({ name: "Root" });
    const child = await alice.folder({ name: "Child", parentId: root.id });
    const note = await alice.note({ folderId: root.id });
    for (const parentId of [root.id, child.id]) {
      await expect(alice.folder({ ...root, parentId })).rejects.toThrow(
        "descendants",
      );
    }
    const foreign = await bob.folder({ name: "Private" });
    await expect(alice.note({ ...note, folderId: foreign.id })).rejects.toThrow(
      "not synced",
    );
    await expect(
      alice.folder({ ...root, parentId: foreign.id }),
    ).rejects.toThrow("not synced");
    // Neither client IDs nor Convex IDs reach another owner's records.
    await expect(bob.folder({ ...root, name: "Changed" })).resolves.toMatchObject(
      { remoteId: expect.not.stringMatching(root.remoteId) },
    );
    await expect(bob.folder({ ...root, id: root.remoteId })).rejects.toThrow(
      "Folder not found",
    );
    await expect(bob.note({ ...note, id: note.remoteId, folderId: foreign.id })).rejects.toThrow(
      "Note not found",
    );
    expect((await bob.changes()).notes).toEqual([]);
    await expect(
      t.query(api.global.queries.syncNotes, {
        since: 0,
        paginationOpts: { numItems: 10, cursor: null },
      }),
    ).rejects.toThrow();
    expect(await t.query(api.global.queries.syncHead, {})).toBeNull();
    await expect(
      bob.action(api.note.actions.uploadImage, {
        noteId: note.remoteId as Id<"notes">,
        contentType: "image/png",
        bytes: new ArrayBuffer(1),
      }),
    ).rejects.toThrow();
  });

  test("enforces nesting limits for the entire moved subtree", async () => {
    const { alice } = await setup();
    let parent = await alice.folder({ name: "Level 1" });
    for (let level = 2; level <= 30; level++)
      parent = await alice.folder({ name: `Level ${level}`, parentId: parent.id });
    const root = await alice.folder({ name: "Moved" });
    const child = await alice.folder({ name: "Child", parentId: root.id });
    const leaf = await alice.folder({ name: "Leaf", parentId: child.id });
    await expect(alice.folder({ ...root, parentId: parent.id })).rejects.toThrow(
      "32 levels",
    );
    await alice.folder({ ...child, parentId: parent.id });
    await expect(alice.folder({ ...root, parentId: leaf.id })).rejects.toThrow(
      "32 levels",
    );
    await expect(alice.folder({ parentId: leaf.id })).rejects.toThrow(
      "32 levels",
    );
  });

  test("metadata patches preserve independent edits and deduplicate delayed retries", async () => {
    const { alice } = await setup();
    const folder = await alice.folder();
    const destination = await alice.folder({ name: "Destination" });
    const note = await alice.note({ folderId: folder.id, title: "Original" });
    const rename = { id: note.id, title: "Renamed", writeId: crypto.randomUUID() };
    await alice.mutation(api.global.mutations.syncNoteWrite, { record: rename });
    const moved = await alice.mutation(api.global.mutations.syncNoteWrite, { record: {
      id: note.id, folderId: destination.id, writeId: crypto.randomUUID(),
    } });
    expect(moved).toMatchObject({ title: "Renamed", folderId: destination.id });
    await alice.note({ ...moved, title: "Newest" });
    expect(await alice.mutation(api.global.mutations.syncNoteWrite, { record: rename })).toMatchObject({ title: "Newest", folderId: destination.id });
    await expect(alice.note({ ...moved, title: "x".repeat(201) })).rejects.toThrow("200 characters");
    await alice.mutation(api.global.mutations.syncFolderWrite, { record: { id: folder.id, name: "New name", writeId: crypto.randomUUID() } });
    expect(await alice.mutation(api.global.mutations.syncFolderWrite, { record: { id: folder.id, parentId: destination.id, writeId: crypto.randomUUID() } })).toMatchObject({ name: "New name", parentId: destination.id });
  });

  test("merges template answers per field and keeps them searchable", async () => {
    const { alice } = await setup();
    const folder = await alice.folder();
    const write = (record: Omit<NoteWrite, "writeId">) =>
      alice.mutation(api.global.mutations.syncNoteWrite, {
        record: { writeId: crypto.randomUUID(), ...record },
      });
    const form = await alice.note({
      folderId: folder.id,
      title: "Unit Trust Selling Form",
      templateKey: "omut-selling-form",
      templateValues: { surname: "Chilembwe" },
    });
    expect(form).toMatchObject({
      templateKey: "omut-selling-form",
      templateValues: { surname: "Chilembwe" },
    });

    // Two devices fill different fields; neither answer overwrites the other.
    await write({ id: form.id, templateValues: { firstNames: "Chiyembekezo" } });
    const merged = await write({
      id: form.id,
      templateValues: { fundName: "Balanced Fund" },
    });
    expect(merged.templateValues).toEqual({
      surname: "Chilembwe",
      firstNames: "Chiyembekezo",
      fundName: "Balanced Fund",
    });
    // Answers are the form's body: they drive its excerpt and search text.
    expect(merged.excerpt).toContain("Balanced Fund");
    expect(merged.searchText).toContain("Unit Trust Selling Form");
    expect(merged.searchText).toContain("Chiyembekezo");

    // A move leaves answers and revision alone, as it does for note bodies.
    const destination = await alice.folder({ name: "Filed" });
    const moved = await write({ id: form.id, folderId: destination.id });
    expect(moved.templateValues).toEqual(merged.templateValues);
    expect(moved.revision).toBe(merged.revision);

    // An empty value clears its own field and leaves the rest untouched.
    const cleared = await write({
      id: form.id,
      templateValues: { firstNames: "" },
    });
    expect(cleared.templateValues).toEqual({
      surname: "Chilembwe",
      fundName: "Balanced Fund",
    });
    expect(cleared.searchText).not.toContain("Chiyembekezo");

    // Box counts and signature images are stored, but are not searchable text.
    const signed = await write({
      id: form.id,
      templateValues: { "surname:cells": "40", signature1: "data:image/png;base64,AAAA" },
    });
    expect(signed.templateValues).toMatchObject({ "surname:cells": "40", signature1: "data:image/png;base64,AAAA" });
    expect(signed.searchText).not.toContain("data:image");
    expect(signed.searchText).not.toContain("40");
  });

  test("pulls only rows changed since the last sync", async () => {
    vi.useFakeTimers();
    try {
      const { alice } = await setup();
      vi.setSystemTime(1_000);
      const folder = await alice.folder({ name: "Old" });
      const old = await alice.note({ folderId: folder.id, title: "Old" });
      vi.setSystemTime(5_000);
      const fresh = await alice.note({ folderId: folder.id, title: "New" });
      expect(await alice.query(api.global.queries.syncHead, {})).toBe(5_000);
      const changes = await alice.changes(5_000);
      expect(changes.folders).toEqual([]);
      expect(changes.notes.map((n) => n.id)).toEqual([fresh.id]);
      expect((await alice.changes()).notes.map((n) => n.id)).toEqual([
        old.id,
        fresh.id,
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  test("tombstones a deleted tree in bounded jobs and never resurrects it", async () => {
    vi.useFakeTimers();
    try {
      const { t, alice } = await setup();
      const root = await alice.folder({ name: "Root" });
      const nested = await alice.folder({ name: "Child", parentId: root.id });
      const note = await alice.note({ folderId: nested.id, content: "<p>x</p>" });
      expect(await alice.folder({ ...root, deleted: true })).toMatchObject({
        deleted: true,
      });
      await t.finishAllScheduledFunctions(() => vi.runAllTimers());
      const { folders, notes } = await alice.changes();
      expect(folders.every((f) => f.deleted)).toBe(true);
      expect(notes).toEqual([
        expect.objectContaining({ id: note.id, deleted: true, content: "" }),
      ]);
      // Delayed writes from another device resolve to the tombstones.
      expect(await alice.folder({ ...root, name: "Renamed" })).toMatchObject({
        deleted: true,
        name: "Root",
      });
      expect(await alice.note({ ...note, title: "Edited" })).toMatchObject({
        deleted: true,
      });
      expect(
        await alice.note({ folderId: nested.id, title: "Created offline" }),
      ).toMatchObject({ deleted: true });
      expect(
        await alice.folder({ parentId: nested.id, name: "Created offline" }),
      ).toMatchObject({ deleted: true });
    } finally {
      vi.useRealTimers();
    }
  });

  test("stores images outside the note and cleans them up on deletion", async () => {
    vi.useFakeTimers();
    try {
      const { t, alice } = await setup();
      const folder = await alice.folder({ name: "Images" });
      const note = await alice.note({ folderId: folder.id });
      const noteId = note.remoteId as Id<"notes">;
      const imageId = await alice.action(api.note.actions.uploadImage, {
        noteId,
        bytes: new Uint8Array([137, 80, 78, 71]).buffer,
        contentType: "image/png",
      });
      expect(
        await alice.query(api.note.queries.image, { id: imageId }),
      ).toContain("https://");
      const attachments = await t.run((ctx) =>
        ctx.db
          .query("attachments")
          .withIndex("by_noteId", (q) => q.eq("noteId", noteId))
          .take(10),
      );
      expect(attachments).toHaveLength(1);
      await alice.note({ ...note, deleted: true });
      await t.finishAllScheduledFunctions(() => vi.runAllTimers());
      expect(
        await t.run((ctx) => ctx.storage.get(attachments[0].storageId)),
      ).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
