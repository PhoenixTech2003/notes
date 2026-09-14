import Image from "next/image";

export function AppIcon() {
  return (
    <Image
      src="/icon.svg"
      alt=""
      width={28}
      height={28}
      className="size-7 shrink-0 rounded-md ring-1 ring-foreground/10"
      unoptimized
    />
  );
}
