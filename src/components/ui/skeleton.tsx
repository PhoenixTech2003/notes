import { cn } from "cn"

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn(
        "animate-shimmer rounded-md bg-foreground/7 bg-linear-to-r from-transparent via-white/60 to-transparent bg-fixed bg-no-repeat [background-size:100vw_100%] motion-reduce:animate-none dark:via-white/6",
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
