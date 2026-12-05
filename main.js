'use strict';
const $ = id => document.getElementById(id);
if(new URLSearchParams(location.search).has('debug')) document.body.classList.add('debug');
$('creditBtn').onclick = e => { e.preventDefault(); $('credit').classList.toggle('open'); };

const W = 960, H = 720, PLATE = {x: W/2, y: H/2 + 10};
const G = 3, ISLAND_MAX = .01, APPEAR_MS = 320, GOAL = 1000;
const MOUTH_R = 34, FACE_R = 78, FACE_TOL = .03, DIRS = 48, DIR4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const TAU = Math.PI * 2, rand = Math.random;

const canvas = (w, h) => Object.assign(document.createElement('canvas'), {width: w, height: h});
const rng = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;
const trace = (c, pts, ox = 0, oy = 0) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x - ox, y - oy) : c.moveTo(x - ox, y - oy)); c.closePath(); };
const loadImage = src => new Promise((ok, ng) => Object.assign(new Image(), {onload(){ ok(this); }, onerror: () => ng(src), src}));
const loadImg = name => loadImage(`img/${name}.webp`);
const memo = (key, fn) => { let k, v; return x => { const nk = key(x); if(nk !== k){ k = nk; v = fn(x); } return v; }; };
const loadJson = url => fetch(url).then(r => r.ok ? r.json() : Promise.reject(url));

const cv = $('cv'), ctx = cv.getContext('2d'), dpr = devicePixelRatio || 1;
const UI_ZOOM = .75, TABLE_W = 1800;  // テーブル画像の幅。読み込み前から最終の広さで置く
let scale = 1, VW = W, OX = 0;
function fit(){
  VW = Math.min(TABLE_W, Math.max(W, H * innerWidth / innerHeight));
  OX = (VW - W) / 2;
  scale = Math.min(innerWidth / VW, innerHeight / H);
  cv.style.width = VW * scale + 'px'; cv.style.height = H * scale + 'px';
  cv.width = Math.round(VW * scale * dpr); cv.height = Math.round(H * scale * dpr);
  for(const id of ['sheet', 'panel', 'credit', 'vol']) $(id).style.zoom = scale * UI_ZOOM;
}
addEventListener('resize', fit);

const breads = {};
let LUCKY = [], bg = null;
const toCanvas = img => { const c = canvas(img.width, img.height); c.getContext('2d').drawImage(img, 0, 0); return c; };
async function loadBreads(){
  const [table, base, defs] = await Promise.all([loadImg('table'), loadImg('toast'), loadJson('breads.json')]);
  bg = table;
  LUCKY = Object.keys(defs).filter(n => defs[n].lucky);
  for(const [name, {label}] of Object.entries(defs)) if(name !== 'toast') $('sBread').add(new Option(label, name));
  await Promise.all(Object.entries(defs).map(async ([name, {label, layers, kcal, k}]) => {
    if(!layers){ breads[name] = {name, label, cv: name === 'toast' ? base : await loadImg(name), kcal, k, tops: []}; return; }
    const imgs = await Promise.all(layers.map(([l]) => loadImg(l)));
    const c = canvas(imgs[0].width, imgs[0].height), g = c.getContext('2d');
    g.drawImage(base, (c.width - base.width) / 2, (c.height - base.height) / 2);
    for(const img of imgs) g.drawImage(img, 0, 0);
    breads[name] = {name, label, cv: c, kcal, k, tops: imgs.map((img, i) => ({mask: toCanvas(img), kcal: layers[i][1]}))};
  }));
}

// 皿の上の、いま食べているトースト
const toast = {bread: null, cv: canvas(1, 1), ver: 0, x: 0, y: 0, gw: 0, gh: 0, grid: null, total: 0, rest: 0, bites: 0, weight: null, baseW: 0, shownAt: 0, shake: 0};
const tctx = toast.cv.getContext('2d', {willReadFrequently: true});

