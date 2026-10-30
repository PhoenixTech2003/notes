import Image from "next/image";
import icon from "../icon.svg";

export function AppIcon() {
  return (
    <Image
      src={icon}
      alt=""
      width={28}
      height={28}
      className="size-7 shrink-0 rounded-md ring-1 ring-foreground/10"
      unoptimized
    />
  );
}
