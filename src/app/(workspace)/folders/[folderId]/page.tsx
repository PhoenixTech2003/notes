import { FolderPage } from "./_components/folder-page";
import { folderContents } from "@/lib/workspace-data";
import { loadWorkspaceParams } from "@/lib/search-params/workspace";
export default async function Page({
  params,
  searchParams,
}: PageProps<"/folders/[folderId]">) {
  const [{ folderId }, { foldersCursor, notesCursor }] = await Promise.all([
    params,
    loadWorkspaceParams(searchParams),
  ]);
  return (
    <FolderPage
      data={await folderContents(folderId, foldersCursor, notesCursor)}
    />
  );
}
