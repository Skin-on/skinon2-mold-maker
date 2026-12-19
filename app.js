/* Skin-on2 mold maker: interface. Geometry lives in core.js. */
{
'use strict';
const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'reskin-mold-2', OLD = 'reskin-mold-1', num = (v, d = 0) => Number(v).toFixed(d);

/* key, label, unit, min, max, step, or options */
const FIELDS = {
  outline: [['w', 'Width', 'mm', 15, 400, 1], ['h', 'Height', 'mm', 15, 400, 1], ['r', 'Corner radius', 'mm', 0, 100, 1], ['angle', 'Rotation', '°', -180, 180, 5]],
  mold: [['core', 'Core thickness', 'mm', 1.5, 30, .5], ['enc', 'Outer layer, each side', 'mm', .3, 5, .1], ['pmma', 'PMMA sheet', 'mm', 1, 10, .5], ['wall', 'Wall width', 'mm', 6, 25, .5], ['screwPitch', 'Max screw spacing', 'mm', 10, 60, 1], ['mouth', 'Pour mouth (0 = auto)', 'mm', 0, 400, 1], ['gasket', 'Gasket', [[false, 'None'], [true, 'In carriers']]]],
  mold2: [['gk', 'Strip thickness', 'mm', .1, 1, .05], ['proud', 'Strip stands proud', 'mm', 0, .3, .01], ['seal', 'Strip width', 'mm', 1, 8, .5], ['land', 'Pocket to groove', 'mm', 0, 5, .1], ['rec', 'Tail recess in rim', 'mm', 0, 1, .05], ['fit', 'PMMA gap per side', 'mm', 0, 1, .05], ['kerf', 'Laser kerf', 'mm', 0, .5, .01], ['floor', 'Carrier floor', 'mm', 1, 10, .5], ['ins', 'Insert hole', 'mm', 3, 6, .1], ['clr', 'Screw hole', 'mm', 3, 5, .1]],
  el: [['nx', 'Bottom film lines', '', 1, 40, 1], ['ny', 'Top film lines', '', 1, 40, 1], ['pitch', 'Pitch', 'mm', 2, 30, .5], ['ew', 'Line width', 'mm', .2, 10, .1], ['inset', 'Distance to skin edge', 'mm', 1, 30, .5], ['ink', 'Ink faces', [['core', 'The core'], ['out', 'The outside']]], ['tail2', 'Second tail, mirrored', [['none', 'None'], ['both', 'Both films'], ['bottom', 'Bottom film'], ['top', 'Top film']]]],
  cuts: [['slit', 'Slit between traces', [['closed', 'Closed ends'], ['open', 'Open far end'], ['none', 'None']]], ['slitW', 'Slit width', 'mm', .1, 15, .1], ['holes', 'Interlock holes', [[true, 'Yes'], [false, 'No']]], ['holeD', 'Hole diameter', 'mm', .5, 15, .5]],
  el2: [['tp', 'Connector pitch', 'mm', .5, 10, .01], ['cw', 'Tail trace width', 'mm', .2, 5, .01], ['tailOut', 'Tail outside the mold', 'mm', 5, 150, 1], ['film', 'Film thickness', 'mm', .02, .5, .01], ['margin', 'Film margin around ink', 'mm', .5, 10, .1], ['stT', 'Stencil thickness', 'mm', .05, 1, .05], ['stW', 'Stencil width, min', 'mm', 30, 250, 1], ['stM', 'Stencil margin', 'mm', 5, 60, 1], ['grow', 'Stencil opening offset', 'mm', -.5, .5, .01], ['density', 'Silicone density', 'g/cm³', .8, 2, .01], ['waste', 'Extra silicone', '%', 0, 100, 5], ['pot', 'Working time', 'min', 1, 240, 1]],
};
const ALL = Object.values(FIELDS).flat(), PRESET = { T3: ['rect', 54, 54, 0, '54 mm square'], rect: ['rect', 90, 54, 6, 'Rectangle'], circle: ['ellipse', 80, 80, 0, 'Circle'], hex: ['hex', 90, 78, 3, 'Hexagon'] };

/* ---------- state ---------- */
let st = { p: { ...Core.DEFAULTS }, file: null, fileName: '', step: 0, done: {}, end: 0, stage: 'outline' }, m = null, tab = 'skin', explode = 0.55, dirty3d = true;
const STAGES = ['outline', 'electrodes', 'mold', 'files', 'build'];
const clean = (p, stored) => {                                          // settings can come from storage or a file: keep known keys, right types, in range
  const o = { ...Core.DEFAULTS };
  if (p && p.relief !== undefined && p.slit === undefined) p = { ...p, slit: p.relief === 'slits' ? 'closed' : 'none', slitW: p.reliefW, holes: p.relief === 'holes', holeD: p.reliefW };   // settings saved by v1
  if (p && p.tail2 === undefined && p.gasket) p = stored ? { ...p, gasket: false } : { ...p, wall: Math.max(p.wall || 8, 9) };   // before the groove moved into the carriers
  for (const [k, , u, lo, hi] of ALL) { if (p == null || p[k] === undefined) continue; if (Array.isArray(u)) { if (u.some(x => x[0] === p[k])) o[k] = p[k]; } else if (Number.isFinite(+p[k])) o[k] = Math.min(hi, Math.max(lo, +p[k])); }
  if (p && ['rect', 'ellipse', 'hex', 'file'].includes(p.shape)) o.shape = p.shape;
  o.nx = Math.round(o.nx); o.ny = Math.round(o.ny); return o;
};
const goodPts = f => Array.isArray(f) && f.length > 2 && f.length < 20000 && f.every(q => Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1])) ? f : null;
function restore(s, stored) { if (!s || typeof s !== 'object') return; st.p = clean(s.p, stored); st.file = goodPts(s.file); st.fileName = String(s.fileName || ''); if (STAGES.includes(s.stage)) st.stage = s.stage; st.step = Math.min(8, Math.max(0, s.step | 0)); st.done = s.done && typeof s.done === 'object' ? s.done : {}; st.end = +s.end || 0; if (st.p.shape === 'file' && !st.file) st.p.shape = 'rect'; }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* private mode: nothing to remember */ } };
try { let s = JSON.parse(localStorage.getItem(KEY)); if (!s && (s = JSON.parse(localStorage.getItem(OLD)))) { delete s.p.relief; delete s.p.reliefW; s.done = {}; } restore(s, true); } catch (e) { /* unreadable: start from T3 */ }
window.claude?.hot?.snapshot?.(() => st);

