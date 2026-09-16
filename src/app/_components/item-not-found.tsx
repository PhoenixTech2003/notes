import { WorkspaceLink as Link } from "@/state/navigation";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { WorkspaceHeader } from "./workspace-header";

export function ItemNotFound({ kind }: { kind: "folder" | "note" }) {
  return (
    <>
      <WorkspaceHeader trail={[]} />
      <Empty>
        <EmptyHeader>
          <EmptyTitle>This {kind} doesn’t exist</EmptyTitle>
          <EmptyDescription>
            It may have been deleted, or the link is wrong.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" nativeButton={false} render={<Link href="/" />}>
            Go home
          </Button>
        </EmptyContent>
      </Empty>
    </>
  );
}
