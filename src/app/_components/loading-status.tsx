import type { ReactNode } from "react";

/** Fades a placeholder in after a beat, so quick loads never flash it. */
export const delayedFadeIn =
  "animate-in fade-in fill-mode-both delay-150 duration-500 motion-reduce:animate-none";

/** Announces a loading region and fades its placeholder in. */
export function LoadingStatus({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" className={`${delayedFadeIn} ${className ?? ""}`}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
