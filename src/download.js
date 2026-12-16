// Hands a file the app made to the browser's downloads.
export function download(blob, name) {
  const a = document.createElement("a"), url = URL.createObjectURL(blob);
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000); // not at once: a slow phone may not have read it yet
}
