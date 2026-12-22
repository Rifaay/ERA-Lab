// Sessions can be kept packed: about ten times more of them fit in the browser's storage (5 million characters).
// deflate, then 15 bits per character, from U+0020 up so no character is half of a pair. JSON never starts with
// the marker, so plain and packed values can be told apart.
import { deflateSync, inflateSync, strToU8, strFromU8 } from "fflate";

const MARK = "\u0001z1:";

export const pack = (text) => {
  const bytes = deflateSync(strToU8(text), { level: 1 });
  const out = [];
  let acc = 0, bits = 0, chunk = [];
  for (const b of bytes) {
    acc = (acc << 8) | b; bits += 8;
    if (bits >= 15) { bits -= 15; chunk.push(0x20 + (acc >> bits)); acc &= (1 << bits) - 1; }
    if (chunk.length >= 8192) { out.push(String.fromCharCode(...chunk)); chunk = []; }
  }
  if (bits) chunk.push(0x20 + (acc << (15 - bits)));
  out.push(String.fromCharCode(...chunk));
  return `${MARK}${bytes.length}:${out.join("")}`;
};

// A stored value as text: unpacked if it is packed, as it is otherwise. Throws when a packed value is damaged.
export const unpack = (raw) => {
  if (!raw.startsWith(MARK)) return raw;
  const at = raw.indexOf(":", MARK.length), size = Number(raw.slice(MARK.length, at));
  if (at < 0 || !Number.isInteger(size) || size < 1 || size > (raw.length - at - 1) * 2) throw new Error("damaged packed value");
  const bytes = new Uint8Array(size);
  let acc = 0, bits = 0, n = 0;
  for (let i = at + 1; n < size; i++) {
    acc = (acc << 15) | (raw.charCodeAt(i) - 0x20); bits += 15;
    while (bits >= 8 && n < size) { bits -= 8; bytes[n++] = acc >> bits; }
    acc &= (1 << bits) - 1;
  }
  return strFromU8(inflateSync(bytes));
};
