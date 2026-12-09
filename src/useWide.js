import { useEffect, useState } from "react";

// True from `min` px (1024 by default): the width where lists and what they open sit side by side.
export default function useWide(min = 1024) {
  const q = typeof matchMedia === "function" ? matchMedia(`(min-width: ${min}px)`) : null;
  const [wide, setWide] = useState(Boolean(q?.matches));
  useEffect(() => {
    if (!q) return;
    const on = () => setWide(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return wide;
}