/* ---------- controls ---------- */
for (const [g, fs] of Object.entries(FIELDS)) document.querySelector(`[data-g=${g}]`).innerHTML = fs.map(([k, l, u, lo, hi, s]) => `<label class="f" data-k="${k}"><span>${l}</span><div>${Array.isArray(u) ? `<select id="p-${k}">${u.map(o => `<option value="${o[0]}">${o[1]}</option>`).join('')}</select>` : `<input id="p-${k}" type="number" inputmode="decimal" min="${lo}" max="${hi}" step="${s}">${u ? `<i>${u}</i>` : ''}`}</div></label>`).join('');
$('presets').innerHTML = Object.entries(PRESET).map(([k, v]) => `<button data-s="${k}">${v[4]}</button>`).join('');
$('drop').onclick = () => $('file').click();
const fileW = () => { const b = Core.bbox([st.file.map(q => ({ X: q[0] * 1000, Y: q[1] * 1000 }))]); return b; };
function fill() {
  const p = st.p;
  for (const [k, , u] of ALL) { const e = $('p-' + k); if (e !== document.activeElement) e.value = String(p[k]); e.removeAttribute('aria-invalid'); }
  const hide = { h: p.shape === 'file', r: p.shape === 'file' || p.shape === 'ellipse', gk: !p.gasket, proud: !p.gasket, seal: !p.gasket, land: !p.gasket, slitW: p.slit === 'none', holeD: !p.holes };
  document.querySelectorAll('.f').forEach(e => e.hidden = !!hide[e.dataset.k]);
  document.querySelectorAll('#presets button').forEach(b => { const v = PRESET[b.dataset.s]; b.setAttribute('aria-pressed', b.dataset.s === 'T3' ? p.shape === 'rect' && p.w === 54 && p.h === 54 && !p.r : b.dataset.s === 'rect' ? p.shape === 'rect' && !(p.w === 54 && p.h === 54 && !p.r) : p.shape === v[0]); });
}
let wait; const soon = () => { clearTimeout(wait); wait = setTimeout(run, 140); };
$('panel').addEventListener('input', e => {
  const k = e.target.id.startsWith('p-') && e.target.id.slice(2); if (!k) return;
  const f = ALL.find(x => x[0] === k); let v = e.target.value;
  if (Array.isArray(f[2])) v = f[2].find(o => String(o[0]) === v)[0];
  else { const ok = v !== '' && Number.isFinite(+v) && +v >= f[3] && +v <= f[4] && (f[5] !== 1 || k !== 'nx' && k !== 'ny' || Number.isInteger(+v)); e.target.setAttribute('aria-invalid', !ok); if (!ok) return; v = +v; }
  st.p[k] = v; if (k === 'gasket' && v) st.p.wall = Math.max(st.p.wall, Core.minWall(st.p)); soon();
});
$('panel').addEventListener('change', e => { if (e.target.getAttribute('aria-invalid') === 'true') fill(); });
$('presets').onclick = e => {
  const s = e.target.dataset.s; if (!s) return;
  const [shape, w, h, r] = PRESET[s]; Object.assign(st.p, { shape, w, h, r, angle: 0, mouth: 0 }); $('filemsg').textContent = '';
  if (s === 'T3') Object.assign(st.p, { nx: 5, ny: 5, pitch: 8 }); else autofit();
  run();
};
function autofit() { try { Object.assign(st.p, Core.fitGrid(Core.outline(st.p, st.file), st.p)); } catch (e) { /* run() reports it */ } }
$('fit').onclick = () => { autofit(); run(); };
$('reset').onclick = () => { st.p = { ...Core.DEFAULTS }; $('filemsg').textContent = ''; run(); };

