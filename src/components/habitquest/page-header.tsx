import type { ReactNode } from "react";
import { cn } from "~/lib/ui/cn";

export function PageHeader({
  eyebrow,
  title,
  support,
  actions,
  className,
}: {
  eyebrow?: string;
  title: string;
  support?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-2 sm:gap-3", className)}>
      <div className="min-w-0">
        {eyebrow ? (
          <p className="text-[11px] uppercase tracking-[0.16em] text-[var(--color-text-muted)] sm:text-xs">{eyebrow}</p>
        ) : null}
        <h1 className="section-title mt-0.5 break-words text-[1.4rem] leading-tight text-white sm:mt-1 sm:text-3xl">{title}</h1>
        {support ? (
          <div className="mt-1 max-w-2xl text-[13px] leading-5 text-[var(--color-text-muted)] sm:text-sm sm:leading-6">{support}</div>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
