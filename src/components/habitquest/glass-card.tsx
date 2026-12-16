import { type ReactNode } from "react";
import { cn } from "~/lib/ui/cn";

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  id?: string;
}

export function GlassCard({ children, className, id }: GlassCardProps) {
  return (
    <section
      id={id}
      className={cn("glass-panel min-w-0 rounded-[0.9rem] p-3.5 sm:rounded-[1.15rem] sm:p-5", className)}
    >
      {children}
    </section>
  );
}
