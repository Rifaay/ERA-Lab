import { useState } from "react";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Box } from "./components/parts";
import { THEMES, applyTheme, getUi, setUi } from "./ui";

// Light, dark, or as the phone is set. Kept on this device; paper, PDFs and target faces stay as they are.
export default function ThemePick({ words }) {
  const [theme, setTheme] = useState(getUi().theme || "light");
  const pick = (k) => { setUi({ theme: k }); applyTheme(); setTheme(k); };
  return (
    <Box title={words.title}>
      <ToggleGroup selectionMode="single" disallowEmptySelection selectedKeys={[theme]} onSelectionChange={(k) => pick([...k][0])} aria-label={words.title} spacing={1} className="w-full rounded-xl bg-muted p-1.5">
        {THEMES.map((k) => <ToggleGroupItem key={k} id={k} className="h-11 min-w-0 flex-1 px-1 font-semibold data-selected:!bg-foreground data-selected:!text-background">{words[k]}</ToggleGroupItem>)}
      </ToggleGroup>
    </Box>
  );
}