/* ---------- import ---------- */
function readSvg(txt) {
  const doc = new DOMParser().parseFromString(txt, 'image/svg+xml'), root = doc.documentElement; if (doc.querySelector('parsererror') || root.localName !== 'svg') throw Error('This file is not a readable SVG.');
  const vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number), wm = /^([\d.]+)\s*(mm|cm|in|pt|px)?$/.exec((root.getAttribute('width') || '').trim()), U = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, px: 25.4 / 96 };
  let k = U.px, sure = false; if (wm) { const u = U[wm[2] || 'px']; k = vb.length === 4 && vb[2] > 0 ? wm[1] * u / vb[2] : u; sure = !!wm[2] && wm[2] !== 'px'; }
  const NS = 'http://www.w3.org/2000/svg', live = document.createElementNS(NS, 'svg'); live.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden'; document.body.append(live);
  const segs = [];
  try {
    const els = [...root.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line')].filter(e => !e.closest('defs,clipPath,mask,symbol,pattern,marker')).slice(0, 400);
    for (const e of els) {
      const c = document.createElementNS(NS, e.localName); for (const a of ['d', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'points', 'x1', 'y1', 'x2', 'y2']) if (e.hasAttribute(a)) c.setAttribute(a, e.getAttribute(a));
      let g = c; for (let q = e; q && q !== doc; q = q.parentNode) { const t = q !== root && q.getAttribute && q.getAttribute('transform'); if (t) { const w = document.createElementNS(NS, 'g'); w.setAttribute('transform', t); w.append(g); g = w; } }
      live.append(g);
      let M = c.getCTM ? DOMMatrix.fromMatrix(c.getCTM()) : new DOMMatrix(); const L = c.getTotalLength(); if (!(L > 0)) { g.remove(); continue; }
      const sc = Math.sqrt(Math.abs(M.a * M.d - M.b * M.c)) * k || k, N = Math.min(6000, Math.max(300, Math.ceil(L * sc / 0.05))), stepMm = L * sc / N; let run = [];
      for (let i = 0; i <= N; i++) { const q = c.getPointAtLength(L * i / N), x = (M.a * q.x + M.c * q.y + M.e) * k, y = -(M.b * q.x + M.d * q.y + M.f) * k, z = run[run.length - 1]; if (z && Math.hypot(x - z[0], y - z[1]) > 4 * stepMm + 0.01) { segs.push(run); run = []; } run.push([x, y]); }   // a jump means a new subpath
      segs.push(run); g.remove();
    }
  } finally { live.remove(); }
  return { loops: Core.chain(segs), sure, skipped: [] };
}
async function take(f) {
  const msg = $('filemsg'); msg.className = ''; if (!f) return;
  try {
    if (f.size > 8e6) throw Error('That file is over 8 MB. Export only the outline.');
    const txt = await f.text(), svg = /\.svg$/i.test(f.name) || /^\s*<(\?xml|svg|!)/i.test(txt), r = svg ? readSvg(txt) : Core.readDxf(txt), o = Core.pick(r.loops);
    st.file = o.pts; st.fileName = f.name; const b = fileW(); if (b.w < 5 || b.w > 2000) r.sure = false;
    Object.assign(st.p, { shape: 'file', w: Math.min(400, Math.max(15, +b.w.toFixed(2))), angle: 0, mouth: 0 }); sizeFile(); autofit(); run();
    if (st.stage !== 'outline') go('outline');
    msg.textContent = `${f.name}: ${num(b.w, 1)} × ${num(b.h, 1)} mm.` + (svg && !r.sure ? ' The file gives no real unit, so check the width below.' : '') + (o.others ? ` Used the largest contour and ignored ${o.others} other${o.others > 1 ? 's' : ''}.` : '') + (r.skipped.length ? ` Skipped: ${r.skipped.join(', ')}.` : '');
  } catch (e) { msg.className = 'msg'; msg.textContent = e.message; }
}
const sizeFile = () => { if (st.file) st.p.scale = st.p.shape === 'file' ? st.p.w / fileW().w : 1; };
$('file').onchange = e => { take(e.target.files[0]); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) /\.json$/i.test(f.name) ? loadJson(f) : take(f); });
async function loadJson(f) { if (!f) return; try { const s = JSON.parse(await f.text()); if (!s.p) throw 0; restore({ ...st, p: s.p, file: s.file, fileName: s.fileName, stage: st.stage }); run(); say('Settings loaded.'); } catch (e) { say('That is not a settings file from this page.', true); } }
$('load').onclick = () => $('json').click(); $('json').onchange = e => { loadJson(e.target.files[0]); e.target.value = ''; };

/* ---------- compute ---------- */
let FILES = [], skin = null, PREV = null;                            // PREV: the file under the pointer in step 4
function checks(w) {
  const row = x => `<li>${mark(x.level)}<span><b>${esc(x.t)}</b><span>${esc(x.d)}</span></span></li>`;
  document.querySelectorAll('.warn').forEach(u => { const k = u.dataset.w, mine = w.filter(x => k === 'all' ? true : x.at === k); u.innerHTML = mine.map(row).join('') || (k === 'all' ? row({ level: 'ok', t: 'Nothing to fix', d: 'Geometry, spacing and print size pass.' }) : ''); });
  document.querySelectorAll('#nav button').forEach(b => { const n = w.some(x => x.level === 'bad' && x.at === b.dataset.go); b.classList.toggle('alert', n); b.title = n ? 'Has something to fix' : ''; });
}
function sumUp() {
  if (!m) return; if (PREV) { $('sum').textContent = `${PREV.name.split('/').pop()}: ${PREV.what}`; return; } const b = Core.bbox(m.S), E = m.E, size = `${num(b.w)} × ${num(b.h)} mm`;
  $('sum').textContent = st.stage === 'outline' ? `${size}, ${num(m.area / 100, 1)} cm²` : st.stage === 'electrodes' ? `${E.bottom?.n || 0} × ${E.top?.n || 0} lines, ${E.taxels.length} crossings` : `${size} skin, ${num(m.total, 1)} mm thick, ${E.taxels.length} crossings`;
}
function run() {
  sizeFile(); fill(); keep();
  try { skin = Core.outline(st.p, st.file); } catch (e) { skin = null; }
  try { m = Core.build(st.p, st.file); } catch (e) { m = null; $('sum').textContent = e.message; checks([{ level: 'bad', at: 'outline', t: 'No mold', d: e.message }]); FILES = []; list(); draw(); guide(); return; }
  checks(m.warn); PREV = null;
  FILES = Core.files(m); list(); dirty3d = true; draw(); guide();
}
const mark = l => `<svg viewBox="0 0 24 24" aria-hidden="true">${l === 'ok' ? '<circle cx="12" cy="12" r="11" fill="var(--deep)"/><path d="M7 12.5l3.5 3.5L17 8.5" fill="none" stroke="var(--on)" stroke-width="2.5"/>' : `<path d="M12 1.5L23 21.5H1z" fill="${l === 'bad' ? 'var(--cut)' : 'none'}" stroke="var(--cut)" stroke-width="2" stroke-linejoin="round"/><path d="M12 9v6M12 17v2" stroke="${l === 'bad' ? 'var(--on)' : 'var(--cut)'}" stroke-width="2.4"/>`}</svg>`;