function pickBread(){
  if($('sBread').value) return breads[$('sBread').value];
  return rand() < upVal('greed') / 100 ? breads[LUCKY[rand() * LUCKY.length | 0]] : breads.toast;
}
function opaqueCells(c){
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, out = [];
  for(let i = 0; i < toast.gw * toast.gh; i++){
    const px = Math.min(c.width - 1, i % toast.gw * G + 1), py = Math.min(c.height - 1, (i / toast.gw | 0) * G + 1);
    if(d[(py * c.width + px) * 4 + 3] > 100) out.push(i);
  }
  return out;
}
function rebuildGrid(){
  toast.grid = new Uint8Array(toast.gw * toast.gh);
  const cells = opaqueCells(toast.cv);
  for(const i of cells) toast.grid[i] = 1;
  toast.rest = cells.length;
  toast.ver++;
}
// かじった範囲（トーストの画素の座標）のマスだけ、画素を読み直して消す
function regrid(x0, y0, x1, y1){
  const t = toast, w = t.cv.width, h = t.cv.height;
  const gx0 = Math.max(0, Math.floor(x0 / G)), gy0 = Math.max(0, Math.floor(y0 / G));
  const gx1 = Math.min(t.gw - 1, Math.floor(x1 / G)), gy1 = Math.min(t.gh - 1, Math.floor(y1 / G));
  if(gx1 < gx0 || gy1 < gy0) return;
  const px0 = gx0 * G, py0 = gy0 * G, pw = Math.min(w, gx1 * G + 2) - px0, ph = Math.min(h, gy1 * G + 2) - py0;
  const d = tctx.getImageData(px0, py0, pw, ph).data;
  for(let gy = gy0; gy <= gy1; gy++) for(let gx = gx0; gx <= gx1; gx++){
    const i = gy * t.gw + gx;
    if(!t.grid[i]) continue;
    const px = Math.min(w - 1, gx * G + 1) - px0, py = Math.min(h - 1, gy * G + 1) - py0;
    if(d[(py * pw + px) * 4 + 3] <= 100){ t.grid[i] = 0; t.rest--; }
  }
  t.ver++;
}
function resetToast(bread = pickBread(), bitten = null, bites = 0){
  const t = toast;
  t.bread = bread;
  t.cv.width = bread.cv.width; t.cv.height = bread.cv.height;
  tctx.drawImage(bread.cv, 0, 0);
  t.x = PLATE.x - t.cv.width / 2; t.y = PLATE.y - t.cv.height / 2;
  t.gw = Math.ceil(t.cv.width / G); t.gh = Math.ceil(t.cv.height / G);
  rebuildGrid();
  t.total = t.rest; t.bites = bites; t.shownAt = performance.now(); crumbs.length = 0;
  t.baseW = bread.kcal / t.total;
  t.weight = new Float32Array(t.gw * t.gh).map((_, i) => t.grid[i] ? t.baseW : 0);
  for(const top of bread.tops){
    const cells = opaqueCells(top.mask).filter(i => t.grid[i]);
    for(const i of cells) t.weight[i] += top.kcal / cells.length;
  }
  if(bitten){ tctx.clearRect(0, 0, t.cv.width, t.cv.height); tctx.drawImage(bitten, 0, 0); rebuildGrid(); }
  updateHud();
}
const TOAST_KEY = 'toastBiteToast';
addEventListener('pagehide', () => {
  if(!playing()) return localStorage.removeItem(TOAST_KEY);
  localStorage.setItem(TOAST_KEY, JSON.stringify({bread: toast.bread.name, bites: toast.bites, img: toast.cv.toDataURL()}));
});
async function restoreToast(){
  const saved = JSON.parse(localStorage.getItem(TOAST_KEY) || 'null');
  const img = saved && breads[saved.bread] && save.eaten < GOAL ? await loadImage(saved.img).catch(() => null) : null;
  img ? resetToast(breads[saved.bread], img, saved.bites) : resetToast();
}
const cellAt = (gx, gy) => gx < 0 || gy < 0 || gx >= toast.gw || gy >= toast.gh ? 0 : toast.grid[gy * toast.gw + gx];
const cell = (x, y) => cellAt(Math.floor((x - toast.x) / G), Math.floor((y - toast.y) / G));
// 残っているマスごとに pointsOf が挙げる点のうち、p に一番近い点
function closest(p, pointsOf){
  let best = p, bd = Infinity;
  const visit = (x, y) => { const d = (x - p.x) ** 2 + (y - p.y) ** 2; if(d < bd){ bd = d; best = {x, y}; } };
  for(let gy = 0; gy < toast.gh; gy++) for(let gx = 0; gx < toast.gw; gx++) if(toast.grid[gy * toast.gw + gx]) pointsOf(gx, gy, visit);
  return best;
}

const mouthR = () => MOUTH_R * toast.bread.k * upVal('mouth');
function biteShape(p, dir){
  const R = mouthR(), a = Math.atan2(dir.y, dir.x), ca = Math.cos(a), sa = Math.sin(a), pts = [];
  for(let i = 0; i < 96; i++){
    const t = i / 96 * TAU;
    const k = Math.cos(t) < 0 ? 1 - .08 * (1 - Math.abs(Math.sin((t - Math.PI / 2) * 7))) : .92;
    const u = Math.cos(t) * R * k, v = Math.sin(t) * R * k;
    pts.push([p.x + u * ca - v * sa, p.y + u * sa + v * ca]);
  }
  return pts;
}
function countIn(cx, cy, rad){
  let hit = 0, all = 0;
  for(let y = cy - rad; y <= cy + rad; y += G) for(let x = cx - rad; x <= cx + rad; x += G){
    if((x - cx) ** 2 + (y - cy) ** 2 > rad * rad) continue;
    all++; hit += cell(x, y);
  }
  return {hit, all};
}
const judge = memo(p => `${p.x},${p.y},${toast.ver},${mouthR()},${save.grit}`, judgeAt);
function judgeAt(p){
  const F = FACE_R, d = MOUTH_R * .3 + F;
  let best = null;
  for(let i = 0; i < DIRS; i++){
    const a = i / DIRS * TAU, dir = {x: Math.cos(a), y: Math.sin(a)};
    const face = countIn(p.x + dir.x * d, p.y + dir.y * d, F), ov = face.hit / face.all;
    if(!best || ov < best.ov) best = {dir, ov};
  }
  best.ok = (save.grit || best.ov <= FACE_TOL) && countIn(p.x, p.y, mouthR() * .92 - 2 * G).hit >= 2;
  return best;
}
// パンの上を押したら、一番近いパンのふちへ寄せる
const snap = memo(p => `${p.x},${p.y},${toast.ver}`, snapAt);
function snapAt(p){
  if(!cell(p.x, p.y)) return p;
  return closest(p, (gx, gy, visit) => {
    for(const [dx, dy] of DIR4) if(!cellAt(gx + dx, gy + dy)) visit(toast.x + (gx + .5 + dx * .5) * G, toast.y + (gy + .5 + dy * .5) * G);
  });
}

