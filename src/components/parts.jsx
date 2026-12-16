import { Button } from "@/components/ui/button";

// Building blocks of the redesigned screens.
export function Box({ title, children }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-background p-4">
      {title && <h3 className="mb-0 text-lg">{title}</h3>}
      {children}
    </section>
  );
}

// A big number or short word in the heading face.
export function Figure({ className = "", ...props }) {
  return <bdi className={`num font-[family-name:var(--font-head)] font-extrabold ${className}`} {...props} />;
}

// A full-width row that is one button: what it is on the left, anything else after it.
export function RowButton({ className = "", children, ...props }) {
  return <Button variant="ghost" className={`h-auto min-h-11 w-full justify-between gap-3 whitespace-normal px-0 py-1 text-start ${className}`} {...props}>{children}</Button>;
}
