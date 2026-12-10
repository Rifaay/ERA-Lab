// One target face as World Archery draws it (Book 2, 7.2.2), centred on 0,0 with the scoring radius as 100 units.
// Attributes only: the PDF maker and the saved scorecard cannot read the style sheet into a drawing.
import { RING_FILL, rings, faceRadiusCm } from "./range";

// minLine: a 2 mm line on a 122 cm face is half a pixel on a phone, so screens give a floor in drawing units.
export default function FaceRings({ face, minLine = 0.45 }) {
  const n = rings(face), u = 100 / faceRadiusCm(face), lw = Math.max(0.2 * u, minLine);
  const zone = Array.from({ length: n }, (_, i) => ({ score: 11 - n + i, r: (100 * (n - i)) / n }));
  const arm = Math.max(0.2 * u, lw * 1.5);
  return (
    <>
      {zone.map(({ score, r }) => <circle key={score} r={r} fill={RING_FILL[score - 1]} />)}
      {/* A dividing line lies inside the higher zone. None between light blue and black, or black and white; white in the black. */}
      {zone.filter(({ score }, i) => i === 0 || (score !== 5 && score !== 3)).map(({ score, r }) => (
        <circle key={score} r={r - lw / 2} fill="none" stroke={score === 4 ? "#fff" : "#111"} strokeWidth={lw} />
      ))}
      <circle r={50 / n - lw / 2} fill="none" stroke="#111" strokeWidth={lw} />
      <path d={`M${-arm} 0H${arm}M0 ${-arm}V${arm}`} stroke="#111" strokeWidth={lw * 0.6} />
    </>
  );
}