const crumbs = [], floats = [];
const CRUMB_COLORS = [[150, 92, 42], [178, 112, 52], [200, 138, 70], [226, 196, 140], [236, 214, 168], [214, 178, 118]];
function crumbShape(R, x, y){
  const r = .8 + R() ** 3 * 4, n = 5 + (R() * 3 | 0), [cr, cg, cb] = CRUMB_COLORS[R() * CRUMB_COLORS.length | 0], d = .85 + R() * .3;
  const pts = Array.from({length: n}, (_, i) => { const a = i / n * TAU + R() * .6, l = r * (.55 + R() * .45); return [Math.cos(a) * l, Math.sin(a) * l]; });
  return {x, y, a: R() * TAU, pts, c: `rgb(${cr * d | 0},${cg * d | 0},${cb * d | 0})`};
}
function drawCrumb(c2, c){
  c2.save(); c2.translate(c.x, c.y); c2.rotate(c.a);
  c2.beginPath(); for(const [px, py] of c.pts) c2.lineTo(px, py); c2.closePath();
  c2.fillStyle = c.c; c2.fill();
  c2.restore();
}
function crumb(x, y, vx, vy){
  crumbs.push({...crumbShape(rand, x, y), vx, vy, va: (rand() - .5) * .3, life: 1});
  if(crumbs.length > 500) crumbs.shift();
}
function bite(p){
  p = snap(p);
  const j = judge(p), t = toast;
  if(!j.ok){ t.shake = 6; return; }
  const pts = biteShape(p, j.dir);
  trace(tctx, pts, t.x, t.y);
  tctx.globalCompositeOperation = 'destination-out'; tctx.fill();
  tctx.globalCompositeOperation = 'source-atop'; tctx.strokeStyle = 'rgba(120,70,30,.45)'; tctx.lineWidth = 5; tctx.stroke();
  tctx.globalCompositeOperation = 'source-over';
  for(let i = 0; i < 10; i++){
    const [x, y] = pts[rand() * pts.length | 0];
    crumb(x, y, (rand() - .5) * 3 - j.dir.x * .5, (rand() - .5) * 3 - j.dir.y * .5);
  }
  const prev = t.grid.slice();
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for(const [x, y] of pts){ x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  t.bites++; save.bites++;
  regrid(x0 - t.x - 4, y0 - t.y - 4, x1 - t.x + 4, y1 - t.y + 4);
  const isl = eatIslands();
  clearSpecks(Math.min(x0 - t.x, isl[0]) - 8, Math.min(y0 - t.y, isl[1]) - 8, Math.max(x1 - t.x, isl[2]) + 8, Math.max(y1 - t.y, isl[3]) + 8);
  const done = t.rest / t.total < upVal('bold') / 100;
  let k = 0, cells = 0;
  for(let i = 0; i < prev.length; i++) if(prev[i] && (!t.grid[i] || done)){ k += t.weight[i]; cells++; }
  const got = k * upVal('absorb'), ratio = cells ? k / (cells * t.baseW) : 1;
  const tier = ratio >= 5 ? 2 : ratio >= 1.4 ? 1 : 0;
  save.kcal += got; save.got += got;
  if(got >= .05) floats.push({x: p.x, y: p.y - 10, t: `+${got < 10 ? got.toFixed(1) : Math.round(got)} kcal`, life: 1, tier});
  playBite((t.bread.k < 1 ? 1.15 : tier ? .9 : 1) * (.94 + rand() * .12));
  if(tier) playSparkle(tier);
  if(done){
    save.eaten++; playChin();
    if(save.eaten >= GOAL) save.doneAt = Date.now(); else resetToast();
  }
  store();
  updateHud();
}
function eatIslands(){
  const t = toast, lab = new Int32Array(t.gw * t.gh).fill(-1), comps = [];
  for(let s = 0; s < t.gw * t.gh; s++){
    if(!t.grid[s] || lab[s] >= 0) continue;
    const cells = [s];
    lab[s] = comps.length;
    for(let k = 0; k < cells.length; k++){
      const i = cells[k], x = i % t.gw, y = i / t.gw | 0;
      for(const n of [x > 0 ? i - 1 : -1, x < t.gw - 1 ? i + 1 : -1, y > 0 ? i - t.gw : -1, y < t.gh - 1 ? i + t.gw : -1]){
        if(n >= 0 && t.grid[n] && lab[n] < 0){ lab[n] = lab[s]; cells.push(n); }
      }
    }
    comps.push(cells);
  }
  const big = comps.reduce((a, b) => b.length > a.length ? b : a, []), box = [Infinity, Infinity, -Infinity, -Infinity];
  for(const cells of comps){
    if(cells === big || cells.length >= t.total * ISLAND_MAX) continue;
    let cx = 0, cy = 0;
    for(const i of cells){
      const x = i % t.gw, y = i / t.gw | 0;
      tctx.clearRect(x * G - 1, y * G - 1, G + 2, G + 2); t.grid[i] = 0; t.rest--; t.ver++;
      cx += x; cy += y;
      box[0] = Math.min(box[0], x * G); box[1] = Math.min(box[1], y * G); box[2] = Math.max(box[2], x * G + G); box[3] = Math.max(box[3], y * G + G);
    }
    for(let n = 0; n < 6; n++) crumb(t.x + cx / cells.length * G, t.y + cy / cells.length * G, (rand() - .5) * 4, (rand() - .5) * 4);
  }
  return box;
}
// 生きているマスにもその隣のマスにも入っていない画素（かじった跡の切れ端・離れ小島の消し残し）を消す
function clearSpecks(x0, y0, x1, y1){
  const t = toast, w = t.cv.width, h = t.cv.height;
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(w, Math.ceil(x1)); y1 = Math.min(h, Math.ceil(y1));
  const rw = x1 - x0, rh = y1 - y0;
  if(rw <= 0 || rh <= 0) return;
  const img = tctx.getImageData(x0, y0, rw, rh), d = img.data;
  const gx0 = Math.floor(x0 / G), gy0 = Math.floor(y0 / G), cw = Math.floor((x1 - 1) / G) - gx0 + 1, ch = Math.floor((y1 - 1) / G) - gy0 + 1;
  const near = new Uint8Array(cw * ch);
  for(let cy = 0; cy < ch; cy++) for(let cx = 0; cx < cw; cx++){
    const gx = gx0 + cx, gy = gy0 + cy;
    near[cy * cw + cx] = cellAt(gx - 1, gy - 1) | cellAt(gx, gy - 1) | cellAt(gx + 1, gy - 1) | cellAt(gx - 1, gy) | cellAt(gx, gy) | cellAt(gx + 1, gy) | cellAt(gx - 1, gy + 1) | cellAt(gx, gy + 1) | cellAt(gx + 1, gy + 1);
  }
  let changed = false;
  for(let y = 0; y < rh; y++){
    const row = (Math.floor((y + y0) / G) - gy0) * cw;
    for(let x = 0; x < rw; x++){
      const i = (y * rw + x) * 4 + 3;
      if(!d[i] || near[row + Math.floor((x + x0) / G) - gx0]) continue;
      d[i] = 0; changed = true;
    }
  }
  if(changed) tctx.putImageData(img, x0, y0);
}

const VOL_KEY = 'toastBiteVolume';
const vol = {v: .8, mute: false, ...JSON.parse(localStorage.getItem(VOL_KEY) || '{}')};
let master = null;
function applyVol(){
  const silent = vol.mute || vol.v <= 0;
  $('volBtn').classList.toggle('off', silent);
  $('volRange').value = Math.round(vol.v * 100);
  if(master) master.gain.value = silent ? 0 : vol.v;
  localStorage.setItem(VOL_KEY, JSON.stringify(vol));
}
$('volBtn').onclick = () => { if(vol.v <= 0){ vol.v = .5; vol.mute = false; } else vol.mute = !vol.mute; applyVol(); };
$('volRange').oninput = e => { vol.v = e.target.value / 100; vol.mute = false; applyVol(); };
applyVol();
const SOUNDS = loadJson('sounds.json'), SND = {};
const PENDING = {};  // 最初のクリックで鳴らした音は、読み込みが終わってから鳴らす
async function loadSound(name, urls){
  SND[name] = await Promise.all(urls.map(async url => ac.decodeAudioData(await (await fetch(url)).arrayBuffer())));
  if(performance.now() - (PENDING[name] ?? -1e9) < 800) play(name);
}
let ac = null;
addEventListener('pointerdown', () => {
  if(!ac){
    ac = new AudioContext();
    master = ac.createGain(); master.connect(ac.destination); applyVol();
    SOUNDS.then(s => { for(const [name, urls] of Object.entries(s)) loadSound(name, urls); });
  }
  if(ac.state === 'suspended') ac.resume();
}, true);
function play(name, rate = 1, len = 0, gain = .85){
  if(ac && !SND[name]) PENDING[name] = performance.now();
  if(!ac || !SND[name]) return;
  const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = SND[name][rand() * SND[name].length | 0]; s.playbackRate.value = rate; g.gain.value = gain;
  s.connect(g).connect(master); s.start();
  if(len){ g.gain.setValueAtTime(gain, t + len * .6); g.gain.linearRampToValueAtTime(0, t + len); s.stop(t + len + .1); }
}
const playBite = rate => play('bite', rate);
const playChin = () => play('chin', 1, 3);
function playNotes(notes, step, len, tail = len){
  if(!ac) return;
  notes.forEach((hz, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * step, d = i === notes.length - 1 ? tail : len;
    o.type = 'triangle'; o.frequency.value = hz;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.18, t + .005); g.gain.exponentialRampToValueAtTime(.001, t + d);
    o.connect(g).connect(master); o.start(t); o.stop(t + d + .05);
  });
}
const playSparkle = tier => playNotes([1568, 2093, 2637].slice(0, tier + 1), .06, .35);
const playLevelUp = () => playNotes([523, 659, 784, 1047], .07, .25, .6);