/* ---------- files ---------- */
const list = () => { $('flist').tBodies[0].innerHTML = FILES.map((f, i) => `<tr data-i="${i}"><td><b>${esc(f.name.split('/').pop())}</b><span>${esc(f.what)}${f.qty > 1 ? `, ${f.qty} parts in the file` : ''}</span></td><td><button data-i="${i}" aria-label="Save ${esc(f.name)}">Save</button></td></tr>`).join(''); $('zip').disabled = !FILES.length; };
const say = (t, bad) => { $('savemsg').className = bad ? 'msg' : ''; $('savemsg').textContent = t; };
const inClaude = !!window.claude?.use; let dl = null; if (inClaude) claude.use('downloads').then(d => dl = d).catch(() => {});
async function save(name, data) {
  try {
    if (dl) await dl.save({ filename: name, data });
    else if (inClaude) return say('Saving is not available in this view. Open the page in a browser.', true);
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); }
    say(`Saved ${name}.`);
  } catch (e) { say(e?.code === 'declined' ? 'Not saved.' : e?.code === 'host_unavailable' ? 'This app cannot save files. Open the page in a browser.' : `Could not save: ${e?.message || e}`, true); }
}
const bytes = d => typeof d === 'string' ? fflate.strToU8(d) : d;
const tag = () => { const b = Core.bbox(m.S); return `mold_${num(b.w)}x${num(b.h)}x${num(m.total)}`; };
const preview = i => { const f = i == null ? null : FILES[i]; if (f === PREV) return; PREV = f; $('flist').querySelectorAll('tr').forEach(r => r.classList.toggle('on', !!f && FILES[r.dataset.i] === f)); draw(); };
$('flist').addEventListener('pointerover', e => { const r = e.target.closest('tr'); if (r) preview(+r.dataset.i); });
$('flist').addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') preview(null); });
$('flist').addEventListener('focusin', e => preview(+e.target.closest('tr').dataset.i)); $('flist').addEventListener('focusout', () => preview(null));
$('flist').onclick = e => { if (e.target.tagName !== 'BUTTON') return; const f = FILES[e.target.dataset.i]; if (!f) return; const n = `${tag()}_${f.name.split('/').pop()}`; f.kind === 'stl' ? save(n, f.data()) : inClaude ? save(n.replace(/\.\w+$/, '') + `_${f.kind}.zip`, fflate.zipSync({ [n]: bytes(f.data()) })) : save(n, f.data()); };   // artifact downloads do not allow bare .dxf or .gbr
$('zip').onclick = () => { if (!m) return; say('Building the files…'); setTimeout(() => {
  const z = {}; for (const f of FILES) z[f.name] = bytes(f.data());
  z['settings.json'] = bytes(JSON.stringify({ p: st.p, file: st.p.shape === 'file' ? st.file : null, fileName: st.fileName }, null, 1));
  z['build_guide.md'] = bytes(`# ${tag()}\n\n` + STEPS().map((s, i) => `## ${i + 1}. ${s.t}\n\n${(s.big || []).map(b => `- ${b[1]}: **${b[0]}**\n`).join('')}${s.do.map(d => `- [ ] ${d}\n`).join('')}${s.why ? `\n${s.why}\n` : ''}`).join('\n'));
  save(tag() + '.zip', fflate.zipSync(z, { level: 6 }));
}, 30); };

