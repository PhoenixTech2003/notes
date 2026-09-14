import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { redirect } from "next/navigation";
import { fetchAuthQuery } from "./auth-server";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";

export async function currentUser() {
  "use cache: private";
  cacheLife({ stale: 30 });
  const user = await fetchAuthQuery(api.global.queries.getCurrentUser, {});
  if (!user) redirect("/sign-in");
  return { ...user, image: user.image ?? undefined };
}
async function tagWorkspace() {
  const user = await currentUser();
  cacheTag(`workspace:${user.id}`);
}
export async function recentItems() {
  "use cache: private";
  cacheLife({ stale: 30 });
  await tagWorkspace();
  return fetchAuthQuery(api.home.queries.recent, {});
}
export async function folderContents(
  folderId: string,
  foldersCursor: string | null,
  notesCursor: string | null,
) {
  "use cache: private";
  cacheLife({ stale: 30 });
  await tagWorkspace();
  return fetchAuthQuery(api.global.queries.contents, {
    folderId: folderId as Id<"folders">,
    foldersCursor,
    notesCursor,
  });
}
export async function noteDetails(id: string) {
  "use cache: private";
  cacheLife({ stale: 30 });
  await tagWorkspace();
  return fetchAuthQuery(api.note.queries.get, { id });
}
export async function searchItems(text: string) {
  "use cache: private";
  cacheLife({ stale: 30 });
  await tagWorkspace();
  return fetchAuthQuery(api.search.queries.search, {
    text: text.slice(0, 200),
  });
}
