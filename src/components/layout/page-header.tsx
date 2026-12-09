import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  actions,
  filters,
  compact = false,
  className,
  actionsClassName,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  filters?: React.ReactNode;
  compact?: boolean;
  className?: string;
  actionsClassName?: string;
}) {
  if (compact) {
    return (
      <header className={cn("flex flex-wrap items-baseline gap-x-3 gap-y-1", className)}>
        <h1 className="text-lg font-semibold tracking-tight md:text-xl">{title}</h1>
        {description && (
          <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">{description}</p>
        )}
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2 self-center">{actions}</div>}
      </header>
    );
  }

  return (
    <header className={cn("border-b border-border pb-3.5", className)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight md:text-2xl">{title}</h1>
          {description && <p className="mt-0.5 text-[13px] text-muted-foreground">{description}</p>}
        </div>
        {actions && <div className={cn("flex flex-wrap items-center gap-2", actionsClassName)}>{actions}</div>}
      </div>
      {filters && <div className="mt-3">{filters}</div>}
    </header>
  );
}