const CUP_POS = {x: 40, y: 470}, CUP_ROT = Math.PI * .75;
const COFFEE_COLOR = {glow: '255,190,70', shadow: 'rgba(50,28,10,.45)', track: 'rgba(246,234,214,.85)', bar: '#4a2814', timer: '#fbf6ea', timerEdge: '#3a2a1c'};
const effectMs = () => UPS.wake.effect * 1000;
const refillMs = () => upVal('wake') * 1000;
let cup = null;
Promise.all([loadJson('img/cup.json'), loadImg('cup_empty'), loadImg('cup_liquid'), loadImg('steam')]).then(([geo, empty, liquid, steamImg]) => {
  const s = 360 * 8.5 / 11.5 / (2 * geo.rOut);  // トースト（幅360px）を11.5cm、マグの外径を8.5cmとみなす
  cup = {geo, empty, liquid, steam: steamImg, s, r: geo.rOut * s};
});
let fullAt = -1e9;
const cupReady = () => save.wake && cup;
const effectOn = () => save.coffeeEffect > 0;
const coffeeFull = () => save.coffeeLevel >= 1;
const onCup = p => cupReady() && p && (p.x - CUP_POS.x) ** 2 + (p.y - CUP_POS.y) ** 2 < (cup.r + 6) ** 2;
function drink(){
  if(!coffeeFull()) return;
  save.coffeeLevel = 0; save.coffeeEffect = effectMs(); store();
  play('drink');
  play('skill', 1, 0, 1);
}
// 効果中は、パンの外の点を一番近いパンのマスへ寄せる
function aim(p){
  if(!effectOn() || !p || cell(p.x, p.y)) return p;
  return closest(p, (gx, gy, visit) => visit(toast.x + (gx + .5) * G, toast.y + (gy + .5) * G));
}
function surface(level){
  const g = cup.geo;
  return {x: g.fx + (g.cx - g.fx) * level, y: g.fy + (g.cy - g.fy) * level, r: g.rIn * (g.bottom + (1 - g.bottom) * level)};
}
function cupToWorld(u, v){
  const g = cup.geo, c = Math.cos(CUP_ROT), sn = Math.sin(CUP_ROT), x = (u - g.cx) * cup.s, y = -(v - g.cy) * cup.s;
  return {x: CUP_POS.x + x * c - y * sn, y: CUP_POS.y + x * sn + y * c};
}
const steam = [];
function updateCoffee(now, dt){
  if(!cupReady()) return;
  if(effectOn()) save.coffeeEffect = Math.max(0, save.coffeeEffect - dt);
  else if(!coffeeFull()){
    save.coffeeLevel = Math.min(1, save.coffeeLevel + dt / refillMs());
    if(coffeeFull()){ fullAt = now; play('full'); store(); }
  }
}
function updateSteam(now, dt){
  if(!cupReady()) return;
  const full = coffeeFull();
  if(save.coffeeLevel > .05 && rand() < dt / (full ? 28 : 150)){
    const s = surface(save.coffeeLevel), a = rand() * TAU, d = Math.sqrt(rand()) * s.r * .8;
    steam.push({u: s.x + Math.cos(a) * d, v: s.y + Math.sin(a) * d, r: 14 + rand() * 14, life: 0, max: 2600 + rand() * 2200, full, vx: (rand() - .5) * .012, vy: -.02 - rand() * .02, ph: rand() * TAU});
  }
  for(const p of steam){ p.life += dt; p.u += p.vx * dt + Math.sin(now / 900 + p.ph) * .015 * dt; p.v += p.vy * dt; p.r += .018 * dt; }
  for(let i = steam.length - 1; i >= 0; i--) if(steam[i].life > steam[i].max) steam.splice(i, 1);
}
function band(x, y, R, hw, a0, a1, cr){
  const ri = R - hw + cr, ro = R + hw - cr, inset = cr / R;
  if(a1 - a0 <= 2 * inset) a1 = a0 + 2 * inset + 1e-4;
  ctx.beginPath();
  ctx.arc(x, y, ro, a0 + inset, a1 - inset);
  ctx.arc(x, y, ri, a1 - inset, a0 + inset, true);
  ctx.closePath();
  ctx.lineJoin = 'round'; ctx.lineWidth = 2 * cr;
  ctx.fill(); ctx.stroke();
}
function drawCup(){
  const g = cup.geo, now = performance.now();
  ctx.save();
  ctx.translate(CUP_POS.x, CUP_POS.y); ctx.rotate(CUP_ROT); ctx.scale(cup.s, -cup.s); ctx.translate(-g.cx, -g.cy);  // 裏返して、写真の光が左上から当たる向きにする
  if(coffeeFull()){
    const burst = Math.max(0, 1 - (now - fullAt) / 700), pulse = .75 + .25 * Math.sin(now / 350);
    ctx.save();
    ctx.shadowColor = `rgba(${COFFEE_COLOR.glow},${Math.min(1, pulse + burst)})`;
    for(const blur of [4, 8, 14, 22, 32]){ ctx.shadowBlur = blur * (1 + burst) * scale; ctx.drawImage(cup.empty, 0, 0); }
    ctx.restore();
  }
  ctx.save();
  ctx.shadowColor = COFFEE_COLOR.shadow; ctx.shadowBlur = 14 * scale;
  ctx.shadowOffsetX = ctx.shadowOffsetY = 9 * Math.SQRT1_2 * scale;
  ctx.drawImage(cup.empty, 0, 0);
  ctx.restore();
  if(save.coffeeLevel > .002){
    const s = surface(save.coffeeLevel);
    ctx.globalAlpha = Math.max(.8, Math.min(1, save.coffeeLevel / .3) ** .8);
    ctx.drawImage(cup.liquid, s.x - s.r, s.y - s.r, 2 * s.r, 2 * s.r);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
function drawEffectGauge(){
  const left = save.coffeeEffect / effectMs();
  const span = Math.PI * .6, a0 = Math.atan2(PLATE.y - CUP_POS.y, PLATE.x - CUP_POS.x) - Math.PI / 6 - span / 2, R = cup.r + 18, gap = 6 / R;
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = COFFEE_COLOR.track;
  band(CUP_POS.x, CUP_POS.y, R, 12, a0, a0 + span, 6);
  ctx.fillStyle = ctx.strokeStyle = COFFEE_COLOR.bar;
  if(left > 0) band(CUP_POS.x, CUP_POS.y, R, 6, a0 + gap, a0 + gap + (span - 2 * gap) * left, 3);
  ctx.restore();
}
function drawRefillTimer(){
  const text = Math.ceil((1 - save.coffeeLevel) * refillMs() / 1000) + '秒', y = CUP_POS.y - cup.r - 10;
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.lineJoin = 'round';
  ctx.font = '800 26px "M PLUS Rounded 1c",sans-serif';
  ctx.lineWidth = 5; ctx.strokeStyle = COFFEE_COLOR.timerEdge; ctx.strokeText(text, CUP_POS.x, y);
  ctx.fillStyle = COFFEE_COLOR.timer; ctx.fillText(text, CUP_POS.x, y);
  ctx.restore();
}
function drawSteam(){
  for(const p of steam){
    const t = p.life / p.max, a = Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t) * (p.full ? .13 : .07);
    const {x, y: y0} = cupToWorld(p.u, p.v), y = y0 - p.life * .006, r = p.r * cup.s * 2.2;
    ctx.globalAlpha = a;
    ctx.drawImage(cup.steam, x - r, y - r, 2 * r, 2 * r);
  }
  ctx.globalAlpha = 1;
}
function coffeeStatus(){
  if(!save.wake) return '置いていない';
  if(effectOn()) return `効果中 残り${(save.coffeeEffect / 1000).toFixed(1)}秒`;
  return coffeeFull() ? '満杯' : `注ぎ直し ${Math.round(save.coffeeLevel * 100)}%`;
}
function drawCoffee(){
  if(!cupReady()) return;
  drawCup();
  if(effectOn()) drawEffectGauge();
  else if(!coffeeFull()) drawRefillTimer();
  drawSteam();
}

let UPS = null;
const upVal = key => UPS[key].values[save[key]];
const upText = (u, lv) => u.values[lv] === 0 && u.zero ? u.zero : u.unit.replace('{}', u.digits ? u.values[lv].toFixed(u.digits) : u.values[lv]);
const FRESH = {eaten: 0, bites: 0, got: 0, time: 0, doneAt: 0, kcal: 0, mouth: 0, absorb: 0, greed: 0, bold: 0, grit: 0, auto: 0, wake: 0, coffeeLevel: 1, coffeeEffect: 0};
const save = {...FRESH, ...JSON.parse(localStorage.getItem('toastBite') || '{}')};
const store = () => localStorage.setItem('toastBite', JSON.stringify(save));
addEventListener('pagehide', store);
const fmt = n => Math.floor(n).toLocaleString();
const num = v => `<span class="num">${v}</span>`;
const KD = '〇一二三四五六七八九';
const digits = n => String(n).replace(/\d/g, c => KD[c]);
const kan = n => { n = Math.floor(n); const m = n / 10000 | 0, r = n % 10000; return (m ? digits(m) + '万' : '') + (r || !m ? digits(r) : ''); };
function trad(n){
  n = Math.floor(n);
  let s = '';
  if(n >= 10000){ s = trad(n / 10000 | 0) + '万'; n %= 10000; }
  for(const [v, c] of [[1000, '千'], [100, '百'], [10, '十']]){ const d = n / v | 0; if(d) s += (d > 1 ? KD[d] : '') + c; n %= v; }
  return s + (n ? KD[n] : '') || '〇';
}
function paperPhoto(w, h, top){
  const c = canvas(w, h), x = c.getContext('2d'), R = rng(3), s = Math.min(620 / Math.min(w, h), W / w, H / h);
  const sx = Math.min(Math.max(0, PLATE.x - w * s / 2), W - w * s), sy = Math.min(Math.max(0, PLATE.y - h * s / 2), H - h * s);
  x.drawImage(bg, sx + (bg.width - W) / 2, sy, w * s, h * s, 0, 0, w, h);
  x.translate((PLATE.x - sx) / s, (PLATE.y - sy) / s); x.scale(1 / s, 1 / s);
  if(top){
    x.shadowColor = 'rgba(70,40,15,.35)'; x.shadowBlur = 14; x.shadowOffsetX = 5; x.shadowOffsetY = 7;
    x.drawImage(top, -top.width / 2, -top.height / 2);
  } else for(let i = 0; i < 90; i++){
    const a = R() * TAU, d = R() ** .6 * 200;
    drawCrumb(x, crumbShape(R, Math.cos(a) * d, Math.sin(a) * d));
  }
  return c.toDataURL('image/jpeg', .88);
}
function showPaper(){
  const d = new Date(save.doneAt || Date.now()), s = save.time / 1000 | 0;
  const hh = s / 3600 | 0, mm = s / 60 % 60 | 0, ss = s % 60, per = save.time / 1000 / GOAL;
  const time = (hh ? trad(hh) + '時間' : '') + (mm ? trad(mm) + '分' : '') + (ss || !(hh || mm) ? trad(ss) + '秒' : '');
  const date = `${trad(d.getMonth() + 1)}月${trad(d.getDate())}日`;
  $('pInfo').textContent = `${digits(d.getFullYear())}年（令和${trad(d.getFullYear() - 2018)}年）${date}　${'日月火水木金土'[d.getDay()]}曜日`;
  $('pK1').textContent = trad(GOAL);
  $('pSub').textContent = `${time}の新記録`;
  $('pCap1').textContent = `トースト${trad(GOAL)}枚を食べ終えた皿（${date}、ある食卓で）`;
  $('pPhoto1').src = paperPhoto(398, 302);
  $('pPhoto2').src = breads.butter ? paperPhoto(146, 110, breads.butter.cv) : '';
  $('pStats').innerHTML = [['枚数', fmt(GOAL) + '枚'], ['時間', `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`], ['かじった', fmt(save.bites) + '回'], ['カロリー', fmt(save.got)], ['1枚の秒数', per.toFixed(1) + '秒'], ['1枚の口数', Math.round(save.bites / GOAL) + '口']].map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('');
  $('pA').textContent = `${date}、ある食卓で、トースト${trad(GOAL)}枚を${time}で食べきる世界新記録が生まれた。かじった回数はのべ${kan(save.bites)}回。摂取したカロリーは${kan(save.got)}キロカロリーで、成人のおよそ${kan(save.got / 2000)}日分にあたる。一枚あたりの所要時間は平均${trad(Math.round(per))}秒で、従来の記録を${trad(Math.max(1, s * .25 / 60))}分縮めた。最後の一枚を食べ終えると、本人は手を合わせ「ごちそうさま」と述べた。次の挑戦について問われると、「機会があれば」と闘志をのぞかせた。`;
  const paper = $('paper'), all = paper.textContent;
  Promise.all(['700 13px "Noto Sans JP"', '900 40px "Noto Sans JP"', '900 44px "Noto Serif JP"'].map(f => document.fonts.load(f, all))).catch(() => {}).then(() => {
    $('clear').hidden = false;
    paper.style.animation = 'none';
    fitPaper();
    ['pA', 'pB', 'pC'].forEach(id => setLines($(id)));
    paper.offsetWidth;
    paper.style.animation = '';
  });
}
function setLines(el){
  const fs = parseFloat(el.style.fontSize), cols = +el.style.columnCount || 1;
  const n = Math.floor((parseFloat(el.style.height) - parseFloat(getComputedStyle(el).columnGap) * (cols - 1)) / cols / fs);
  const lines = [];
  let line = [], count = 0, cap = n - 1;
  for(const part of el.innerHTML.replace(/<br>/g, '').split(/(<[^>]+>)/)){
    if(part[0] === '<'){ line.push(part); continue; }
    for(const c of part){
      if(count >= cap && !'、。」』）'.includes(c)){
        const next = [];
        while('「『（'.includes(line.at(-1))) next.unshift(line.pop());
        lines.push(line); line = next; count = next.length; cap = n;
      }
      line.push(c); count++;
    }
  }
  lines.push(line);
  el.innerHTML = lines.map(l => l.join('')).join('<br>');
  el.style.lineHeight = parseFloat(el.style.width) / Math.ceil(lines.length / cols) - .01 + 'px';
}
const fitPaper = () => $('paper').style.zoom = Math.min(1, (innerHeight - 100) / 944, (innerWidth - 20) / 640);
addEventListener('resize', fitPaper);
let shopKey = '';
function renderShop(){
  const rows = Object.entries(UPS).map(([key, u]) => {
    const lv = save[key], max = u.cost.length, maxed = lv >= max, cost = u.cost[lv], once = max === 1;
    const price = maxed ? (once ? '習得済み' : 'MAX') : fmt(cost) + '<small>kcal</small>';
    const desc = lv === 0 && u.intro ? u.intro.replace('{effect}', u.effect) : once ? u.label : `${u.label} ${num(upText(u, lv))}` + (maxed ? '' : ` → ${num(upText(u, lv + 1))}`);
    return {key, cost, maxed, disabled: maxed || save.kcal < cost, html: `<div class="row"><span class="name">${u.name}</span>${once ? '' : `<span class="lv">Lv${lv}</span>`}<span class="dots"></span><span class="price num">${price}</span></div><div class="desc">${desc}</div>`};
  });
  const k = JSON.stringify(rows);
  if(k === shopKey) return;
  shopKey = k;
  const el = $('shop');
  el.innerHTML = '<div class="cap">強化</div>';
  for(const {key, cost, maxed, disabled, html} of rows){
    const b = document.createElement('button');
    b.className = 'up' + (maxed ? ' done' : '');
    b.disabled = disabled;
    b.innerHTML = html;
    b.onclick = () => { save.kcal -= cost; save[key]++; playLevelUp(); store(); updateHud(); };
    el.appendChild(b);
  }
}
function updateHud(){
  if(toast.total){ $('rest').textContent = (toast.rest / toast.total * 100).toFixed(1); $('cnt').textContent = toast.bites; $('dBread').textContent = toast.bread.label; }
  $('kcal').textContent = fmt(save.kcal);
  $('eaten').textContent = fmt(save.eaten);
  if(save.eaten < GOAL){ $('clear').hidden = true; delete $('clear').dataset.on; }
  else if(!$('clear').dataset.on){ $('clear').dataset.on = 1; showPaper(); }
  renderShop();
}

let mouse = null, lastAuto = 0, lastFrame = performance.now();
const toLogical = e => { const r = cv.getBoundingClientRect(); return {x: (e.clientX - r.left) / scale - OX, y: (e.clientY - r.top) / scale}; };
cv.addEventListener('mousemove', e => mouse = toLogical(e));
cv.addEventListener('mouseleave', () => mouse = null);
const playing = () => toast.bread && save.eaten < GOAL;
cv.addEventListener('mousedown', e => { const p = toLogical(e); if(!playing()) return; onCup(p) ? drink() : bite(aim(p)); });
setInterval(() => {
  if(!save.auto || !mouse || onCup(mouse) || !playing() || performance.now() - lastAuto < 1000 / upVal('auto')) return;
  const p = aim(mouse);
  if(judge(snap(p)).ok){ bite(p); lastAuto = performance.now(); }
}, 20);

const TIER = [{size: 22, fill: '#fbf6ea'}, {size: 27, fill: '#ffd36a'}, {size: 34, fill: '#ff8a5c'}];
const pv = canvas(1, 1), pctx = pv.getContext('2d');
function updateParticles(dt){
  const f = dt / (1000 / 60), damp = .88 ** f;
  for(const c of crumbs){ c.x += c.vx * f; c.y += c.vy * f; c.a += c.va * f; c.vx *= damp; c.vy *= damp; c.va *= damp; c.life -= .0015 * f; }
  for(const fl of floats){ fl.y -= .6 * f; fl.life -= .012 * f; }
  for(const list of [crumbs, floats]) for(let i = list.length - 1; i >= 0; i--) if(list[i].life <= 0) list.splice(i, 1);
  toast.shake = Math.max(0, toast.shake - .6 * f);
}
function drawToast(){
  const t = toast, sx = t.shake ? (rand() - .5) * t.shake : 0;
  const a = Math.min(1, (performance.now() - t.shownAt) / APPEAR_MS);
  const sc = 1.12 - .12 * (1 + 2.2 * (a - 1) ** 3 + 1.2 * (a - 1) ** 2), lift = (1 - a) * 18;
  ctx.save();
  ctx.globalAlpha = Math.min(1, a * 2.5);
  ctx.shadowColor = 'rgba(70,40,15,.35)'; ctx.shadowBlur = 14 + lift; ctx.shadowOffsetX = 5 + lift * .4; ctx.shadowOffsetY = 7 + lift;
  ctx.translate(PLATE.x + sx, PLATE.y - lift); ctx.scale(sc, sc);
  ctx.drawImage(t.cv, -t.cv.width / 2, -t.cv.height / 2);
  ctx.restore();
}
function drawCrumbs(){
  for(const c of crumbs){
    ctx.globalAlpha = Math.max(0, Math.min(1, c.life * 4));
    drawCrumb(ctx, c);
  }
  ctx.globalAlpha = 1;
}
function drawFloats(){
  ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = '#3a2a1c';
  for(const f of floats){
    const s = TIER[f.tier];
    ctx.font = `800 ${s.size}px "M PLUS Rounded 1c",sans-serif`;
    ctx.globalAlpha = Math.max(0, Math.min(1, f.life * 2.5));
    ctx.strokeText(f.t, f.x, f.y);
    ctx.fillStyle = s.fill; ctx.fillText(f.t, f.x, f.y);
  }
  ctx.globalAlpha = 1; ctx.textAlign = 'start';
}
function drawJudge(){
  const p = snap(aim(mouse)), j = judge(p), t = toast;
  if(pv.width !== t.cv.width || pv.height !== t.cv.height){ pv.width = t.cv.width; pv.height = t.cv.height; }
  pctx.globalCompositeOperation = 'source-over';
  pctx.clearRect(0, 0, pv.width, pv.height);
  trace(pctx, biteShape(p, j.dir), t.x, t.y);
  pctx.fillStyle = j.ok ? 'rgba(60,210,90,.55)' : 'rgba(235,50,40,.55)'; pctx.fill();
  pctx.globalCompositeOperation = 'destination-in'; pctx.drawImage(t.cv, 0, 0);
  ctx.drawImage(pv, t.x, t.y);
}
function frame(){
  const now = performance.now(), dt = Math.min(100, now - lastFrame);
  if(playing()) save.time += Math.min(1000, now - lastFrame);
  lastFrame = now;
  updateCoffee(now, dt); updateSteam(now, dt); updateParticles(dt);
  if(document.body.classList.contains('debug')) $('dCoffee').textContent = coffeeStatus();
  ctx.setTransform(scale * dpr, 0, 0, scale * dpr, OX * scale * dpr, 0);
  if(bg) ctx.drawImage(bg, (W - bg.width) / 2, 0);
  if(toast.bread){
    drawCrumbs();
    if(save.eaten < GOAL) drawToast();
    drawCoffee();
    drawFloats();
    if(mouse && !onCup(mouse)) drawJudge();
    cv.style.cursor = onCup(mouse) && coffeeFull() ? 'pointer' : 'crosshair';
  }
  requestAnimationFrame(frame);
}

$('reset').onclick = $('sBread').onchange = () => toast.bread && resetToast();
$('goalN').textContent = fmt(GOAL);
$('near').onclick = () => { save.eaten = GOAL - 1; store(); updateHud(); };
$('rich').onclick = () => { save.kcal += 10000; store(); updateHud(); };
$('dMax').onclick = () => { for(const [key, u] of Object.entries(UPS)) save[key] = u.cost.length; store(); updateHud(); };
$('dFill').onclick = () => { save.coffeeLevel = 1; save.coffeeEffect = 0; fullAt = performance.now(); store(); };
$('dDrink').onclick = () => { save.coffeeLevel = 1; save.coffeeEffect = 0; drink(); };
const restart = () => { Object.assign(save, FRESH); store(); toast.bread ? resetToast() : updateHud(); };
$('again').onclick = restart;
$('wipe').onclick = () => confirm('kcal と強化をすべて消して、最初からにしますか？') && restart();

fit();
Promise.all([loadBreads(), loadJson('upgrades.json').then(u => UPS = u)]).then(() => { fit(); restoreToast(); frame(); }, f => alert(f + ' が読めませんでした'));
