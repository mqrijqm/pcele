/**
 * Rub meda preko pravougaonika: ravna ploha iz koje vise kapi.
 *
 * Isti rjecnik kao `dripPaths` (stabljika sa oblim krajem, mekan prelaz u
 * plohu), ali racunat u pikselima kutije: `clip-path: path()` ne zna za
 * postotke, a crtez razvucen na uspravnu sliku bi izoblicio kapi.
 */
type Drop = { x: number; w: number; len: number };

export type HoneyEdge = {
  /** Oblik IZNAD ruba — ono sto je med vec presao. */
  above: (t: number) => string;
  /** Oblik ISPOD ruba — ono do cega med jos nije stigao. */
  below: (t: number) => string;
};

/** Koliko oblik viri van kutije, da pecat na uglu slike ne bude odsjecen. */
const PAD = 70;

/* Stalne razmjere umjesto slucaja: isti rub pri svakom ucitavanju. */
const LENGTHS = [0.72, 0.38, 1, 0.5, 0.84, 0.44, 0.66];
const SHIFTS = [0.1, -0.14, 0.04, 0.16, -0.08, 0.12, -0.05];

export function honeyEdge(width: number, height: number, seed = 0): HoneyEdge {
  const count = Math.max(2, Math.min(6, Math.round(width / 170)));
  const step = width / count;
  const deepest = Math.min(height * 0.42, 260);

  const drops: Drop[] = Array.from({ length: count }, (_, i) => {
    const k = (i + seed) % LENGTHS.length;
    return {
      x: step * (i + 0.5 + SHIFTS[k]),
      w: Math.min(26, step * 0.13) * (0.75 + LENGTHS[k] * 0.45),
      len: deepest * LENGTHS[k],
    };
  });

  const n = (v: number) => Math.round(v * 10) / 10;

  const edge = (t: number) => {
    /* Ploha polazi toliko visoko da su i najduze kapi iznad kutije. */
    const from = -deepest - 10;
    const base = from + (height + PAD - from) * t;
    /* Kap se u padu razvuce, pa se pri kraju skupi. */
    const stretch = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.15));

    let d = `L${-PAD} ${n(base)}`;
    drops.forEach(({ x, w, len }) => {
      const neck = w * 1.5;
      const tip = Math.max(base + neck + 1, base + len * stretch);
      d +=
        `L${n(x - w - neck)} ${n(base)}` +
        `Q${n(x - w)} ${n(base)} ${n(x - w)} ${n(base + neck)}` +
        `L${n(x - w)} ${n(tip)}A${n(w)} ${n(w)} 0 0 0 ${n(x + w)} ${n(tip)}` +
        `L${n(x + w)} ${n(base + neck)}` +
        `Q${n(x + w)} ${n(base)} ${n(x + w + neck)} ${n(base)}`;
    });
    return `${d}L${width + PAD} ${n(base)}`;
  };

  return {
    above: (t) => `path("M${-PAD} ${-PAD - deepest}${edge(t)}L${width + PAD} ${-PAD - deepest}Z")`,
    below: (t) => `path("M${-PAD} ${height + PAD}${edge(t)}L${width + PAD} ${height + PAD}Z")`,
  };
}