/* ---------- 2D views ---------- */
const d = ps => ps.map(p => 'M' + p.map(v => `${(v.X / 1000).toFixed(2)} ${(v.Y / 1000).toFixed(2)}`).join('L') + 'Z').join('');
const join = (a, c) => ({ x0: Math.min(a.x0, c.x0), y0: Math.min(a.y0, c.y0), x1: Math.max(a.x1, c.x1), y1: Math.max(a.y1, c.y1) });
/* Step 1 shows the outline alone, step 2 the films on the bare outline, later steps the mold. */
function svg2d() {
  const box = $('stage').getBoundingClientRect(), p = st.p, early = st.stage === 'electrodes', small = innerWidth < 900, S = m ? m.S : skin;
  let body = '', b = Core.bbox(S), T = [], foot = small ? 30 : 34, cap = '';
  const films = m ? [m.E.bottom, m.E.top].filter(Boolean) : [], cutOf = f => Core.diff(f.out, early ? f.relief : f.relief.concat(f.holes));
  const tails = () => { if (m.E.bottom) T.push([4 + m.E.bottom.n * p.tp / 2, b.y0 + 3, 'Bottom film', 1]); if (m.E.top) T.push([b.x1, Core.bbox(m.E.top.out).y0, 'Top film', 4]); };
  const own = PREV && !Array.isArray(PREV.show) && PREV.show;
  if (own) {
    b = Core.bbox(own.cut || own.ink); cap = `${num(b.w)} × ${num(b.h)} mm`; foot += 24;
    body = (own.cut ? `<path d="${d(own.cut)}" fill="var(--bg)" fill-rule="evenodd" stroke="var(--ink)" stroke-width=".35"/>` : '') + (own.ink ? `<path d="${d(own.ink)}" fill="var(--ink)"/>` : '');
  } else if (tab === 'skin') { body = `<path d="${d(S)}" fill="url(#hat)" stroke="var(--ink)" stroke-width=".5"/>`; T = [[0, b.y0, `${num(b.w, 1)} mm`, 2], [b.x1, 0, ` ${num(b.h, 1)} mm`, 3]]; foot = 64; }
  else if (tab === 'plan') {
    body = `<path d="${d(m.body)}" fill="none" stroke="var(--ink)" stroke-width=".25"/><path d="${d(m.frame)}" fill="var(--bg)" stroke="var(--ink)" stroke-width=".4" fill-rule="evenodd"/><path d="${d(m.cav)}" fill="url(#hat)" opacity=".55"/><path d="${d(m.groove)}" fill="var(--ink)" fill-rule="evenodd"/>`
      + films.map(f => `<path d="${d(cutOf(f))}" fill="#fff" opacity=".28" fill-rule="evenodd"/><path d="${d(f.cond)}" fill="${f === m.E.bottom ? 'var(--tx)' : 'var(--ink)'}"/>`).join('')
      + m.bolts.map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="${p.clr / 2}" fill="var(--field)" stroke="var(--ink)" stroke-width=".4"/>`).join('') + m.trap.map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="1.4" fill="var(--bg)" stroke="var(--ink)" stroke-width=".7"/>`).join('');
    b = films.reduce((q, f) => join(q, Core.bbox(f.out)), Core.bbox(m.body)); tails(); T.push([b.x1, m.E.top ? Core.bbox(m.E.top.out).y1 : m.mouth.y, 'Pour here', 5]);
  } else if (tab === 'both') {
    body = `<path d="${d(S)}" fill="url(#hat)" opacity=".35" stroke="var(--ink)" stroke-width=".4"/>` + films.map((f, i) => `<path d="${d(cutOf(f))}" fill="#fff" fill-opacity=".5" fill-rule="evenodd" stroke="var(--soft)" stroke-width=".25"/><path d="${d(f.cond)}" fill="${f === m.E.bottom ? 'var(--tx)' : 'var(--ink)'}"/>`).join('');
    b = films.reduce((q, f) => join(q, Core.bbox(f.out)), b); tails();
  } else {
    const f = tab === 'bf' ? m.E.bottom : m.E.top; if (!f) return '<svg></svg>';
    const v = (tab === 'bf') === (p.ink === 'out') ? Core.mirrorY : x => x; b = Core.bbox(v(f.out)); cap = `Seen from the ink side, ${num(b.x1 - b.x0)} × ${num(b.y1 - b.y0)} mm`; foot += 24;
    body = `<path d="${d(v(cutOf(f)))}" fill="var(--bg)" fill-rule="evenodd" stroke="var(--ink)" stroke-width=".35"/><path d="${d(v(f.cond))}" fill="var(--ink)"/>`;
    if (early) { b = join(b, Core.bbox(v(S))); body = `<path d="${d(v(S))}" fill="url(#hat)" opacity=".35" stroke="var(--ink)" stroke-width=".4"/>` + body; }
  }
  const top = small ? 64 : 110, pad = tab === 'skin' && !own ? 70 : 16, k = Math.min((box.width - 2 * pad) / (b.x1 - b.x0), (box.height - top - foot) / (b.y1 - b.y0)), ox = box.width / 2 - k * (b.x0 + b.x1) / 2, oy = top + (box.height - top - foot) / 2 + k * (b.y0 + b.y1) / 2;
  const label = t => `<text x="${ox + k * t[0] + (t[3] === 3 ? 8 : 0)}" y="${oy - k * t[1] + (t[3] === 2 || t[3] === 4 ? 20 : t[3] === 5 ? -8 : 0)}" fill="var(--ink)" text-anchor="${['end', 'start', 'middle', 'start', 'end', 'end'][t[3] || 0]}">${t[2]}</text>`;
  return `<svg role="img" aria-label="${{ skin: 'Outline of the skin', plan: 'Plan of the mold', both: 'Both electrode films on the outline' }[tab] || 'Electrode film, ink side'}"><defs><pattern id="hat" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45) scale(${1 / k})"><path d="M0 0v7" stroke="var(--ink)" stroke-width="1"/></pattern></defs><g transform="translate(${ox} ${oy}) scale(${k} ${-k})">${body}</g>${T.map(label).join('')}${cap ? `<text x="16" y="${box.height - 32}" fill="var(--ink)">${cap}</text>` : ''}<path d="M16 ${box.height - 10}h${10 * k}" stroke="var(--ink)" stroke-width="3"/><text x="${24 + 10 * k}" y="${box.height - 6}" fill="var(--ink)">10 mm</text></svg>`;
}

