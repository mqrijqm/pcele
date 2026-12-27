/**
 * Crtez u heroju izvucen olovkom.
 *
 * `hero-pejzaz-linije.json` nosi srednju liniju svakog poteza, njegovu
 * debljinu i trenutak kad olovka do njega stigne (pravi ga
 * `scripts/trace-hero-lines.py`). Potezi se ovdje vuku kao maska, a boju daje
 * sama ilustracija — zato je zadnji kadar isti crtez, ne njegova kopija.
 *
 * Canvas a ne SVG sa `stroke-dashoffset`: poteza je nekoliko hiljada, a
 * toliko animiranih DOM elemenata prosjecan laptop ne vuce. Ovako svaki kadar
 * dopise samo ono sto je olovka presla od proslog.
 */
type LineData = { w: number; h: number; lines: number[][] };

type Stroke = {
  start: number;
  end: number;
  /** x, y, debljina, predjeni put (0-1) za svaku tacku. */
  pts: Float32Array;
  drawn: number;
};

/** Koliko je potez siri od svoje linije, da zahvati i meku ivicu mastila. */
const BLEED = 4;

export async function loadHeroLines(signal: AbortSignal): Promise<LineData> {
  const res = await fetch('/hero/hero-pejzaz-linije.json', { signal });
  if (!res.ok) throw new Error(`hero lines: ${res.status}`);
  return res.json();
}

function decode(line: number[]): Stroke {
  const count = (line.length - 2) / 3;
  const pts = new Float32Array(count * 4);
  let x = 0;
  let y = 0;
  let run = 0;
  for (let i = 0; i < count; i++) {
    const dx = line[2 + i * 3];
    const dy = line[3 + i * 3];
    x += dx;
    y += dy;
    if (i) run += Math.hypot(dx, dy);
    pts.set([x, y, line[4 + i * 3], run], i * 4);
  }
  for (let i = 0; i < count; i++) pts[i * 4 + 3] = run ? pts[i * 4 + 3] / run : i;
  return { start: line[0] / 1000, end: (line[0] + line[1]) / 1000, pts, drawn: 0 };
}

/** Dopisuje potez od mjesta gdje je stao do `to` (0-1). */
function advance(ctx: CanvasRenderingContext2D, stroke: Stroke, to: number) {
  const { pts, drawn: from } = stroke;
  if (pts.length === 4) {
    ctx.lineWidth = pts[2] + BLEED;
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    ctx.lineTo(pts[0], pts[1] + 0.01);
    ctx.stroke();
  }
  for (let i = 4; i < pts.length; i += 4) {
    const a = pts[i - 1];
    const b = pts[i + 3];
    if (b <= from) continue;
    if (a >= to) break;
    const span = b - a || 1;
    const u = Math.max(0, (from - a) / span);
    const v = Math.min(1, (to - a) / span);
    const dx = pts[i] - pts[i - 4];
    const dy = pts[i + 1] - pts[i - 3];
    ctx.lineWidth = Math.max(pts[i - 2], pts[i + 2]) + BLEED;
    ctx.beginPath();
    ctx.moveTo(pts[i - 4] + dx * u, pts[i - 3] + dy * u);
    ctx.lineTo(pts[i - 4] + dx * v, pts[i - 3] + dy * v);
    ctx.stroke();
  }
  stroke.drawn = to;
}

/** Vraca funkciju koja crtez dovede do datog napretka (0-1, samo naprijed). */
export function createHeroPen(canvas: HTMLCanvasElement, art: HTMLImageElement, data: LineData) {
  const view = canvas.getContext('2d');
  const mask = document.createElement('canvas');
  const pen = mask.getContext('2d');
  if (!view || !pen) return null;

  // Ni ostrije od ekrana, ni vece od same ilustracije.
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.min(data.w, Math.round(canvas.clientWidth * dpr));
  if (!width) return null;
  const height = Math.round((width * data.h) / data.w);
  canvas.width = mask.width = width;
  canvas.height = mask.height = height;
  pen.scale(width / data.w, width / data.w);
  pen.lineCap = 'round';

  const waiting = data.lines.map(decode); // vec poredano po pocetku
  let next = 0;
  let active: Stroke[] = [];

  return (progress: number) => {
    while (next < waiting.length && waiting[next].start <= progress) active.push(waiting[next++]);
    if (!active.length) return;
    active = active.filter((stroke) => {
      const to = Math.min(1, (progress - stroke.start) / (stroke.end - stroke.start));
      advance(pen, stroke, to);
      return to < 1;
    });
    view.globalCompositeOperation = 'copy';
    view.drawImage(mask, 0, 0);
    view.globalCompositeOperation = 'source-in';
    view.drawImage(art, 0, 0, width, height);
  };
}
