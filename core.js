/* Skin-on2 mold maker: geometry core. Pure functions, no DOM. Units mm.
   2D booleans/offsets: clipper-lib on a 1 µm integer grid. Solids are stacks of prisms ("slabs").
   Assembly frame: core sits at z 0..core, mouth opens to +x, bottom film tail leaves to -y, top film tail to +x. */
(function (root, factory) {
  if (typeof module === 'object') module.exports = factory(require('clipper-lib'), require('libtess'));
  else root.Core = factory(root.ClipperLib, root.libtess);
})(typeof self !== 'undefined' ? self : this, function (C, Tess) {
'use strict';
const K = 1000, { ctUnion, ctDifference, ctIntersection } = C.ClipType;

const DEFAULTS = {
  shape: 'rect', w: 54, h: 54, r: 0, angle: 0, scale: 1,
  wall: 8, core: 5, enc: 1, pmma: 3, floor: 2, fit: 0.2, rPocket: 1, rPmma: 1.5, rOut: 4, push: 8,
  gasket: false, gk: 0.2, proud: 0.05, seal: 2, land: 0.5, rec: 0.15,
  clr: 3.4, ins: 4, screwPitch: 21, mouth: 0, kerf: 0,
  nx: 5, ny: 5, pitch: 8, ew: 1, inset: 3, tp: 2.54, cw: 1.57, tailOut: 25, film: 0.1, margin: 1.8,
  tail2: 'none', slit: 'closed', slitW: 1, holes: true, holeD: 3, ink: 'core',
  stT: 0.2, stW: 128, stM: 24, grow: 0,
  density: 1.1, waste: 15, pot: 40,
};

/* ---------- 2D ---------- */
const P = (x, y) => ({ X: Math.round(x * K), Y: Math.round(y * K) });
const toPath = pts => pts.map(p => P(p[0], p[1]));
const fromPath = path => path.map(p => [p.X / K, p.Y / K]);
function bool(type, a, b) {
  const c = new C.Clipper(), out = new C.Paths();
  if (a.length) c.AddPaths(a, C.PolyType.ptSubject, true);
  if (b && b.length) c.AddPaths(b, C.PolyType.ptClip, true);
  c.Execute(type, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return out;
}
const union = (a, b) => bool(ctUnion, a, b), diff = (a, b) => bool(ctDifference, a, b), inter = (a, b) => bool(ctIntersection, a, b);
function off(paths, d, miter) {
  if (!d) return paths;
  const o = new C.ClipperOffset(2, 8), out = new C.Paths();   // miter limit 2, arc tolerance 8 µm
  o.AddPaths(paths, miter ? C.JoinType.jtMiter : C.JoinType.jtRound, C.EndType.etClosedPolygon);
  o.Execute(out, d * K);
  return out;
}
const opened = (p, r) => r > 0 ? off(off(p, -r, true), r) : p;          // rounds convex corners to r
function strip(pts, w) {                                               // open polyline -> ribbon with square-cut ends
  const o = new C.ClipperOffset(2, 8), out = new C.Paths();
  o.AddPath(toPath(pts), C.JoinType.jtRound, C.EndType.etOpenButt);
  o.Execute(out, w / 2 * K);
  return out;
}
const rect = (x0, y0, x1, y1) => toPath([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
function circle(x, y, r) {
  const n = Math.max(24, Math.min(96, Math.ceil(Math.PI / Math.acos(1 - 0.01 / Math.max(r, 0.1)) / 4) * 4)), a = [];
  for (let i = 0; i < n; i++) a.push([x + r * Math.cos(2 * Math.PI * i / n), y + r * Math.sin(2 * Math.PI * i / n)]);
  return toPath(a);
}
const area = ps => ps.reduce((s, p) => s + C.Clipper.Area(p), 0) / K / K;
const inside = (ps, x, y) => { let n = 0; const q = P(x, y); for (const p of ps) { const r = C.Clipper.PointInPolygon(q, p); if (r < 0) return true; n += r; } return n % 2 === 1; };
function bbox(ps) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of ps) for (const q of p) { if (q.X < a) a = q.X; if (q.X > c) c = q.X; if (q.Y < b) b = q.Y; if (q.Y > d) d = q.Y; }
  return { x0: a / K, y0: b / K, x1: c / K, y1: d / K, w: (c - a) / K, h: (d - b) / K };
}
const mapPts = (ps, f, flip) => ps.map(p => { const q = p.map(v => { const r = f(v.X, v.Y); return { X: Math.round(r[0]), Y: Math.round(r[1]) }; }); return flip ? q.reverse() : q; });
const mirrorY = ps => mapPts(ps, (x, y) => [x, -y], true);
const outerOnly = ps => ps.filter(p => C.Clipper.Orientation(p));
const biggest = ps => ps.reduce((m, p) => Math.abs(C.Clipper.Area(p)) > Math.abs(m ? C.Clipper.Area(m) : 0) ? p : m, null);

/* ---------- skin outline ---------- */
function thin(v, tol) {                                                // Douglas-Peucker on a closed loop: no point moves more than tol
  if (v.length < 20) return v;
  const keep = new Uint8Array(v.length + 1), w = v.concat([v[0]]), far = v.reduce((m, q, i) => Math.hypot(q[0] - v[0][0], q[1] - v[0][1]) > Math.hypot(v[m][0] - v[0][0], v[m][1] - v[0][1]) ? i : m, 0), todo = [[0, far], [far, v.length]];
  keep[0] = keep[far] = 1;
  while (todo.length) {
    const [a, b] = todo.pop(), dx = w[b][0] - w[a][0], dy = w[b][1] - w[a][1], L2 = dx * dx + dy * dy; let m = 0, k = -1;
    for (let i = a + 1; i < b; i++) { const t = L2 ? Math.max(0, Math.min(1, ((w[i][0] - w[a][0]) * dx + (w[i][1] - w[a][1]) * dy) / L2)) : 0, e = Math.hypot(w[i][0] - w[a][0] - t * dx, w[i][1] - w[a][1] - t * dy); if (e > m) { m = e; k = i; } }
    if (m > tol) { keep[k] = 1; todo.push([a, k], [k, b]); }
  }
  return v.filter((_, i) => keep[i]);
}
function outline(p, imported) {
  let pts, w = +p.w, h = +p.h;
  const arc = (cx, cy, rx, ry, a0, a1, n) => Array.from({ length: n }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
  if (p.shape === 'file') { if (!imported) throw Error('Load an SVG or DXF file first.'); pts = imported.map(q => [q[0] * p.scale, q[1] * p.scale]); }
  else if (p.shape === 'ellipse') pts = arc(0, 0, w / 2, h / 2, 0, 2 * Math.PI, 180);
  else if (p.shape === 'hex') pts = arc(0, 0, w / 2, h / 2, 0, 2 * Math.PI, 6);
  else pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  const a = p.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  let path = toPath(thin(pts, 0.01).map(q => [q[0] * c - q[1] * s, q[0] * s + q[1] * c]));
  path = biggest(union([path]));
  if (!path || Math.abs(C.Clipper.Area(path)) < 100 * K * K) throw Error('The outline is smaller than 1 cm². Check the units or the scale.');
  if (!C.Clipper.Orientation(path)) path = path.slice().reverse();
  const b = bbox([path]), cx = (b.x0 + b.x1) / 2 * K, cy = (b.y0 + b.y1) / 2 * K;
  let S = mapPts([path], (x, y) => [x - cx, y - cy]);
  if (p.shape !== 'file' && p.r > 0) S = opened(S, Math.min(p.r, w / 2 - 0.5, h / 2 - 0.5));
  return S;
}

/* ---------- electrodes ---------- */
function electrodes(S, p, frameBox, fanOut) {
  const Sin = off(S, -(p.inset + p.ew / 2), true), b = bbox(S), g = p.pitch;
  const xs = Array.from({ length: p.nx }, (_, i) => (i - (p.nx - 1) / 2) * g), ys = Array.from({ length: p.ny }, (_, j) => (j - (p.ny - 1) / 2) * g);
  const ok = xs.map(x => ys.map(y => inside(Sin, x, y)));
  const clear = (x0, y0, x1, y1) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.5); for (let i = 0; i <= n; i++) if (!inside(Sin, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false; return true; };
  const longest = (n, good, link) => {                                  // longest unbroken run of nodes on one line
    let best = null, cur = null, runs = 0;
    for (let k = 0; k < n; k++) {
      if (!good(k)) { cur = null; continue; }
      if (cur && link(k - 1, k)) cur.b = k; else { cur = { a: k, b: k }; runs++; }
      if (!best || cur.b - cur.a > best.b - best.a) best = cur;
    }
    return best && { a: best.a, b: best.b, split: runs > 1 };
  };
  const V = xs.map((x, i) => longest(p.ny, j => ok[i][j], (j, k) => clear(x, ys[j], x, ys[k])));
  const H = ys.map((y, j) => longest(p.nx, i => ok[i][j], (i, k) => clear(xs[i], y, xs[k], y)));
  const taxels = []; let lost = 0, partial = 0;
  xs.forEach((x, i) => ys.forEach((y, j) => {
    if (!ok[i][j]) return;
    if (!V[i] || !H[j] || j < V[i].a || j > V[i].b || i < H[j].a || i > H[j].b) { lost++; return; }
    const full = area(inter(S, [rect(x - g / 2, y - g / 2, x + g / 2, y + g / 2)])) / g / g;
    if (full < 0.98) partial++;
    taxels.push({ x, y, full });
  }));
  const trim = (u, v, dv, at) => { let t = g / 2; while (t > 0 && !inside(Sin, ...at(u, v + dv * t))) t -= 0.1; return v + dv * Math.max(t, 0); };
  /* One film in (u,v): lines along v, tail towards -v, and a mirrored one towards +v if twin. back() maps to assembly x,y. */
  function film(us, vs, runs, back, fwd, vFrame, vFar, twin) {
    const skin = ps => mapPts(ps, fwd);
    const L = us.map((u, i) => runs[i] && { u, lo: trim(u, vs[runs[i].a], -1, back), hi: trim(u, vs[runs[i].b], 1, back) }).filter(Boolean);
    if (!L.length) return null;
    const n = L.length, uc = (L[0].u + L[n - 1].u) / 2, v0 = Math.min(...L.map(l => l.lo - 1), fanOut ? vFrame - 1 : Infinity);
    const pin = k => uc + (k - (n - 1) / 2) * p.tp, dmax = Math.max(...L.map((l, k) => Math.abs(l.u - pin(k))));
    const tip = Math.min(vFrame - p.tailOut, v0 - dmax - 12);           // 12 mm straight for the connector
    const w0 = twin ? Math.max(...L.map(l => l.hi + 1), fanOut ? vFar + 1 : -Infinity) : 0, tip2 = twin ? Math.max(vFar + p.tailOut, w0 + dmax + 12) : 0;
    let cond = new C.Paths(); const squares = [];
    L.forEach((l, k) => {
      const t = pin(k), d = Math.abs(l.u - t);
      const lead = (v, end) => { const q = Math.sign(end - v), o = [[l.u, v - q], [l.u, v]]; if (d > 1e-6) o.push([t, v + q * d]); o.push([t, end]); return strip(o, p.cw); };
      const sq = (v, end) => (1 + d * Math.SQRT2 + Math.abs(end - v) - d) / p.cw;
      cond = union(cond.concat(strip([[l.u, twin ? w0 : l.hi], [l.u, v0]], p.ew), lead(v0, tip), twin ? lead(w0, tip2) : []));
      squares.push(((twin ? w0 - 1 : l.hi) - v0 - 1) / p.ew + sq(v0, tip) + (twin ? sq(w0, tip2) : 0));
    });
    const close = g * 1.5;                                             // fills the gaps between lines and keeps the film edge nearly straight
    const body = outerOnly(off(off(cond, p.margin + close), -close));
    /* margin must not follow the connector tip: cut the film flush there */
    let out = diff(inter(body, union(off(skin(S), -1), off(cond, p.margin))), [rect(uc - 500, tip - 50, uc + 500, tip)].concat(twin ? [rect(uc - 500, tip2, uc + 500, tip2 + 50)] : []));
    out = [biggest(out)];
    /* relief: one straight slit midway between neighbouring traces, so each trace sits on its own strip.
       interlock: holes on the same line, between crossings, where the silicone bridges both sides. */
    let rel = [];
    for (let k = 0; k + 1 < n; k++) {
      const A = L[k], B = L[k + 1], u = (A.u + B.u) / 2, lo = Math.max(A.lo, B.lo), hi = Math.min(A.hi, B.hi);
      if (B.u - A.u > g * 1.01 || hi - lo < 2) continue;
      if (p.slit !== 'none') rel = rel.concat(opened([rect(u - p.slitW / 2, lo, u + p.slitW / 2, p.slit === 'open' && !twin ? Math.max(A.hi, B.hi) + 30 : hi)], p.slitW * 0.49));
      if (p.holes) for (let j = 0; j + 1 < vs.length; j++) { const v = (vs[j] + vs[j + 1]) / 2; if (v - p.holeD / 2 > lo && v + p.holeD / 2 < hi) rel.push(circle(u, v, p.holeD / 2)); }
    }
    if (rel.length) rel = diff(inter(union(rel), out), off(cond, 0.8));
    const bk = ps => mapPts(ps, (u, v) => back(u, v));
    return { out: bk(out), cond: bk(cond), relief: bk(rel), n, squares, twin, pins: L.map((_, k) => back(pin(k), tip)), length: Math.max(...L.map(l => l.hi)) - tip };
  }
  const bottom = film(xs, ys, V, (u, v) => [u, v], (x, y) => [x, y], frameBox.y0, frameBox.y1, p.tail2 === 'both' || p.tail2 === 'bottom');
  const top = film(ys, xs.map(x => -x).reverse(), H.map(r => r && { a: p.nx - 1 - r.b, b: p.nx - 1 - r.a }), (u, v) => [-v, u], (x, y) => [y, -x], -frameBox.x1, -frameBox.x0, p.tail2 === 'both' || p.tail2 === 'top');
  const splits = V.concat(H).filter(r => r && r.split).length;
  let parasitic = 0;
  if (bottom && top) parasitic = Math.max(0, outerOnly(inter(bottom.cond, top.cond)).length - taxels.length);
  return { bottom, top, taxels, lost, partial, splits, parasitic };
}
/* Largest grid that fits the bounding box. */
function fitGrid(S, p) { const b = bbox(S), f = L => Math.max(1, Math.floor((L - 2 * p.inset + 1e-6) / p.pitch)); return { nx: f(b.w), ny: f(b.h) }; }

/* ---------- screws ---------- */
const boltLine = p => p.gasket ? Math.max(p.wall / 2, p.land + p.seal + 0.4 + p.ins / 2 + 0.5) : p.wall / 2;
const minWall = p => p.gasket ? Math.ceil(2 * (p.land + p.seal + 0.4 + p.ins + 1 + 1)) / 2 : 6;   // groove, insert hole with its chamfer, 1 mm outside
/* Even spacing between corners and the mouth; a screw that would hit a lead slides to the nearest free spot. */
function screws(S, p, mouth, ink) {
  const ring = biggest(off(S, boltLine(p), true)), v = fromPath(ring), n = v.length, pts = [];
  for (let i = 0; i < n; i++) {
    const a = v[(i + n - 1) % n], b = v[i], c = v[(i + 1) % n];
    let t = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); t = Math.abs(Math.atan2(Math.sin(t), Math.cos(t)));
    const L = Math.hypot(c[0] - b[0], c[1] - b[1]), m = Math.max(1, Math.ceil(L / 0.25));
    for (let k = 0; k < m; k++) pts.push({ x: b[0] + (c[0] - b[0]) * k / m, y: b[1] + (c[1] - b[1]) * k / m, l: L / m, corner: k === 0 && t > 0.7 });
  }
  const N = pts.length, gone = pts.map(q => inside(mouth, q.x, q.y)), s0 = gone.findIndex((g, i) => !g && gone[(i + N - 1) % N]);
  if (s0 < 0) return { bolts: [], gap: Infinity };
  const path = []; let at = 0; for (let k = 0; k < N; k++) { const i = (s0 + k) % N; if (!gone[i]) path.push({ ...pts[i], at, free: !inside(ink, pts[i].x, pts[i].y) }); at += pts[i].l; }
  const stub = p.clr + 3, end = path[path.length - 1].at, stops = [0, ...path.filter(q => q.corner && q.at > stub && q.at < end - stub).map(q => q.at), end];
  if (path.find(q => q.corner && q.at <= stub)) stops[0] = path.find(q => q.corner).at;
  const lastC = path.filter(q => q.corner && q.at >= end - stub).pop(); if (lastC) stops[stops.length - 1] = lastC.at;
  const want = [...stops];
  for (let i = 0; i + 1 < stops.length; i++) { const L = stops[i + 1] - stops[i], edge = i === 0 || i === stops.length - 2, m = Math.max(1, Math.ceil(L / (p.screwPitch * (edge ? 0.75 : 1)) - 0.3)); for (let k = 1; k < m; k++) want.push(stops[i] + L * k / m); }   // denser next to the mouth
  const out = [];
  for (const w of want) {
    const q = path.reduce((m, c) => c.free && (!m || Math.abs(c.at - w) < Math.abs(m.at - w)) ? c : m, null);
    if (q && Math.abs(q.at - w) < p.screwPitch / 2 && out.every(o => Math.hypot(o.x - q.x, o.y - q.y) >= Math.max(0.4 * p.screwPitch, p.clr + 3))) out.push(q);
  }
  out.sort((a, b) => a.at - b.at);
  const gap = Math.max(out.length ? out[0].at : Infinity, ...out.map((q, i) => (out[i + 1] ? out[i + 1].at : end) - q.at));
  return { bolts: out.map(q => [q.x, q.y]), gap };
}

/* ---------- mouth ---------- */
function mouthOf(S, p) {
  const v = fromPath(S[0]), b = bbox(S);
  const exit = y => { let m = -Infinity; for (let i = 0; i < v.length; i++) { const a = v[i], c = v[(i + 1) % v.length]; if ((a[1] - y) * (c[1] - y) <= 0 && a[1] !== c[1]) m = Math.max(m, a[0] + (c[0] - a[0]) * (y - a[1]) / (c[1] - a[1])); } return m; };
  const N = 200, e = Array.from({ length: N + 1 }, (_, i) => { const y = b.y0 + 0.01 + (b.h - 0.02) * i / N; return [y, exit(y)]; });
  let k = e.reduce((m, q, i) => q[1] > e[m][1] + 1e-3 ? i : m, 0), lo = k, hi = k;
  while (lo > 0 && e[lo - 1][1] > b.x1 - 0.5) lo--; while (hi < N && e[hi + 1][1] > b.x1 - 0.5) hi++;
  const flat = e[hi][0] - e[lo][0] + 0.02, y = (e[hi][0] + e[lo][0]) / 2;
  let w = p.mouth > 0 ? p.mouth : Math.max(flat, 0.4 * b.h);
  w = Math.min(w, b.h);
  const x = Math.min(...e.filter(q => Math.abs(q[0] - y) <= w / 2 && isFinite(q[1])).map(q => q[1]));
  return { y, w, x, path: rect(x - 0.01, y - w / 2, b.x1 + 400, y + w / 2) };
}

/* ---------- mold ---------- */
function build(params, imported) {
  const p = Object.assign({}, DEFAULTS, params), S = outline(p, imported), warn = [];
  const cav = opened(S, p.rPocket), body = opened(off(S, p.wall, true), p.rOut), fb = bbox(body);
  if (!cav.length) throw Error('The outline is too thin for the pocket corner radius.');
  const pmma = opened(off(cav, -p.fit, true), p.rPmma);
  const M = mouthOf(S, p), pad = p.clr / 2 + 1.9, gone = [rect(M.x - 2, M.y - M.w / 2 - pad, fb.x1 + 400, M.y + M.w / 2 + pad)];
  const attempt = fanOut => { const E = electrodes(S, p, fb, fanOut), films = [E.bottom, E.top].filter(Boolean); return { E, films, fanOut, ...screws(S, p, gone, union([].concat(...films.map(f => off(f.cond, p.clr / 2 + 1))))) }; };
  let A = attempt(false);                                              // leads converge over the rim: shortest, as on D3
  if (A.gap > 1.7 * p.screwPitch) { const B = attempt(true); if (B.gap < 0.8 * A.gap) A = B; }   // else cross the rim straight, so screws fit between leads
  const { E, films, bolts, gap } = A;
  for (const f of films) f.holes = bolts.filter(q => inside(off(f.out, p.clr / 2), q[0], q[1])).map(q => circle(q[0], q[1], p.clr / 2 + 0.2));
  const frame = opened(diff(body, cav.concat([M.path])), 1);
  const groove = p.gasket ? inter(diff(off(cav, p.land + p.seal), off(cav, p.land)), frame) : [];
  const recB = E.bottom ? inter(off(E.bottom.out, 1), frame) : [], recT = E.top ? inter(off(E.top.out, 1), frame) : [];
  let push = [0, 0];
  { const inner = off(pmma, -p.push / 2 - 2); if (!inside(inner, 0, 0)) { let best = null; const b = bbox(S); for (let x = b.x0; x < b.x1; x += 2) for (let y = b.y0; y < b.y1; y += 2) if (inside(inner, x, y) && (!best || Math.hypot(x, y) < Math.hypot(...best))) best = [x, y]; push = best; } }

  /* air: ceilings that are flat or local high points when the mold stands mouth-up (+x up), outside the mouth */
  const trap = []; { const v = fromPath(S[0]), n = v.length, off_ = (x, y) => !(Math.abs(y - M.y) <= M.w / 2 + 0.3 && x > M.x - 1);
    for (let i = 0; i < n; i++) { const a = v[i], b = v[(i + 1) % n], c = v[(i + 2) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if ((b[1] - a[1]) / L > 0.966) for (let t = 0.5; t < L; t += 1) { const x = a[0] + (b[0] - a[0]) * t / L, y = a[1] + (b[1] - a[1]) * t / L; if (off_(x, y)) trap.push([x, y]); }
      else if (b[0] > a[0] && b[0] > c[0] && (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0 && off_(b[0], b[1])) trap.push(b); } }

  const Tc = p.floor + p.pmma + p.enc, stack = 2 * Tc + p.core, lens = [8, 10, 12, 14, 16, 18, 20, 22, 25, 30, 35, 40, 45, 50, 60];
  const screw = lens.filter(l => l <= stack - 0.5).pop();
  const aS = area(cav), gram = v => v / 1000 * p.density * (1 + p.waste / 100);
  const encV = 2 * aS * p.enc, coreV = (aS + M.w * p.wall / 2) * p.core;
  const m = { p, S, cav, body, pmma, frame, groove, recB, recT, bolts, push, mouth: M, E, trap, Tc, stack, screw, area: aS,
    encG: gram(encV), coreG: gram(coreV), encV, coreV, size: [fb.w, fb.h], total: p.core + 2 * p.enc };

  let at = 'mold'; const bad = (t, d) => warn.push({ level: 'bad', at, t, d }), note = (t, d) => warn.push({ level: 'note', at, t, d });
  const big = Math.max(fb.w, fb.h);
  if (big > 250) bad('Too big for a P1S', `The carriers are ${fb.w.toFixed(0)} × ${fb.h.toFixed(0)} mm. The bed is 256 mm.`);
  else if (big > 175) note('Needs the P1S', `The carriers are ${fb.w.toFixed(0)} × ${fb.h.toFixed(0)} mm, over the A1 mini's 180 mm bed.`);
  if (outerOnly(frame).length !== 1) bad('Frame is in several pieces', 'Make the mouth narrower, or the wall thicker.');
  at = 'outline';
  if (outerOnly(pmma).length !== 1) bad('PMMA insert splits or vanishes', 'The outline has a neck thinner than the PMMA corner radius allows.');
  if (area(S) - aS > 0.02 * area(S)) note('Small details are lost', `Rounding corners to ${p.rPocket} mm removes ${(100 * (1 - aS / area(S))).toFixed(0)}% of the area.`);
  at = 'mold';
  if (!push) note('No room for the push-out hole', `No spot fits a ${p.push} mm hole, so it is left out.`);
  if (trap.length > 2) note('Air can get trapped', 'The marked edges are flat or local high points with the mouth up. Rotate the outline or widen the mouth.');
  if (bolts.length < 4) bad('Too few screws', 'The mouth and the tails leave no room along the rim.');
  if (A.fanOut) { at = 'electrodes'; note('Tails converge outside the mold', 'That leaves room for screws between the leads, but makes the tails longer.'); at = 'mold'; }
  if (bolts.length >= 4 && gap > 1.7 * p.screwPitch) bad(`${gap.toFixed(0)} mm of rim has no screw`, 'The leads leave no room there, so it may leak. Use fewer lines, narrower leads or a wider pitch, or clamp it by hand.');
  if (p.wall < minWall(p)) bad('Wall too narrow for the gasket', `The groove and the inserts need ${minWall(p)} mm.`);
  if (p.tail2 === 'both' || p.tail2 === 'top') note('A tail leaves through the floor', 'The second top tail comes out under the mold when it stands mouth up. Raise the mold on two blocks and watch that side for leaks.');
  at = 'electrodes';
  if (!E.taxels.length) bad('No crossing fits in the skin', 'Lower the pitch or the edge distance.');
  else {
    const want = p.nx * p.ny;
    if (E.taxels.length < want) note(`${E.taxels.length} of ${want} crossings exist`, 'The rest of the grid falls outside the outline.');
    if (E.partial) note(`${E.partial} edge taxels are cut by the outline`, 'Their cell is smaller than one pitch, so expect a different baseline.');
    if (E.splits) bad(`${E.splits} lines are split by the shape`, `Only the longest part is kept, which loses ${E.lost} crossings.`);
    if (E.parasitic) note(`Leads cross ${E.parasitic} times outside the grid`, 'Those channels carry a fixed extra coupling. Rotating the outline can avoid it.');
    if (p.pitch / Math.SQRT2 - p.cw < 0.5 || p.tp - p.cw < 0.5 || p.pitch - p.ew < 1) bad('Conductors are too close', 'Less than 0.5 mm remains between neighbours in the fan-in or the tail.');
    if (Math.max(p.slit !== 'none' ? p.slitW : 0, p.holes ? p.holeD : 0) > p.pitch - p.ew - 1.6) note('Film cuts are clipped', 'They are trimmed to stay 0.8 mm away from the ink.');
    const sheet = Math.max(...films.flatMap(f => stencil(m, f, false).size));
    if (sheet > 175) note(sheet > 250 ? 'Stencil does not fit a P1S' : 'Stencil needs the P1S', `It is ${sheet.toFixed(0)} mm long. Shorten the tails or the stencil margin.`);
    if (p.slit === 'open' && p.tail2 !== 'none') note('Slits stay closed on films with two tails', 'There is no free end to open them at.');
    if (p.slit === 'none' && !p.holes) note('Nothing anchors the films', 'Without slits or holes, the silicone cannot pass through the TPU.');
    if (p.nx > 21 || p.ny > 12) note('More lines than the MUCA reads', 'As far as I know the original board takes 21 × 12.');
  }
  m.warn = warn;
  return m;
}

/* ---------- solids ---------- */
const EPS = 1e-6;
/* features: [z0, z1, region(zMid)] evaluated on slabs cut at every given z. */
function slabs(zs, region) {
  zs = [...new Set(zs.map(z => +z.toFixed(4)))].sort((a, b) => a - b);
  const out = []; for (let i = 0; i + 1 < zs.length; i++) if (zs[i + 1] - zs[i] > EPS) out.push({ z0: zs[i], z1: zs[i + 1], r: region((zs[i] + zs[i + 1]) / 2) });
  return out;
}
const ramp = (a, b) => { const o = [], n = Math.max(1, Math.round(Math.abs(b - a) / 0.1)); for (let i = 0; i <= n; i++) o.push(a + (b - a) * i / n); return o; };
const chamfer = (z, H, c0, c1) => Math.max(0, c0 - z, c1 - (H - z));   // 45°, in 0.1 mm steps: what a 0.1 mm layer prints anyway

/* Printed rim up. Gasket groove and tail recess are cut in the rim, so nothing shallow faces the bed. */
function carrier(m, withInserts, flip, plain) {
  const p = m.p, H = m.Tc, f = flip ? mirrorY : (x => x), o = f(m.body), pk = f(m.cav), b = m.bolts.map(q => flip ? [q[0], -q[1]] : q), r = (withInserts ? p.ins : p.clr) / 2, top = withInserts ? 0.5 : 0.3;
  const rec = p.rec ? f(flip ? m.recT : m.recB) : [], gr = f(m.groove), gd = p.gasket ? p.gk - p.proud : 0, deep = gd + p.film, both = gr.length && rec.length ? inter(gr, rec) : [];
  const shallow = [p.rec, gd, p.gasket ? deep : 0].filter(x => x > 0).map(x => H - x);
  return slabs([0, p.floor, H, ...shallow].concat(plain ? [] : [...ramp(0, 0.5), ...ramp(H - 0.5, H)]), z => {
    const hr = r + (plain ? 0 : chamfer(z, H, 0.3, top)), d = H - z;
    let cut = b.map(q => circle(q[0], q[1], hr));
    if (z > p.floor) cut = cut.concat(pk); else if (m.push) cut.push(circle(m.push[0], flip ? -m.push[1] : m.push[1], p.push / 2));
    if (d < p.rec) cut = cut.concat(rec);
    if (d < gd) cut = cut.concat(gr); else if (d < deep) cut = cut.concat(both);   // the film runs over the strip, so the groove is deeper there
    return diff(off(o, plain ? 0 : -chamfer(z, H, 0.5, 0.5), true), union(cut));
  });
}
function frameSolid(m, plain) {
  const p = m.p, H = p.core;
  return slabs(plain ? [0, H] : [...ramp(0, 0.3), ...ramp(H - 0.3, H)], z => {
    const c = plain ? 0 : chamfer(z, H, 0.3, 0.3);
    return diff(c ? inter(m.frame, off(m.body, -c, true)) : m.frame, union(m.bolts.map(q => circle(q[0], q[1], p.clr / 2 + c))));   // only the outside edge is chamfered: the cavity edge seals
  });
}
const prism = (r, t) => [{ z0: 0, z1: t, r: union(r) }];
function stencil(m, f, mirrored) {
  const p = m.p, flip = mirrored ? mirrorY : (x => x), cond = flip(off(f.cond, p.grow)), b = bbox(cond), wide = b.w < b.h;
  let hx = b.w / 2 + p.stM, hy = b.h / 2 + p.stM; if (wide) hx = Math.max(hx, p.stW / 2); else hy = Math.max(hy, p.stW / 2);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  return { r: diff([rect(cx - hx, cy - hy, cx + hx, cy + hy)], cond), size: [2 * hx, 2 * hy] };
}

/* Watertight mesh of a slab stack: neighbours share vertices at each interface, so there are no T-junctions. */
function mesh(st) {
  const tri = [], q = (v, z) => [v.X / K, v.Y / K, z], push = (a, b, c) => tri.push(a, b, c);
  /* offsets of the same curve land 1 µm apart from slab to slab: weld everything closer than 8 µm to one vertex first */
  const G = 8, cells = new Map(), weld = v => {
    const cx = Math.floor(v.X / G), cy = Math.floor(v.Y / G);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const c = cells.get((cx + i) + ',' + (cy + j)); if (c && Math.hypot(c.X - v.X, c.Y - v.Y) < G) return c; }
    const n = { X: v.X, Y: v.Y }; cells.set(cx + ',' + cy, n); return n;
  };
  const ringOf = p => { const o = []; for (const v of p) { const w = weld(v); if (o[o.length - 1] !== w) o.push(w); } while (o.length > 1 && o[0] === o[o.length - 1]) o.pop(); return o; };
  const welded = ps => ps.map(ringOf).filter(p => p.length > 2);
  st = st.filter(s => s.r.length).map(s => ({ z0: s.z0, z1: s.z1, r: welded(union(welded(s.r))) }));
  for (let i = st.length - 1; i > 0; i--) if (Math.abs(st[i].z0 - st[i - 1].z1) < EPS && area(diff(st[i].r, st[i - 1].r)) < 1e-6 && area(diff(st[i - 1].r, st[i].r)) < 1e-6) st.splice(i - 1, 2, { z0: st[i - 1].z0, z1: st[i].z1, r: st[i - 1].r });
  const tree = (type, a, b) => { const c = new C.Clipper(), t = new C.PolyTree(); c.PreserveCollinear = true; c.AddPaths(a, C.PolyType.ptSubject, true); if (b.length) c.AddPaths(b, C.PolyType.ptClip, true); c.Execute(type, t, 1, 1); return C.JS.PolyTreeToExPolygons(t).map(e => ({ outer: ringOf(e.outer), holes: e.holes.map(ringOf).filter(h => h.length > 2) })).filter(e => e.outer.length > 2); };
  function nodes(lists) { const s = new Map(); for (const l of lists) for (const p of l) for (const v of p) s.set(v.X + ',' + v.Y, v); return [...s.values()].sort((a, b) => a.X - b.X); }
  function on(a, b, N) {                                               // nodes strictly inside edge a-b, within the weld distance, in order
    const T = G, x0 = Math.min(a.X, b.X) - T, x1 = Math.max(a.X, b.X) + T, y0 = Math.min(a.Y, b.Y) - T, y1 = Math.max(a.Y, b.Y) + T, dx = b.X - a.X, dy = b.Y - a.Y, L2 = dx * dx + dy * dy, L = Math.sqrt(L2), out = [];
    let lo = 0, hi = N.length; while (lo < hi) { const m = (lo + hi) >> 1; if (N[m].X < x0) lo = m + 1; else hi = m; }
    for (; lo < N.length && N[lo].X <= x1; lo++) { const v = N[lo]; if (v.Y < y0 || v.Y > y1) continue; const t = ((v.X - a.X) * dx + (v.Y - a.Y) * dy) / L2; if (t > 0 && t < 1 && Math.abs((v.X - a.X) * dy - (v.Y - a.Y) * dx) / L <= T && !(v.X === a.X && v.Y === a.Y) && !(v.X === b.X && v.Y === b.Y)) out.push([t, v]); }
    return out.sort((m, n) => m[0] - n[0]).map(o => o[1]);
  }
  /* node every region against every vertex of the stack, so shared edges are the same polyline before any boolean */
  for (let pass = 0; pass < 2; pass++) { const N = nodes(st.map(s => s.r)); st.forEach(s => { s.r = s.r.map(p => ringOf(p.flatMap((a, i) => [a, ...on(a, p[(i + 1) % p.length], N)]))).filter(p => p.length > 2); }); }
  const gl = new Tess.GluTesselator(), E = Tess.gluEnum; let sink;
  gl.gluTessCallback(E.GLU_TESS_VERTEX_DATA, v => sink.push(v));
  gl.gluTessCallback(E.GLU_TESS_EDGE_FLAG, () => {});                  // forces plain triangles
  gl.gluTessCallback(E.GLU_TESS_COMBINE, (c, data) => data[0]);        // coincident corners: reuse the vertex
  gl.gluTessProperty(E.GLU_TESS_WINDING_RULE, Tess.windingRule.GLU_TESS_WINDING_NONZERO);
  gl.gluTessNormal(0, 0, 1);
  function cap(exs, N, z, up) {
    for (const ex of exs) {
      sink = []; gl.gluTessBeginPolygon(sink);
      for (const ring of [ex.outer, ...ex.holes]) { gl.gluTessBeginContour(); ring.forEach((a, i) => { for (const v of [a, ...on(a, ring[(i + 1) % ring.length], N)]) gl.gluTessVertex([v.X, v.Y, 0], v); }); gl.gluTessEndContour(); }
      gl.gluTessEndPolygon();
      for (let i = 0; i < sink.length; i += 3) { const a = sink[i], b = sink[i + 1], c = sink[i + 2]; if (a === b || b === c || a === c) continue; push(q(a, z), q(up ? b : c, z), q(up ? c : b, z)); }
    }
  }
  const I = []; for (let i = 0; i <= st.length; i++) {
    const a = st[i - 1] && st[i - 1].r || [], b = st[i] && st[i].r || [], up = a.length ? tree(ctDifference, a, b) : [], dn = b.length ? tree(ctDifference, b, a) : [];
    I.push({ up, dn, N: nodes([a, b, ...up.concat(dn).map(e => [e.outer, ...e.holes])]) });
  }
  st.forEach((s, i) => {
    cap(I[i].dn, I[i].N, s.z0, false); cap(I[i + 1].up, I[i + 1].N, s.z1, true);
    const key = (a, b) => a.X + ',' + a.Y + ',' + b.X + ',' + b.Y, has = new Map(), cancel = new Map();
    for (const ring of s.r) ring.forEach((a, k) => { const e = key(a, ring[(k + 1) % ring.length]); has.set(e, (has.get(e) || 0) + 1); });
    for (const ring of s.r) ring.forEach((a, k) => {
      const b = ring[(k + 1) % ring.length], fwd = key(a, b), rev = key(b, a);
      if (!cancel.has(fwd)) cancel.set(fwd, Math.min(has.get(fwd), has.get(rev) || 0));
      if (cancel.get(fwd) > 0) { cancel.set(fwd, cancel.get(fwd) - 1); return; }   // zero-width slit: the two walls cancel
      const B = [a, ...on(a, b, I[i].N), b], T = [a, ...on(a, b, I[i + 1].N), b], L = (v) => (v.X - a.X) * (b.X - a.X) + (v.Y - a.Y) * (b.Y - a.Y);
      let x = 0, y = 0; while (x < B.length - 1 || y < T.length - 1) {
        if (y === T.length - 1 || (x < B.length - 1 && L(B[x + 1]) <= L(T[y + 1]))) { push(q(B[x], s.z0), q(B[x + 1], s.z0), q(T[y], s.z1)); x++; }
        else { push(q(B[x], s.z0), q(T[y + 1], s.z1), q(T[y], s.z1)); y++; }
      }
    });
  });
  const f = new Float32Array(tri.length * 3); tri.forEach((v, i) => f.set(v, 3 * i));
  return f;
}
const volume = st => st.reduce((s, b) => s + area(b.r) * (b.z1 - b.z0), 0);

/* ---------- writers ---------- */
function stl(f) {
  const n = f.length / 9, b = new ArrayBuffer(84 + 50 * n), d = new DataView(b); d.setUint32(80, n, true);
  for (let i = 0, o = 84; i < n; i++, o += 50) {
    const t = f.subarray(9 * i, 9 * i + 9), u = [t[3] - t[0], t[4] - t[1], t[5] - t[2]], w = [t[6] - t[0], t[7] - t[1], t[8] - t[2]];
    const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...c) || 1;
    for (let k = 0; k < 3; k++) d.setFloat32(o + 4 * k, c[k] / l, true);
    for (let k = 0; k < 9; k++) d.setFloat32(o + 12 + 4 * k, t[k], true);
  }
  return new Uint8Array(b);
}
/* layers: [{name, color, paths}] -> R12 DXF in mm, closed polylines */
function dxf(layers) {
  const o = [], g = (c, v) => o.push(c, v), n = v => (v / K).toFixed(4);
  g(0, 'SECTION'); g(2, 'HEADER'); g(9, '$ACADVER'); g(1, 'AC1009'); g(9, '$INSUNITS'); g(70, 4); g(0, 'ENDSEC');
  g(0, 'SECTION'); g(2, 'TABLES'); g(0, 'TABLE'); g(2, 'LAYER'); g(70, layers.length);
  for (const l of layers) { g(0, 'LAYER'); g(2, l.name); g(70, 0); g(62, l.color); g(6, 'CONTINUOUS'); }
  g(0, 'ENDTAB'); g(0, 'ENDSEC'); g(0, 'SECTION'); g(2, 'ENTITIES');
  for (const l of layers) for (const p of l.paths) {
    g(0, 'POLYLINE'); g(8, l.name); g(66, 1); g(10, '0.0'); g(20, '0.0'); g(30, '0.0'); g(70, 1);
    for (const v of p) { g(0, 'VERTEX'); g(8, l.name); g(10, n(v.X)); g(20, n(v.Y)); g(30, '0.0'); }
    g(0, 'SEQEND'); g(8, l.name);
  }
  g(0, 'ENDSEC'); g(0, 'EOF');
  return o.join('\n') + '\n';
}
function gerber(paths, fn) {
  const c = v => `X${v.X * 1000}Y${v.Y * 1000}`, o = ['G04 Skin-on2 mold maker*', `%TF.FileFunction,${fn}*%`, '%FSLAX46Y46*%', '%MOMM*%', '%LPD*%', 'G01*'];
  for (const p of paths) { o.push(C.Clipper.Orientation(p) ? '%LPD*%' : '%LPC*%', 'G36*', c(p[0]) + 'D02*'); for (const v of p.slice(1).concat([p[0]])) o.push(c(v) + 'D01*'); o.push('G37*'); }
  return o.concat('M02*').join('\n') + '\n';
}
const shift = (ps, dx, dy) => mapPts(ps, (x, y) => [x + dx * K, y + dy * K]);
const sideBySide = (ps, gap) => ps.concat(shift(ps, bbox(ps).w + gap, 0));

/* Everything to fabricate. Films are drawn looking at the ink side. */
function files(m) {
  const p = m.p, k = p.kerf / 2, out = [], add = (name, kind, qty, what, show, data) => out.push({ name, kind, qty, what, show, data });
  const cut = ps => off(ps, k, true);
  add('cut/PMMA_insert_x2.dxf', 'dxf', 2, `${p.pmma} mm PMMA, laser`, ['pb', 'pt'], () => dxf([{ name: 'CUT', color: 1, paths: sideBySide(cut(m.pmma), 4) }]));
  if (p.gasket) add('cut/Seal_strip_x2.dxf', 'dxf', 2, `${p.gk} mm TPU film`, ['sb', 'st'], () => dxf([{ name: 'CUT', color: 1, paths: sideBySide(cut(m.groove), 4) }]));
  add('print/Carrier_bottom_inserts.stl', 'stl', 1, 'PLA, pocket up', ['cb'], () => stl(mesh(carrier(m, true, false))));
  add('print/Carrier_top.stl', 'stl', 1, 'PLA, pocket up, flips over when closing', ['ct'], () => stl(mesh(carrier(m, false, true))));
  add('print/Frame.stl', 'stl', 1, 'PLA, flat on both faces', ['fr'], () => stl(mesh(frameSolid(m))));
  for (const [key, f, mir] of [['bottom', m.E.bottom, p.ink === 'out'], ['top', m.E.top, p.ink === 'core']]) if (f) {
    const v = mir ? mirrorY : (x => x), s = stencil(m, f, mir);
    add(`electrodes/Film_${key}.dxf`, 'dxf', 1, `${p.film} mm TPU: cut layer and ink layer`, { cut: v(diff(f.out, f.relief.concat(f.holes))), ink: v(f.cond) }, () => dxf([{ name: 'CUT', color: 1, paths: v(cut(diff(f.out, f.relief.concat(f.holes)))) }, { name: 'INK', color: 5, paths: v(f.cond) }]));
    add(`electrodes/Ink_${key}.gbr`, 'gbr', 1, 'Gerber for the Voltera', { ink: v(f.cond) }, () => gerber(v(f.cond), 'Copper,L1,Top'));
    add(`electrodes/Stencil_${key}.stl`, 'stl', 1, `${p.stT} mm sheet, ${s.size.map(x => x.toFixed(0)).join(' × ')} mm`, { cut: s.r }, () => stl(mesh(prism(s.r, p.stT))));
    add(`electrodes/Stencil_${key}.dxf`, 'dxf', 1, 'Same stencil, to cut', { cut: s.r }, () => dxf([{ name: 'CUT', color: 1, paths: s.r }]));
  }
  return out;
}

/* ---------- DXF import ---------- */
function readDxf(txt) {
  const L = txt.split(/\r\n|\r|\n/), g = []; for (let i = 0; i + 1 < L.length; i += 2) g.push([parseInt(L[i], 10), L[i + 1].trim()]);
  let unit = 1; const u = g.findIndex(q => q[0] === 9 && q[1] === '$INSUNITS'); if (u >= 0) unit = { 1: 25.4, 2: 304.8, 5: 10, 6: 1000 }[+g[u + 1][1]] || 1;
  let i = g.findIndex((q, k) => q[0] === 2 && q[1] === 'ENTITIES' && g[k - 1] && g[k - 1][1] === 'SECTION'); if (i < 0) throw Error('This DXF has no ENTITIES section.');
  const ents = []; for (i++; i < g.length && g[i][1] !== 'ENDSEC'; i++) { if (g[i][0] === 0) ents.push({ t: g[i][1], d: [] }); else if (ents.length) ents[ents.length - 1].d.push(g[i]); }
  const get = (e, c, d = 0) => { const q = e.d.find(x => x[0] === c); return q ? parseFloat(q[1]) : d; }, all = (e, c) => e.d.filter(x => x[0] === c).map(x => parseFloat(x[1]));
  const arc = (cx, cy, r, a0, a1) => { const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / (2 * Math.acos(1 - Math.min(0.5, 0.01 / (r * unit)))))); return Array.from({ length: n + 1 }, (_, k) => { const a = a0 + (a1 - a0) * k / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }); };
  const bulged = (v, closed) => { const o = []; v.forEach((a, k) => { const b = v[k + 1] || (closed ? v[0] : null); o.push([a[0], a[1]]); if (b && a[2]) { const th = 4 * Math.atan(a[2]), dx = b[0] - a[0], dy = b[1] - a[1], c = Math.hypot(dx, dy), h = c / 2 / Math.tan(th / 2), cx = (a[0] + b[0]) / 2 - dy / c * h, cy = (a[1] + b[1]) / 2 + dx / c * h, s = Math.atan2(a[1] - cy, a[0] - cx); o.push(...arc(cx, cy, Math.hypot(a[0] - cx, a[1] - cy), s, s + th).slice(1, -1)); } }); if (closed) o.push(o[0]); return o; };
  const segs = [], skipped = new Set(), D = Math.PI / 180; let poly = null;
  for (const e of ents) {
    if (e.t === 'LINE') segs.push([[get(e, 10), get(e, 20)], [get(e, 11), get(e, 21)]]);
    else if (e.t === 'CIRCLE') segs.push(arc(get(e, 10), get(e, 20), get(e, 40), 0, 2 * Math.PI));
    else if (e.t === 'ARC') { let a = get(e, 50) * D, b = get(e, 51) * D; if (b <= a) b += 2 * Math.PI; segs.push(arc(get(e, 10), get(e, 20), get(e, 40), a, b)); }
    else if (e.t === 'LWPOLYLINE') { const v = []; for (const [c, x] of e.d) { if (c === 10) v.push([parseFloat(x), 0, 0]); else if (c === 20 && v.length) v[v.length - 1][1] = parseFloat(x); else if (c === 42 && v.length) v[v.length - 1][2] = parseFloat(x); } segs.push(bulged(v, get(e, 70) & 1)); }
    else if (e.t === 'POLYLINE') poly = { v: [], c: get(e, 70) & 1 };
    else if (e.t === 'VERTEX' && poly) poly.v.push([get(e, 10), get(e, 20), get(e, 42)]);
    else if (e.t === 'SEQEND' && poly) { segs.push(bulged(poly.v, poly.c)); poly = null; }
    else if (e.t === 'ELLIPSE') { const mx = get(e, 11), my = get(e, 21), k = get(e, 40, 1), a = get(e, 41), b = get(e, 42, 2 * Math.PI), n = 180; segs.push(Array.from({ length: n + 1 }, (_, j) => { const t = a + ((b <= a ? b + 2 * Math.PI : b) - a) * j / n; return [get(e, 10) + mx * Math.cos(t) - my * k * Math.sin(t), get(e, 20) + my * Math.cos(t) + mx * k * Math.sin(t)]; })); }
    else if (e.t === 'SPLINE') { const d = get(e, 71, 3), U = all(e, 40), X = all(e, 10), Y = all(e, 20), W = all(e, 41), n = X.length; if (n < d + 1 || U.length < n + d + 1) { skipped.add('SPLINE without control points'); continue; }
      const N = Math.max(60, 16 * n); segs.push(Array.from({ length: N + 1 }, (_, j) => { const t = U[d] + (U[n] - U[d]) * Math.min(j / N, 1 - 1e-9); let s = d; while (s < n - 1 && t >= U[s + 1]) s++; const q = []; for (let k = 0; k <= d; k++) { const w = W[s - d + k] || 1; q.push([X[s - d + k] * w, Y[s - d + k] * w, w]); } for (let r = 1; r <= d; r++) for (let k = d; k >= r; k--) { const z = k + s - d, den = U[z + d - r + 1] - U[z], al = den ? (t - U[z]) / den : 0; q[k] = q[k].map((v, h) => (1 - al) * q[k - 1][h] + al * v); } return [q[d][0] / q[d][2], q[d][1] / q[d][2]]; })); }
    else skipped.add(e.t);
  }
  return { loops: chain(segs.map(s => s.map(q => [q[0] * unit, q[1] * unit]))), skipped: [...skipped], unit };
}
/* Join open pieces end to end (0.1 mm tolerance). Returns closed loops. */
function chain(segs) {
  const T = 0.1, near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < T, done = []; segs = segs.filter(s => s.length > 1);
  while (segs.length) {
    let c = segs.shift().slice();
    for (;;) {
      if (c.length > 3 && near(c[0], c[c.length - 1])) { c.pop(); done.push(c); break; }
      const e = c[c.length - 1], i = segs.findIndex(s => near(s[0], e) || near(s[s.length - 1], e)); if (i < 0) break;
      const s = segs.splice(i, 1)[0]; c = c.concat((near(s[0], e) ? s : s.slice().reverse()).slice(1));
    }
  }
  return done;
}
function pick(loops) {                                                 // the outline is the largest loop
  const A = l => Math.abs(l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0) / 2);
  if (!loops.length) throw Error('No closed outline found. Join the curves into one closed contour and try again.');
  return { pts: loops.reduce((m, l) => A(l) > A(m) ? l : m), others: loops.length - 1 };
}

return { DEFAULTS, minWall, build, files, carrier, frameSolid, stencil, prism, mesh, stl, dxf, gerber, volume, area, bbox, off, union, diff, inter, opened, outline, thin, fitGrid, readDxf, chain, pick, fromPath, mirrorY, outerOnly };
});