/* ---------- 3D view ---------- */
let R, scene, cam, root, parts = {}, yaw = -0.75, pitch = 0.5, up = 0;
const ORDER = { cb: -4.2, ins: -4.2, pb: -2.9, eb: -1.9, fb: -1, sb: -1.45, fr: 0, core: 0, st: 1.45, ft: 1, et: 1.9, pt: 2.9, ct: 4.2, sc: 5.8 };
function init3d() {
  try { R = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch (e) { return false; }
  scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(24, 1, 1, 8000); scene.add(new THREE.HemisphereLight(0xffffff, 0xffffff, 1.1)); const L = new THREE.DirectionalLight(0xffffff, .1); L.position.set(-1, 2.2, 1.6); cam.add(L); scene.add(cam);
  const c = R.domElement; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Exploded 3D view of the mold. Drag to rotate.'); let last = null;
  c.onpointerdown = e => { last = [e.clientX, e.clientY]; c.setPointerCapture(e.pointerId); }; c.onpointermove = e => { if (!last) return; yaw -= (e.clientX - last[0]) * .01; pitch = Math.max(-1.4, Math.min(1.4, pitch + (e.clientY - last[1]) * .008)); last = [e.clientX, e.clientY]; render3d(); }; c.onpointerup = c.onpointercancel = () => last = null;
  return true;
}
const MAT = { pla: [0xffffff, 1], pmma: [0xffffff, .35], sil: [0xc9cdd1, .6], tpu: [0xffffff, .85], ink: [0x17191c, 1], strip: [0x17191c, 1] };
function build3d() {
  if (root) { scene.remove(root); root.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
  root = new THREE.Group(); parts = {}; scene.add(root);
  const p = m.p, Z = m.Tc, put = (k, slabs, mat, z, flip) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Core.mesh(slabs), 3)); g.computeVertexNormals();
    const [c, a] = MAT[mat], o = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: c, transparent: a < 1, opacity: a, depthWrite: a === 1, side: a < 1 ? THREE.DoubleSide : THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    if (mat !== 'ink') o.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 35), new THREE.LineBasicMaterial({ color: 0x17191c })));
    if (flip) o.rotation.x = Math.PI; const w = parts[k] || (parts[k] = new THREE.Group()); o.position.z = z; w.add(o); if (w.parent !== root) root.add(w);
  };
  put('cb', Core.carrier(m, true, false, true), 'pla', -Z); put('ct', Core.carrier(m, false, true, true), 'pla', p.core + Z, true); put('fr', Core.frameSolid(m, true), 'pla', 0);
  put('pb', Core.prism(m.pmma, p.pmma), 'pmma', -p.enc - p.pmma); put('pt', Core.prism(m.pmma, p.pmma), 'pmma', p.core + p.enc);
  put('eb', Core.prism(m.cav, p.enc), 'sil', -p.enc); put('et', Core.prism(m.cav, p.enc), 'sil', p.core); put('core', Core.prism(Core.union(m.cav, Core.inter([...m.mouth.path.length ? [m.mouth.path] : []], m.body)), p.core - .5), 'sil', .25);
  if (p.gasket) { put('sb', Core.prism(m.groove, p.gk), 'strip', p.proud - p.gk); put('st', Core.prism(m.groove, p.gk), 'strip', p.core - p.proud); }
  const inn = p.ink === 'core'; for (const [k, f, z, s] of [['fb', m.E.bottom, 0, 1], ['ft', m.E.top, p.core, -1]]) if (f) { put(k, Core.prism(Core.diff(f.out, f.relief.concat(f.holes)), .12), 'tpu', s > 0 ? z : z - .12); put(k, Core.prism(f.cond, .12), 'ink', s > 0 ? (inn ? z + .13 : z - .13) : (inn ? z - .25 : z + .01)); }
  const cyl = (k, r, h, x, y, z, mat) => { const g = new THREE.CylinderGeometry(r, r, h, 20); g.rotateX(Math.PI / 2); const o = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: mat })); o.position.set(x, y, z + h / 2); const w = parts[k] || (parts[k] = new THREE.Group()); w.add(o); if (w.parent !== root) root.add(w); };
  for (const [x, y] of m.bolts) { cyl('sc', 1.5, m.screw, x, y, p.core + Z - m.screw, 0x8b9197); cyl('sc', 2.75, 3, x, y, p.core + Z, 0x8b9197); cyl('ins', p.ins / 2 + .02, Math.min(4, Z - 1), x, y, -Math.min(4, Z - 1) - .3, 0x17191c); }
  dirty3d = false;
}
const HEAD = () => innerWidth < 900 ? 56 : 90;
function render3d() {
  const F = PREV && Array.isArray(PREV.show) ? PREV.show : null; if (!R || !m || !F && (PREV || tab !== 'mold')) return; if (dirty3d) build3d();
  const box = $('stage').getBoundingClientRect(); if (!box.width) return; R.setPixelRatio(Math.min(2, devicePixelRatio)); R.setSize(box.width, box.height, false); cam.aspect = box.width / box.height;
  const v = VIEW, gap = explode * Math.max(m.size[0], m.size[1]) * .24;
  for (const k in parts) { parts[k].visible = !v || v.parts.includes(k); parts[k].position.z = (ORDER[k] || 0) * (v && v.flat ? 0 : gap); }
  for (const k in parts) { const on = !F || F.includes(k); parts[k].traverse(o => { if (o.isMesh) { const a = o.userData.a ?? (o.userData.a = o.material.opacity); o.material.visible = on; o.material.opacity = F ? Math.max(a, .9) : a; } else if (o.isLineSegments) o.material.color.set(on ? 0x17191c : 0xc3c8cc); }); }   // the file's part solid, the rest as a faint outline
  const T = new THREE.Matrix4().makeRotationX(-Math.PI / 2); if (v?.up) T.makeRotationZ(Math.PI / 2);   // mouth (+x) to the sky for the pour
  root.matrixAutoUpdate = false; root.matrix.copy(T); root.updateMatrixWorld(true);
  const B = new THREE.Box3(), tmp = new THREE.Box3(); for (const k in parts) if (parts[k].visible) B.union(tmp.setFromObject(parts[k]));
  const c = B.getCenter(new THREE.Vector3()), s = B.getBoundingSphere(new THREE.Sphere()).radius, f = cam.fov * Math.PI / 360, dist = s / Math.sin(Math.min(f, Math.atan(Math.tan(f) * cam.aspect))) * .84 * box.height / (box.height - HEAD());
  cam.position.set(c.x + dist * Math.cos(pitch) * Math.sin(yaw), c.y + dist * Math.sin(pitch), c.z + dist * Math.cos(pitch) * Math.cos(yaw)); cam.lookAt(c); cam.setViewOffset(box.width, box.height, 0, -HEAD() / 2, box.width, box.height); cam.updateProjectionMatrix(); R.render(scene, cam);
}
const has3d = init3d(), NAMES = { skin: 'Outline', both: 'Both films', mold: '3D', plan: 'Plan', bf: 'Bottom<i> film</i>', tf: 'Top<i> film</i>' }, SHOW = { outline: ['skin'], electrodes: ['both', 'bf', 'tf'], mold: ['mold', 'plan'], files: ['mold', 'plan', 'bf', 'tf'], build: ['mold', 'plan', 'bf', 'tf'] };
if (!has3d) for (const k in SHOW) SHOW[k] = SHOW[k].filter(x => x !== 'mold');
$('bar').innerHTML = Object.entries(NAMES).map(([k, v]) => `<button role="tab" data-t="${k}">${v}</button>`).join('') + '<label id="exl">Explode<input id="ex" type="range" min="0" max="1" step=".01" value=".55"></label>';
$('bar').onclick = e => { const t = e.target.closest('[data-t]'); if (t) { tab = t.dataset.t; preview(null); draw(); } };
function go(s) {
  st.stage = s; keep(); tab = SHOW[s][0]; VIEW = PREV = null;
  STAGES.forEach(k => $(k).hidden = k !== s); document.querySelectorAll('#nav button').forEach(b => { const on = b.dataset.go === s; b.setAttribute('aria-pressed', on); if (on) b.parentNode.scrollTo({ left: b.offsetLeft - 60 }); });
  sumUp(); if (s === 'build') guide(true); else draw();
}
$('panel').addEventListener('click', e => { const s = e.target.dataset?.go; if (s) { go(s); scrollTo(0, 0); } });
$('ex').oninput = e => { explode = +e.target.value; render3d(); };
function draw() {
  const on = SHOW[st.stage]; if (!on.includes(tab)) tab = on[0];
  document.querySelectorAll('#bar button').forEach(b => { b.hidden = !on.includes(b.dataset.t); b.setAttribute('aria-selected', b.dataset.t === tab); }); $('exl').hidden = tab !== 'mold'; $('bar').hidden = on.length < 2;
  sumUp(); if (!m && !(tab === 'skin' && skin)) { $('stage').replaceChildren(); return; }
  if (PREV ? Array.isArray(PREV.show) && has3d : tab === 'mold') { if ($('stage').firstChild !== R.domElement) $('stage').replaceChildren(R.domElement); render3d(); } else $('stage').innerHTML = svg2d();
}
const ro = new ResizeObserver(() => draw()); ro.observe($('stage'));

