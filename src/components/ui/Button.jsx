import { cn } from "@/lib/utils";

const base =
  "group relative inline-flex select-none items-center justify-center gap-2.5 " +
  "font-sans text-[0.8rem] font-700 uppercase tracking-[0.16em] leading-none " +
  "transition-all duration-300 ease-out-expo disabled:pointer-events-none disabled:opacity-40";

const variants = {
  primary:
    "bg-flame-500 text-ink-950 hover:bg-flame-400 " +
    "shadow-[0_0_0_0_rgba(0,0,0,0)] hover:shadow-[0_14px_40px_-10px_var(--color-flame-600)] " +
    "hover:-translate-y-0.5 active:translate-y-0",
  ghost:
    "border border-ink-600 text-chalk hover:border-flame-500 hover:text-flame-400 " +
    "bg-ink-900/70 hover:-translate-y-0.5 active:translate-y-0",
  solid:
    "bg-chalk text-ink-950 hover:bg-flame-400 hover:-translate-y-0.5 active:translate-y-0",
  quiet: "text-steel-300 hover:text-flame-400",
};

const sizes = {
  sm: "h-10 px-5",
  md: "h-[3.25rem] px-7",
  lg: "h-[3.75rem] px-9 text-[0.85rem]",
};

export function Button({
  as = "button",
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}) {
  const Tag = as;
  return (
    <Tag className={cn(base, variants[variant], sizes[size], className)} {...props}>
      {children}
    </Tag>
  );
}
