// Puts values into a translated string: "{n} arrows". A missing value prints nothing.
export const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
