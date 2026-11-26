import { cn } from "@/lib/utils";

const control =
  "w-full border border-ink-700 bg-ink-950 px-4 py-3 text-[0.95rem] text-chalk " +
  "transition-colors duration-200 placeholder:text-steel-500 " +
  "hover:border-ink-600 focus:border-flame-500 focus:outline-none";

export function Label({ children, className }) {
  return (
    <span className={cn("eyebrow text-steel-400", className)}>{children}</span>
  );
}

/** `hintId` permite enlazar la ayuda con el control (aria-describedby). */
export function Field({ label, hint, hintId, children, className }) {
  return (
    <label className={cn("flex flex-col gap-2.5", className)}>
      {label && <Label>{label}</Label>}
      {children}
      {hint && (
        <span id={hintId} className="text-[0.78rem] text-steel-500">
          {hint}
        </span>
      )}
    </label>
  );
}

export function Input({ className, ...props }) {
  return <input className={cn(control, className)} {...props} />;
}

export function Textarea({ className, ...props }) {
  return (
    <textarea rows={4} className={cn(control, "resize-y", className)} {...props} />
  );
}

export function Select({ className, children, ...props }) {
  return (
    <select className={cn(control, "appearance-none pr-10", className)} {...props}>
      {children}
    </select>
  );
}

/** Botón-píldora para selección única o múltiple. */
export function Chip({ active, className, children, ...props }) {
  return (
    <button
      type="button"
      className={cn(
        "border px-4 py-2.5 text-[0.78rem] font-600 uppercase tracking-[0.12em] transition-all duration-250",
        active
          ? "border-flame-500 bg-flame-500 text-ink-950"
          : "border-ink-700 text-steel-300 hover:border-steel-400 hover:text-chalk",
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
