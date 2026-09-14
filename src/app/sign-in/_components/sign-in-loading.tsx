import { delayedFadeIn } from "@/app/_components/loading-status";
import { Spinner } from "@/components/ui/spinner";

export function SignInLoading() {
  return (
    <main
      className={`flex min-h-svh flex-1 items-center justify-center bg-background ${delayedFadeIn}`}
    >
      <Spinner className="size-5 text-muted-foreground" />
    </main>
  );
}
