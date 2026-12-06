import { useEffect, useState } from "react";

// True from 1024 px: the width where lists and what they open sit side by side.
export default function useWide() {
  const q = typeof matchMedia === "function" ? matchMedia("(min-width: 1024px)") : null;
  const [wide, setWide] = useState(Boolean(q?.matches));
  useEffect(() => {
    if (!q) return;
    const on = () => setWide(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return wide;
}
