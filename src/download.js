// Takes a file off the app: the share sheet where there is one (Save Video, Drive, Nearby Share, AirDrop), otherwise a
// download. Returns false only when the coach closed the share sheet. Call it straight from a tap, or sharing is refused.
export async function saveOut(blob, name, type) {
  const file = new File([blob], name, { type });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; } catch (e) { if (e.name === "AbortError") return false; }
  }
  download(blob, name);
  return true;
}

// Hands a file the app made to the browser's downloads.
export function download(blob, name) {
  const a = document.createElement("a"), url = URL.createObjectURL(blob);
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000); // not at once: a slow phone may not have read it yet
}
