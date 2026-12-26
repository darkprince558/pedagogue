import type { Val } from "./evaluate";

/** Values worth testing exactly, since most school problems have tidy answers. */
const NICE: number[] = (() => {
  const s = new Set<number>();
  for (let q = 1; q <= 6; q++) for (let p = 0; p <= (q === 1 ? 20 : 4 * q); p++) s.add(p / q).add(-p / q);
  s.add(0);
  return [...s].map((x) => x + 0);
})();

const GRID: number[] = (() => {
  const g: number[] = [];
  for (let x = -12.013; x < 12.1; x += 0.0837) g.push(x);
  for (let x = 12.31; x < 2e6; x *= 1.17) g.push(x, -x);
  for (let x = 0.031; x > 1e-13; x /= 2.3) g.push(x, -x);
  return g;
})();

const isZero = (f: Val) => Math.abs(f.v) <= 50 * f.e || f.v === 0;

/**
 * Real roots of f, including ones where the curve only touches the axis. Not guaranteed complete, so
 * callers may only rely on what is returned, never on what is missing. Null when f is zero on a
 * whole stretch.
 */
export function solve(f: (x: Val) => Val, hints: number[] = []): Val[] | null {
  const at = (x: number) => f({ v: x, e: 0 });
  const roots: Val[] = [];
  const near = (x: number, r: Val) => Math.abs(x - r.v) <= 1e-6 * Math.max(Math.abs(x), Math.abs(r.v), 1e-9) + 10 * r.e;
  const found = (r: Val) => {
    if (!roots.some((o) => near(r.v, o))) roots.push(r);
  };
  const tidy = [...new Set([...NICE, ...hints.filter(Number.isFinite)])];
  let zeros = 0;
  for (const x of tidy) {
    const y = at(x);
    if (!Number.isNaN(y.v) && isZero(y)) {
      zeros++;
      if (zeros > 40) return null;
      found({ v: x, e: 0 });
    }
  }
  // A run of tidy zeros is normal for sin(pi x), but the off-beat grid being zero too is not.
  const pts = [...GRID, ...tidy.filter((x) => Math.abs(x) > 1e-14)].sort((a, b) => a - b).map((x) => ({ x, y: at(x) }));
  let flat = 0;
  for (const x of GRID) if (Math.abs(x) < 12 && Math.abs(x) > 0.05) { const y = at(x); if (!Number.isNaN(y.v) && isZero(y)) flat++; }
  if (flat > 8) return null;

  const known = (a: number, b: number) => roots.some((r) => r.v >= a && r.v <= b);
  for (let i = 0; i + 1 < pts.length && roots.length < 80; i++) {
    const p = pts[i];
    const q = pts[i + 1];
    if (Number.isNaN(p.y.v) || Number.isNaN(q.y.v) || p.x === q.x) continue;
    if (p.y.v < 0 !== q.y.v < 0 && p.y.v !== 0 && q.y.v !== 0) {
      if (known(p.x, q.x)) continue;
      const r = bisect(at, p.x, q.x, p.y.v, q.y.v);
      if (r) found(r);
      continue;
    }
    const n = pts[i + 2];
    if (!n || Number.isNaN(n.y.v)) continue;
    const m = Math.abs(q.y.v);
    if (m <= Math.abs(p.y.v) && m < Math.abs(n.y.v) && n.y.v < 0 === q.y.v < 0 && !known(p.x, n.x)) {
      const r = touch(at, p.x, n.x, Math.max(Math.abs(p.y.v), Math.abs(n.y.v)));
      if (r) found(r);
    }
  }
  return roots.sort((a, b) => a.v - b.v);
}

function bisect(at: (x: number) => Val, a: number, b: number, fa: number, fb: number): Val | null {
  const start = Math.min(Math.abs(fa), Math.abs(fb));
  let slope = 0;
  let last: Val = { v: NaN, e: 0 };
  for (let k = 0; k < 90; k++) {
    const m = a + (b - a) / 2;
    if (m === a || m === b) break;
    last = at(m);
    if (Number.isNaN(last.v)) return null;
    if (last.v === 0) {
      a = b = m;
      break;
    }
    if (last.v < 0 === fa < 0) {
      a = m;
      fa = last.v;
    } else {
      b = m;
      fb = last.v;
    }
    if (k <= 22) slope = Math.abs((fb - fa) / (b - a));
  }
  // A pole or a jump changes sign too, but the value does not shrink.
  const small = Math.min(Math.abs(fa), Math.abs(fb), Math.abs(last.v));
  if (small > 1e-6 * start + 50 * last.e) return null;
  const x = a + (b - a) / 2;
  const e = Math.abs(b - a) + 4e-16 * Math.abs(x) + (slope > 0 ? last.e / slope : 1e-7);
  return { v: x, e: Math.min(e, 1e-6 * Math.max(1, Math.abs(x))) };
}

/** Looks for a double root, where the curve meets zero without crossing. */
function touch(at: (x: number) => Val, a: number, b: number, scale: number): Val | null {
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  let fc = Math.abs(at(c).v);
  let fd = Math.abs(at(d).v);
  for (let k = 0; k < 45; k++) {
    if (Number.isNaN(fc) || Number.isNaN(fd)) return null;
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = Math.abs(at(c).v);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = Math.abs(at(d).v);
    }
  }
  const x = (a + b) / 2;
  const y = at(x);
  if (Number.isNaN(y.v) || Math.abs(y.v) > 50 * y.e + 1e-14 * scale) return null;
  return { v: x, e: 1e-7 * Math.max(1e-3, Math.abs(x)) };
}
