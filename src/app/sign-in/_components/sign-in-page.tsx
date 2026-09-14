import { CheckIcon, ChevronRightIcon, FolderIcon } from "lucide-react";
import { AppIcon } from "@/app/_components/app-icon";
import { ThemeToggle } from "@/app/_components/theme-toggle";
import { GoogleSignInButton } from "./google-sign-in-button";

export function SignInPage() {
  return (
    <main className="relative grid min-h-svh flex-1 bg-background lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <ThemeToggle className="absolute top-6 right-6 z-10 sm:top-8 sm:right-8" />

      <section className="flex flex-col px-6 py-6 sm:px-10 sm:py-8 lg:px-16">
        <p className="flex items-center gap-2 text-[0.9375rem] font-semibold tracking-tight">
          <AppIcon />
          Notes
        </p>

        <div className="my-auto w-full max-w-md py-16">
          <h1 className="font-serif text-4xl leading-[1.1] font-medium tracking-tight text-balance sm:text-5xl">
            Somewhere to keep what you’re thinking.
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground">
            Put notes in folders, folders inside folders, and find everything
            where you left it.
          </p>
          <GoogleSignInButton className="mt-10" />
          <p className="mt-4 text-sm text-muted-foreground">
            No new password. Sign in with your Google account.
          </p>
        </div>
      </section>

      <NotePreview />
    </main>
  );
}

function NotePreview() {
  return (
    <aside
      aria-hidden="true"
      className="hidden items-center justify-center overflow-hidden border-l bg-sidebar bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:22px_22px] p-16 lg:flex"
    >
      <div className="relative w-full max-w-md">
        <div className="absolute inset-0 translate-x-5 translate-y-4 rotate-[4deg] rounded-2xl border bg-card/60" />
        <div className="absolute inset-0 -translate-x-3 translate-y-2 -rotate-2 rounded-2xl border bg-card/80" />

        <article className="relative rounded-2xl border bg-card py-9 pr-9 pl-16 shadow-[0_1px_2px_rgb(0_0_0/0.04),0_32px_64px_-32px_rgb(0_0_0/0.22)] before:absolute before:inset-y-0 before:left-10 before:w-px before:bg-margin dark:shadow-none">
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <FolderIcon className="size-3.5" />
            Journal
            <ChevronRightIcon className="size-3" />
            September
          </p>
          <h2 className="mt-4 text-2xl font-semibold tracking-tight">
            Thursday, late
          </h2>
          <p className="mt-4 font-serif text-[0.9375rem] leading-relaxed text-card-foreground/90">
            Write it down before it slips away. The{" "}
            <mark className="rounded-sm bg-[var(--highlight)] px-0.5 text-inherit">
              small ideas
            </mark>{" "}
            are usually the ones worth coming back to.
          </p>
          <ul className="mt-5 space-y-2.5 font-serif text-[0.9375rem]">
            <li className="flex items-center gap-2.5 text-muted-foreground line-through">
              <span className="grid size-4 place-items-center rounded-[4px] bg-primary text-primary-foreground">
                <CheckIcon className="size-3" />
              </span>
              Clear the desk
            </li>
            <li className="flex items-center gap-2.5">
              <span className="size-4 rounded-[4px] border border-input" />
              Start the first page
            </li>
          </ul>
        </article>
      </div>
    </aside>
  );
}