/* ---------- build guide ---------- */
let VIEW = null;
function STEPS() {
  const p = m.p, n = m.bolts.length, sq = [m.E.bottom, m.E.top].filter(Boolean).flatMap(f => f.squares), lo = Math.min(...sq), hi = Math.max(...sq), half = g => num(g / 2, 1), inn = p.ink === 'core', tape = m.p.gasket;
  return [
    { t: 'Cut and print the parts', tab: 'mold', parts: ['cb', 'ct', 'fr', 'pb', 'pt', 'sb', 'st', 'sc', 'ins'], big: [[`${n} ×`, `M3 heat-set inserts, up to ${num(m.Tc - 1)} mm long`], [`${n} ×`, `M3 × ${m.screw} screws`]],
      do: [`Laser cut the 2 PMMA inserts from ${p.pmma} mm sheet. ${p.kerf ? `The file already includes ${p.kerf} mm of kerf.` : 'The file is at nominal size, so set the kerf offset in your laser software.'}`, ...(tape ? [`Cut the 2 seal strips from ${p.gk} mm TPU film.`] : []), `Print both carriers in PLA, pocket up, with ${p.gasket || p.rec ? '0.05 to 0.15 mm top layers so the shallow rim cuts come out' : 'the top surface ironed'}.`, 'Print the frame in PLA, flat on either face, with elephant-foot compensation on.', `Drop a PMMA insert into each pocket dry. It should sit flat with ${p.fit} mm of play per side.`],
      why: 'The carrier rim is the screed reference and the sealing face, so its flatness decides the layer thickness and the leaks.' },
    { t: 'Print, cure and cut the films', tab: 'bf', big: [[`${num(lo)} to ${num(hi)}`, 'squares per line, tip to tip']],
      do: ['Print the ink with the Voltera from the Gerber files, or through the stencils.', `If you use a stencil, print it flat as one ${p.stT} mm layer, squeegee along the lines, and wipe its underside before every print.`, 'Cure the ink as its datasheet says, after checking that the TPU film survives that temperature.', m.E.bottom?.twin || m.E.top?.twin ? 'Measure each line from tail to tail and write it down. On the second tail the pin order is reversed when it is plugged in ink side up.' : 'Measure each line from end to end and write it down.', `Cut the film outline${p.slit === 'none' ? '' : ', then the straight slits between the traces'}.`, ...(p.holes ? [`Punch the ${p.holeD} mm interlock holes.`] : []), ...(m.E.bottom?.holes.length || m.E.top?.holes.length ? ['Punch the screw holes that fall on the films.'] : [])],
      why: `Resistance divided by the number of squares gives the sheet resistance, so lines can be compared even when their lengths differ. ${inn ? 'The top film files are already mirrored' : 'The bottom film files are already mirrored'}: print them as they are.` },
    { t: 'Prepare the carriers', tab: 'mold', parts: ['cb', 'pb', 'ins'], do: [`Press the ${n} inserts into the bottom carrier from the rim side until they sit just below the rim.`, 'Scrape off any PLA bulging above the rim.', 'Clean the PMMA, then set one insert in each carrier.', `Check with a caliper that the rim stands ${p.enc} mm above the PMMA all around.`] },
    { t: 'Screed the two outer layers', tab: 'mold', parts: ['cb', 'pb', 'ins', 'eb'], timer: true, big: [[`${num(m.encG, 1)} g`, 'silicone for both layers'], [`${half(m.encG)} + ${half(m.encG)} g`, 'part A + part B, 1:1']],
      do: ['Mix parts A and B, then start the timer.', 'Fill each pocket slightly over the rim.', 'Pull a ruler across the rim in one slow stroke.', `Wipe the rim, the screw holes${tape ? ', the gasket groove' : ''} and the tail recess clean.`], why: `Quantities include ${p.waste}% extra at ${p.density} g/cm³. Check the density on your silicone's datasheet.` },
    { t: 'Lay the films', tab: 'mold', parts: ['cb', 'pb', 'ins', 'eb', 'sb', 'fb'],
      do: [...(tape ? ['Press a seal strip into the groove of each carrier. The film goes over it.'] : []), `Lay the bottom film on the wet layer of the bottom carrier with the ink facing ${inn ? 'up, towards you' : 'down, into the silicone'}. Its tail leaves over the rim, away from the mouth side.`, `Lay the top film in the top carrier the same way, ink ${inn ? 'up' : 'down'}. Its tail leaves on the mouth side.`, 'Smooth from the middle outwards to push the air out.', ...(p.slit === 'none' ? [] : ['Check that the strips between slits lie flat and parallel, at the right pitch.']), ...(p.slit === 'none' && !p.holes ? [] : [`Check that silicone rises through the ${[p.slit !== 'none' && 'slits', p.holes && 'holes'].filter(Boolean).join(' and ')}.`]), 'Let both layers gel before closing the mold.'],
      why: `${p.slit === 'none' && !p.holes ? 'Silicone does not bond to TPU film on its own. Without cuts, only the film edge holds it.' : 'Silicone does not bond to TPU film on its own. What holds it is the silicone passing through the cuts.'}` },
    { t: 'Close the mold', tab: 'mold', parts: ['cb', 'pb', 'ins', 'eb', 'fb', 'sb', 'fr', 'st', 'ft', 'et', 'pt', 'ct', 'sc'],
      do: ['Set the frame on the bottom carrier. It is the same both ways up, but its open side must face the mouth side.', 'Flip the top carrier over and lower it onto the frame.', `Start all ${n} screws by hand, then tighten them in a cross pattern in two passes.`, 'Stop when the faces touch. PLA creeps if you force it.'], why: m.E.bottom && m.warn.some(w => w.level === 'bad') ? 'The checks still list items with a solid triangle. Fix them before you cast.' : '' },
    { t: 'Pour the core', tab: 'mold', flat: true, up: true, parts: ['cb', 'pb', 'eb', 'fb', 'fr', 'core', 'ft', 'et'], timer: true, big: [[`${num(m.coreG, 1)} g`, 'silicone for the core'], [`${half(m.coreG)} + ${half(m.coreG)} g`, 'part A + part B, 1:1']],
      do: [m.E.top?.twin ? 'Stand the mold on two blocks with the mouth facing up, so the second top tail hangs free underneath.' : 'Clamp the mold upright with the mouth facing up.', 'Mix, degas if you can, then start the timer.', 'Pour a thin stream into one corner and let the level rise on its own.', 'Fill into the mouth, above the skin edge, and tap the mold to free the bubbles.', 'Top up once the level has dropped.'], why: m.trap.length > 2 ? 'Air can collect under the edges circled on the plan. Tilt the mold while filling, or rotate the outline.' : 'One corner and a thin stream push the air out ahead of the silicone.' },
    { t: 'Cure and demold', tab: 'mold', flat: false, parts: ['ct', 'pt', 'et', 'ft', 'core', 'fb', 'eb', 'pb', 'cb'], do: ['Leave the mold upright for the full cure time on the datasheet.', 'Remove the screws and lift off the top carrier.', m.push ? `Push each PMMA insert out through the ${p.push} mm hole in its carrier.` : 'Pry each PMMA insert out of its carrier.', 'Peel the skin off from a corner. Never pull on a tail.', 'Trim the silicone left in the mouth.'] },
    { t: 'Check the matrix', tab: 'plan', do: ['Measure every line again and compare with the values from step 2.', 'Glue a stiffener under each tail before fitting the connector.', 'Fit the connector, then check for shorts between neighbours.', 'Record a baseline with nothing touching the skin.', 'Weigh the skin and note it with the settings file from the zip.'], why: 'A crimped connector can pull the ink off a bare tail, so support the film before you press it on.' },
  ];
}
function guide(show) {
  if (!m) { $('steps').innerHTML = ''; $('step').innerHTML = '<p>Fix the outline first.</p>'; return; }
  const S = STEPS(), i = st.step, s = S[i], dn = k => S[k].do.every((_, j) => st.done[k + '.' + j]);
  $('steps').innerHTML = S.map((x, k) => `<button data-k="${k}" class="${dn(k) ? 'done' : ''}" aria-pressed="${k === i}" aria-label="Step ${k + 1}: ${esc(x.t)}">${k + 1}</button>`).join('');
  $('step').innerHTML = `<h3>${esc(s.t)}</h3>${s.big ? `<div class="big">${s.big.map(b => `<div><b>${esc(b[0])}</b>${esc(b[1])}</div>`).join('')}</div>` : ''}${s.do.map((x, j) => `<label><input type="checkbox" id="c-${i}-${j}" ${st.done[i + '.' + j] ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}${s.timer ? `<div class="row" style="margin-top:12px"><button id="tgo"></button></div>` : ''}${s.why ? `<p class="why">${esc(s.why)}</p>` : ''}`;
  $('prev').disabled = i === 0; $('next').disabled = i === S.length - 1; tick();
  VIEW = st.stage === 'build' && s.parts ? s : null; if (show) { tab = has3d || s.tab !== 'mold' ? s.tab : 'plan'; draw(); }
}
const goto = k => { st.step = Math.max(0, Math.min(8, k)); keep(); guide(true); };
$('steps').onclick = e => { if (e.target.dataset.k) goto(+e.target.dataset.k); }; $('prev').onclick = () => goto(st.step - 1); $('next').onclick = () => { goto(st.step + 1); scrollTo(0, 0); };
$('step').addEventListener('change', e => { const c = /^c-(\d+)-(\d+)$/.exec(e.target.id); if (c) { st.done[c[1] + '.' + c[2]] = e.target.checked; keep(); const b = $('steps').children[c[1]]; b.classList.toggle('done', STEPS()[c[1]].do.every((_, j) => st.done[c[1] + '.' + j])); } });
$('step').addEventListener('click', e => { if (e.target.id === 'tgo') { st.end = st.end > Date.now() ? 0 : Date.now() + st.p.pot * 6e4; keep(); tick(); } });
function tick() { const b = $('tgo'); if (!b) return; const l = st.end - Date.now(); b.textContent = l > 0 ? `${Math.floor(l / 6e4)}:${String(Math.floor(l / 1e3) % 60).padStart(2, '0')} of working time left. Stop` : st.end ? `Working time is over. Restart ${st.p.pot} min` : `Start the ${st.p.pot} min timer`; b.className = l > 0 && l < 3e5 || l <= 0 && st.end ? 'main' : ''; }
setInterval(tick, 1000);
run(); go(st.stage);
}
