import { Suspense } from "react";
import { SearchResults } from "./_components/search-results";
import { SearchSkeleton } from "./_components/search-skeleton";

export default function Page(props: PageProps<"/search">) {
  return (
    <Suspense fallback={<SearchSkeleton />}>
      <SearchResults searchParams={props.searchParams} />
    </Suspense>
  );
}
