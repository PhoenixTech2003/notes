import { loadWorkspaceParams } from "@/lib/search-params/workspace";
import { searchItems } from "@/lib/workspace-data";
import { SearchPage } from "./search-page";

export async function SearchResults({
  searchParams,
}: Pick<PageProps<"/search">, "searchParams">) {
  const { q } = await loadWorkspaceParams(searchParams);
  return <SearchPage items={await searchItems(q)} />;
}
