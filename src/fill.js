// "1 arrows" → "1 arrow", and in Arabic the form the number asks for: one, two, 3 to 10, 11 to 99, then the hundreds.
const AR = [
  ["سهم واحد", "سهمان", "أسهم", "سهماً", "سهم", /^(سهماً|سهمًا|سهام|أسهم|سهم)$/],
  ["يوم واحد", "يومان", "أيام", "يوماً", "يوم", /^(يوماً|يومًا|أيام|يوم)$/],
  ["أسبوع واحد", "أسبوعان", "أسابيع", "أسبوعاً", "أسبوع", /^(أسبوعاً|أسابيع|أسبوع)$/],
  ["جلسة واحدة", "جلستان", "جلسات", "جلسة", "جلسة", /^(جلسات|جلسة)$/],
  ["رامٍ واحد", "راميان", "رماة", "رامياً", "رامٍ", /^(رماة|رامياً|رامٍ)$/],
  ["مقطع واحد", "مقطعان", "مقاطع", "مقطعاً", "مقطع", /^(مقاطع|مقطعاً|مقطع)$/],
];
const AFTER = /^(من|منذ|خلال|قبل|بعد|إلى|في|على)$/; // after these a pair is "…ين", not "…ان"
export const counted = (text) => text
  .replace(/(^|[^\d.,/\w-])1 ((?:open )?(?:arrow|session|week|day|archer|clip|shot|end|competition|goal))s\b/g, "$11 $2")
  .replace(/(^|[^\d.,/])(?:([\u0621-\u0652]+) )?(\d+) ([\u0621-\u0652]+)/g, (all, lead, before, num, word) => {
    const w = AR.find((x) => x[5].test(word)), n = +num, r = n % 100;
    if (!w) return all;
    const said = n === 1 ? w[0] : n === 2 ? (AFTER.test(before) ? w[1].replace(/ان$/, "ين") : w[1]) : `${num} ${r >= 3 && r <= 10 ? w[2] : r > 10 ? w[3] : n ? w[4] : w[3]}`;
    return `${lead}${before ? `${before} ` : ""}${said}`;
  });

// Puts values into a translated string: "{n} arrows". A missing value prints nothing.
export const fill = (text, vars) => counted(text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? ""));
