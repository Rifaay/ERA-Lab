import { ToggleButton, MenuTrigger, Menu, MenuItem, Popover } from "react-aria-components";
import { Button } from "@/components/ui/button";

// Building blocks of the redesigned screens.
export function Box({ title, children, className = "" }) {
  return (
    <section className={`flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-background p-5 ${className}`}>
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

// Native form controls, dressed like the rest: 44 px tall, 16 px text so a phone does not zoom in.
export const inputCls = "min-h-11 w-full rounded-lg border border-input bg-background px-3 text-[16px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";
export function Field({ label, children, className = "" }) {
  return <label className={`flex min-w-0 flex-col gap-1 text-[15px] font-semibold text-foreground ${className}`}>{label}{children}</label>;
}
export const Input = (props) => <input className={inputCls} {...props} />;
export const Select = (props) => <select className={inputCls} {...props} />;
export const Textarea = (props) => <textarea className={`${inputCls} py-2`} {...props} />;
// A native checkbox in a row at least 44 px tall.
export function Tick({ children, ...props }) {
  return <label className="flex min-h-11 flex-row items-center gap-3 text-base font-normal text-foreground"><input type="checkbox" className="size-5 accent-black" {...props} />{children}</label>;
}

// A pill you press on and off (a tag, a filter). Black when on.
export function Chip({ className = "", ...props }) {
  return <ToggleButton data-slot="button" className={`inline-flex h-11 items-center gap-1.5 font-[family-name:var(--font-body)] normal-case tracking-normal rounded-full border border-input px-4 text-[15px] font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-selected:border-black data-selected:bg-black data-selected:text-white ${className}`} {...props} />;
}

// A label over a group of buttons (the pickers are not one input, so it is not a <label>).
export function Group({ label, children, className = "" }) {
  return <div className={`flex min-w-0 flex-col gap-2 ${className}`}><span className="text-[15px] font-semibold">{label}</span>{children}</div>;
}

// A section that opens and closes: the browser's own <details>, dressed like a Box.
export function Fold({ title, children }) {
  return (
    <details className="group rounded-xl border border-border bg-background px-5">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 text-lg font-bold [&::-webkit-details-marker]:hidden">{title}<span aria-hidden="true" className="text-xl transition-transform group-open:rotate-180">⌄</span></summary>
      <div className="flex flex-col gap-4 pb-5">{children}</div>
    </details>
  );
}

// A small label: a goal's type, a status, a date.
const TONES = { gray: "bg-muted text-foreground", blue: "bg-accent text-primary", dark: "bg-black text-white", teal: "bg-green-100 text-green-800", amber: "bg-amber-100 text-amber-900", red: "bg-destructive/10 text-destructive" };
export function Badge({ tone = "gray", className = "", ...props }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone] || TONES.gray} ${className}`} {...props} />;
}

// A "more" button that opens a menu: React Aria's own, so keyboard and screen readers work.
export function Actions({ label, children }) {
  return (
    <MenuTrigger>
      <Button variant="outline" className="size-11" aria-label={label}>⋯</Button>
      <Popover placement="bottom end" className="min-w-52 rounded-lg border border-border bg-background p-1 shadow-lg">
        <Menu className="outline-none">{children}</Menu>
      </Popover>
    </MenuTrigger>
  );
}
export function Item({ danger = false, ...props }) {
  return <MenuItem className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm outline-none data-focused:bg-muted ${danger ? "text-destructive" : ""}`} {...props} />;
}
