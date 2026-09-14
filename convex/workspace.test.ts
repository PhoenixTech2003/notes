/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import betterAuth from "@convex-dev/better-auth/test";
import { describe, expect, test, vi } from "vitest";
import { api, components } from "./_generated/api";
import schema from "./schema";
const modules = import.meta.glob("./**/*.ts");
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
    return t.withIdentity({ subject: record._id, sessionId: session._id });
  }
  return {
    t,
    alice: await user("alice@test.invalid"),
    bob: await user("bob@test.invalid"),
  };
}
describe("workspace", () => {
  test("moves notes without changing their contents or edit revision, and moves whole folder trees", async () => {
    const { alice } = await setup();
    const root = await alice.mutation(api.global.mutations.createFolder, {
      name: "Root",
      parentId: null,
    });
    const destination = await alice.mutation(
      api.global.mutations.createFolder,
      { name: "Destination", parentId: null },
    );
    const child = await alice.mutation(api.global.mutations.createFolder, {
      name: "Child",
      parentId: root,
    });
    const id = await alice.mutation(api.global.mutations.createNote, {
      folderId: child,
    });
    await alice.mutation(api.global.mutations.updateNote, {
      id,
      title: "Keep me",
      content: "<p>Original</p>",
    });
    await alice.mutation(api.global.mutations.moveFolder, {
      id: root,
      parentId: destination,
    });
    expect(
      (await alice.query(api.note.queries.get, { id }))?.trail.map((f) => f.id),
    ).toEqual([destination, root, child]);
    await alice.mutation(api.global.mutations.moveNote, {
      id,
      folderId: destination,
    });
    expect(await alice.query(api.note.queries.get, { id })).toMatchObject({
      note: { folderId: destination, title: "Keep me", revision: 1 },
      content: "<p>Original</p>",
    });
    const contents = (folderId: typeof root) =>
      alice.query(api.global.queries.contents, {
        folderId,
        foldersCursor: null,
        notesCursor: null,
      });
    expect((await contents(child)).notes).toEqual([]);
    expect((await contents(destination)).notes.map((n) => n.id)).toEqual([id]);
    await alice.mutation(api.global.mutations.updateNote, {
      id,
      content: "<p>Still editable</p>",
      expectedRevision: 1,
    });
    await alice.mutation(api.global.mutations.moveFolder, {
      id: root,
      parentId: null,
    });
    expect((await contents(root)).trail.map((f) => f.id)).toEqual([root]);
    expect((await contents(root)).folders.map((f) => f.id)).toEqual([child]);
  });
  test("rejects moves across owners, into cycles, and into deleted trees", async () => {
    const { t, alice, bob } = await setup();
    const root = await alice.mutation(api.global.mutations.createFolder, {
      name: "Root",
      parentId: null,
    });
    const child = await alice.mutation(api.global.mutations.createFolder, {
      name: "Child",
      parentId: root,
    });
    const foreign = await bob.mutation(api.global.mutations.createFolder, {
      name: "Private",
      parentId: null,
    });
    const id = await alice.mutation(api.global.mutations.createNote, {
      folderId: root,
    });
    for (const parentId of [root, child]) {
      await expect(
        alice.mutation(api.global.mutations.moveFolder, { id: root, parentId }),
      ).rejects.toThrow("descendants");
    }
    await expect(
      t.mutation(api.global.mutations.moveFolder, { id: root, parentId: null }),
    ).rejects.toThrow();
    await expect(
      t.mutation(api.global.mutations.moveNote, { id, folderId: child }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.global.mutations.moveFolder, {
        id: root,
        parentId: foreign,
      }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.global.mutations.moveNote, { id, folderId: foreign }),
    ).rejects.toThrow();
    await expect(
      alice.mutation(api.global.mutations.moveFolder, {
        id: root,
        parentId: foreign,
      }),
    ).rejects.toThrow();
    await expect(
      alice.mutation(api.global.mutations.moveNote, { id, folderId: foreign }),
    ).rejects.toThrow();
    await t.run((ctx) => ctx.db.patch("folders", child, { deleting: true }));
    await expect(
      alice.mutation(api.global.mutations.moveNote, { id, folderId: child }),
    ).rejects.toThrow();
    await expect(
      alice.mutation(api.global.mutations.moveFolder, {
        id: root,
        parentId: child,
      }),
    ).rejects.toThrow();
    await expect(
      alice.mutation(api.global.mutations.moveFolder, {
        id: child,
        parentId: null,
      }),
    ).rejects.toThrow();
    await t.run((ctx) => ctx.db.patch("folders", root, { deleting: true }));
    await expect(
      alice.mutation(api.global.mutations.moveNote, { id, folderId: foreign }),
    ).rejects.toThrow();
  });
  test("enforces nesting limits for the entire moved subtree", async () => {
    const { alice } = await setup();
    let parentId = await alice.mutation(api.global.mutations.createFolder, {
      name: "Level 1",
      parentId: null,
    });
    for (let level = 2; level <= 30; level++) {
      parentId = await alice.mutation(api.global.mutations.createFolder, {
        name: `Level ${level}`,
        parentId,
      });
    }
    const root = await alice.mutation(api.global.mutations.createFolder, {
      name: "Moved",
      parentId: null,
    });
    const child = await alice.mutation(api.global.mutations.createFolder, {
      name: "Child",
      parentId: root,
    });
    const leaf = await alice.mutation(api.global.mutations.createFolder, {
      name: "Leaf",
      parentId: child,
    });
    await expect(
      alice.mutation(api.global.mutations.moveFolder, { id: root, parentId }),
    ).rejects.toThrow("32 levels");
    await alice.mutation(api.global.mutations.moveFolder, {
      id: child,
      parentId,
    });
    const listing = await alice.query(api.global.queries.contents, {
      folderId: leaf,
      foldersCursor: null,
      notesCursor: null,
    });
    expect(listing.trail).toHaveLength(32);
    await expect(
      alice.mutation(api.global.mutations.moveFolder, {
        id: root,
        parentId: leaf,
      }),
    ).rejects.toThrow("32 levels");
  });

  test("persists note edits, searches text, and excludes bodies from list results", async () => {
    const { alice } = await setup();
    const folderId = await alice.mutation(api.global.mutations.createFolder, {
      name: "Projects",
      parentId: null,
    });
    const id = await alice.mutation(api.global.mutations.createNote, {
      folderId,
    });
    await alice.mutation(api.global.mutations.updateNote, {
      id,
      title: "Launch",
      content: "<p>Chambo planning</p>",
      expectedRevision: 0,
    });
    expect((await alice.query(api.note.queries.get, { id }))?.content).toBe(
      "<p>Chambo planning</p>",
    );
    const listing = await alice.query(api.global.queries.contents, {
      folderId,
      foldersCursor: null,
      notesCursor: null,
    });
    expect(listing.notes[0]).toMatchObject({
      title: "Launch",
      excerpt: "Chambo planning",
      revision: 1,
    });
    expect(listing.notes[0]).not.toHaveProperty("content");
    expect(
      await alice.query(api.search.queries.search, { text: "Chambo" }),
    ).toHaveLength(1);
    await expect(
      alice.mutation(api.global.mutations.updateNote, {
        id,
        content: "stale",
        expectedRevision: 0,
      }),
    ).rejects.toThrow("changed elsewhere");
  });
  test("rejects anonymous access and all cross-user reads and writes", async () => {
    const { t, alice, bob } = await setup();
    const folderId = await alice.mutation(api.global.mutations.createFolder, {
      name: "Private",
      parentId: null,
    });
    const id = await alice.mutation(api.global.mutations.createNote, {
      folderId,
    });
    await expect(t.query(api.home.queries.recent, {})).rejects.toThrow();
    expect(await bob.query(api.note.queries.get, { id })).toBeNull();
    expect(await bob.query(api.home.queries.recent, {})).toEqual([]);
    expect(
      await bob.query(api.search.queries.search, { text: "Private" }),
    ).toEqual([]);
    await expect(
      bob.query(api.global.queries.contents, {
        folderId,
        foldersCursor: null,
        notesCursor: null,
      }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.global.mutations.createNote, { folderId }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.global.mutations.createFolder, {
        name: "Intruder",
        parentId: folderId,
      }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.global.mutations.renameFolder, {
        id: folderId,
        name: "Changed",
      }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.global.mutations.deleteFolder, { id: folderId }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.global.mutations.updateNote, { id, title: "Changed" }),
    ).rejects.toThrow();
    await expect(
      bob.mutation(api.global.mutations.deleteNote, { id }),
    ).rejects.toThrow();
    await expect(
      bob.action(api.note.actions.uploadImage, {
        noteId: id,
        contentType: "image/png",
        bytes: new ArrayBuffer(1),
      }),
    ).rejects.toThrow();
  });
  test("paginates folders and notes independently", async () => {
    const { alice } = await setup();
    const folderId = await alice.mutation(api.global.mutations.createFolder, {
      name: "Parent",
      parentId: null,
    });
    for (let i = 0; i < 35; i++) {
      await alice.mutation(api.global.mutations.createFolder, {
        name: `Folder ${i}`,
        parentId: folderId,
      });
      await alice.mutation(api.global.mutations.createNote, { folderId });
    }
    const first = await alice.query(api.global.queries.contents, {
      folderId,
      foldersCursor: null,
      notesCursor: null,
    });
    expect(first.folders).toHaveLength(30);
    expect(first.notes).toHaveLength(30);
    const next = await alice.query(api.global.queries.contents, {
      folderId,
      foldersCursor: first.foldersCursor,
      notesCursor: first.notesCursor,
    });
    expect(next.folders).toHaveLength(5);
    expect(next.notes).toHaveLength(5);
    expect(next.foldersCursor).toBeNull();
    expect(next.notesCursor).toBeNull();
    expect(new Set([...first.notes, ...next.notes].map((n) => n.id)).size).toBe(
      35,
    );
  });
  test("hides a deleted tree immediately and removes it in bounded jobs", async () => {
    vi.useFakeTimers();
    try {
      const { t, alice } = await setup();
      const root = await alice.mutation(api.global.mutations.createFolder, {
        name: "Root",
        parentId: null,
      });
      const nested = await alice.mutation(api.global.mutations.createFolder, {
        name: "Child",
        parentId: root,
      });
      const id = await alice.mutation(api.global.mutations.createNote, {
        folderId: nested,
      });
      await alice.mutation(api.global.mutations.deleteFolder, { id: root });
      expect(await alice.query(api.note.queries.get, { id })).toBeNull();
      await expect(
        alice.mutation(api.global.mutations.createNote, { folderId: nested }),
      ).rejects.toThrow();
      await t.finishAllScheduledFunctions(() => vi.runAllTimers());
      expect(await t.run((ctx) => ctx.db.get("folders", root))).toBeNull();
      expect(await t.run((ctx) => ctx.db.get("folders", nested))).toBeNull();
      expect(await t.run((ctx) => ctx.db.get("notes", id))).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
  test("stores images outside the note and cleans them up on deletion", async () => {
    vi.useFakeTimers();
    try {
      const { t, alice } = await setup();
      const folderId = await alice.mutation(api.global.mutations.createFolder, {
        name: "Images",
        parentId: null,
      });
      const id = await alice.mutation(api.global.mutations.createNote, {
        folderId,
      });
      const imageId = await alice.action(api.note.actions.uploadImage, {
        noteId: id,
        bytes: new Uint8Array([137, 80, 78, 71]).buffer,
        contentType: "image/png",
      });
      expect(
        await alice.query(api.note.queries.image, { id: imageId }),
      ).toContain("https://");
      const attachments = await t.run((ctx) =>
        ctx.db
          .query("attachments")
          .withIndex("by_noteId", (q) => q.eq("noteId", id))
          .take(10),
      );
      expect(attachments).toHaveLength(1);
      await alice.mutation(api.global.mutations.deleteNote, { id });
      await t.finishAllScheduledFunctions(() => vi.runAllTimers());
      expect(
        await t.run((ctx) => ctx.storage.get(attachments[0].storageId)),
      ).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
