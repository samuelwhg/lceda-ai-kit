#!/usr/bin/env node
/**
 * lceda-check.mjs — EasyEDA Pro (.eprj3) 工程自检工具（跨项目复用）
 *
 * 用法（在目标工程根目录执行，或用第一个参数传工程根）：
 *   node tools/lceda-check.mjs stats
 *   node tools/lceda-check.mjs nets
 *   node tools/lceda-check.mjs bom  [--bom <xlsx>] [--pnp <xlsx>]
 *   node tools/lceda-check.mjs drill [--zip <gerber.zip>]
 *   node tools/lceda-check.mjs space [--min 5.98] [--top 20]
 *   node tools/lceda-check.mjs fresh
 *
 * 全部为只读检查，不修改任何文件。退出码：0 = 全部通过，1 = 有失败项。
 * 零依赖，只用到 node:fs / node:path / node:zlib，需要 Node >= 18。
 */
import fs from 'node:fs';
import path from 'node:path';
import { readZip, xlsxRows } from './lceda-xlsx.mjs';

// ---------------------------------------------------------------- 基础读取
const root = process.argv[2] && !process.argv[2].startsWith('--') && fs.existsSync(process.argv[2])
  ? path.resolve(process.argv[2]) : process.cwd();

function findOne(dir, re) {
  if (!fs.existsSync(dir)) return null;
  const hit = fs.readdirSync(dir).filter(f => re.test(f))
    .map(f => { const p = path.join(dir, f); return { p, m: fs.statSync(p).mtimeMs }; })
    .sort((a, b) => b.m - a.m);
  return hit.length ? hit[0].p : null;
}
function walkFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkFiles(p));
    else out.push(p);
  }
  return out;
}
const PCB = findOne(path.join(root, 'pcb'), /\.epcb2$/i);


if (!PCB) { console.error('未找到 pcb/*.epcb2，请在工程根目录执行'); process.exit(1); }

const pay = s => { const i = s.indexOf('||'); return i < 0 ? '' : s.slice(i + 2).replace(/\|\s*$/, ''); };
const recId = s => { const m = s.match(/^\{"type":"[^"]+","ticket":\d+,"id":"((?:[^"\\]|\\.)*)"/); return m ? JSON.parse('"' + m[1] + '"') : null; };

function parseBoard(file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const docs = []; let cur = null;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('{"type":"DOCHEAD"')) {
      const h = JSON.parse(pay(lines[i]));
      if (cur) cur.end = i;
      cur = { start: i, end: lines.length, docType: h.docType, uuid: h.uuid };
      docs.push(cur);
    }
  }
  const footprints = new Map();
  for (const d of docs) {
    if (d.docType !== 'FOOTPRINT') continue;
    const pads = [];
    for (const L of lines.slice(d.start, d.end)) {
      if (!L.startsWith('{"type":"PAD"')) continue;
      const p = pay(L); if (!p.trim()) continue;
      const o = JSON.parse(p);
      const ang = o.padAngle || 0;
      const swap = Math.abs(((ang % 180) + 180) % 180 - 90) < 1;
      pads.push({ id: recId(L), num: o.num, x: o.centerX, y: o.centerY,
        w: swap ? o.defaultPad.height : o.defaultPad.width,
        h: swap ? o.defaultPad.width : o.defaultPad.height,
        layer: o.layerId, hole: o.hole });
    }
    footprints.set(d.uuid, pads);
  }
  const comps = new Map();
  for (const L of lines) {
    if (!L.startsWith('{"type":"COMPONENT"')) continue;
    const p = pay(L); if (!p.trim()) continue;
    const o = JSON.parse(p);
    const inner = (o.attrs && o.attrs['Unique ID']) || undefined;
    comps.set(recId(L), { id: recId(L), x: o.x, y: o.y, angle: o.angle || 0, layer: o.layerId, layerId: o.layerId, attrs: o.attrs || {}, uniqueId: inner });
  }
  for (const L of lines) {
    if (!L.startsWith('{"type":"ATTR"')) continue;
    const p = pay(L); if (!p.trim()) continue;
    const o = JSON.parse(p);
    const c = comps.get(o.parentId); if (c) c[o.key] = o.value;
  }
  const padNet = new Map(); const dupPadNet = [];
  for (const L of lines) {
    if (!L.startsWith('{"type":"PAD_NET"')) continue;
    const p = pay(L); if (!p.trim()) continue;
    const a = JSON.parse(recId(L));
    const o = JSON.parse(p);
    const c = comps.get(a[1]); if (!c || !c.Designator) continue;
    const key = c.Designator + '|' + a[2];
    if (padNet.has(key) && padNet.get(key).net !== o.padNet) dupPadNet.push(key);
    if (!padNet.has(key) || (o.padNet && !padNet.get(key).net)) padNet.set(key, { net: o.padNet || '', padId: a[3] });
  }
  const nets = new Set();
  for (const L of lines) {
    if (!L.startsWith('{"type":"NET"')) continue;
    const a = JSON.parse(recId(L)); if (a[1]) nets.add(a[1]);
  }
  const tracks = [], vias = [];
  for (const L of lines) {
    if (L.startsWith('{"type":"LINE"')) {
      const p = pay(L); if (!p.trim()) continue;
      const o = JSON.parse(p); if (!o.netName) continue;
      tracks.push(o);
    } else if (L.startsWith('{"type":"VIA"')) {
      const p = pay(L); if (!p.trim()) continue;
      const o = JSON.parse(p); if (!o.netName) continue;
      vias.push(o);
    }
  }
  return { lines, docs, footprints, comps, padNet, dupPadNet, nets, tracks, vias };
}

// ---------------------------------------------------------------- 几何
const rot = (x, y, deg) => { const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [x * c - y * s, x * s + y * c]; };
const padBox = (c, p) => {
  // EasyEDA 底面放置 = 先旋转再镜像 X（矩形镜像后轴向不变，ang 仍用 c.angle）
  const [dx, dy] = rot(p.x, p.y, c.angle);
  const mx = c.layer === 2 ? -dx : dx;
  return { cx: c.x + mx, cy: c.y + dy, w: p.w, h: p.h, ang: c.angle };
};
/** 线段-线段最短距离；0 表示相交 */
function segSeg(p1, p2, p3, p4) {
  const d = (A, B, P) => {
    const vx = B[0] - A[0], vy = B[1] - A[1], wx = P[0] - A[0], wy = P[1] - A[1];
    const L = vx * vx + vy * vy;
    let s = L ? (wx * vx + wy * vy) / L : 0;
    s = Math.max(0, Math.min(1, s));
    return Math.hypot(P[0] - (A[0] + s * vx), P[1] - (A[1] + s * vy));
  };
  const cross = (A, B, C) => (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
  if (((cross(p1, p2, p3) > 0) !== (cross(p1, p2, p4) > 0)) && ((cross(p3, p4, p1) > 0) !== (cross(p3, p4, p2) > 0))) return 0;
  return Math.min(d(p1, p2, p3), d(p1, p2, p4), d(p3, p4, p1), d(p3, p4, p2));
}
/** 焊盘(带旋转)与线段的最短距离；0 表示穿过 */
function padSegDist(pb, t) {
  const local = (x, y) => {
    const [dx, dy] = rot(x - pb.cx, y - pb.cy, -pb.ang);
    return [dx, dy];
  };
  const a = local(t.startX, t.startY), b = local(t.endX, t.endY);
  const hw = pb.w / 2, hh = pb.h / 2;
  if (Math.abs(a[0]) <= hw && Math.abs(a[1]) <= hh) return 0;
  if (Math.abs(b[0]) <= hw && Math.abs(b[1]) <= hh) return 0;
  const rect = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  let m = Infinity;
  for (let i = 0; i < 4; i++) m = Math.min(m, segSeg(a, b, rect[i], rect[(i + 1) % 4]));
  return m;
}
/** 两个旋转焊盘的距离（边-边精确） */
function padPadDist(A, B) {
  const corners = pb => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const [dx, dy] = rot(sx * pb.w / 2, sy * pb.h / 2, pb.ang);
    return [pb.cx + dx, pb.cy + dy];
  });
  const ca = corners(A), cb = corners(B);
  let m = Infinity;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) m = Math.min(m, segSeg(ca[i], ca[(i + 1) % 4], cb[j], cb[(j + 1) % 4]));
  return m;
}
/** 走线-走线最短距离（边-边） */
function trackTrackDist(a, b) {
  const d = segSeg([a.startX, a.startY], [a.endX, a.endY], [b.startX, b.startY], [b.endX, b.endY]);
  return d - a.width / 2 - b.width / 2;
}


// ---------------------------------------------------------------- zip / xlsx
// ---------------------------------------------------------------- 命令
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const board = parseBoard(PCB);
const placed = [...board.comps.values()].filter(c => c.Designator && !/\?$/.test(c.Designator));
const designators = placed.map(c => c.Designator).sort();
let fail = 0;

function cmdStats() {
  const t = {};
  for (const L of board.lines) { const m = L.match(/^\{"type":"([A-Z_0-9]+)"/); if (m) t[m[1]] = (t[m[1]] || 0) + 1; }
  const byLayer = {};
  for (const tr of board.tracks) byLayer[tr.layerId] = (byLayer[tr.layerId] || 0) + 1;
  const widths = {};
  for (const tr of board.tracks) widths[tr.width] = (widths[tr.width] || 0) + 1;
  console.log(`文件 ${path.relative(root, PCB)}  行数 ${board.lines.length}  文档 ${board.docs.length}`);
  console.log(`放置器件 ${placed.length}  具名网络 ${board.nets.size}  走线 ${board.tracks.length}  过孔 ${board.vias.length}`);
  console.log('走线分层', JSON.stringify(byLayer), ' 线宽', JSON.stringify(widths));
  console.log('记录类型', JSON.stringify(Object.fromEntries(Object.entries(t).sort((a, b) => b[1] - a[1]))));
}

function cmdNets() {
  const byComp = new Map();
  let nc = 0;
  for (const [k, v] of board.padNet) {
    const [d] = k.split('|');
    if (!byComp.has(d)) byComp.set(d, []);
    byComp.get(d).push(v.net || '');
    if (!v.net) nc++;
  }
  const netPads = {};
  for (const [k, v] of board.padNet) if (v.net) netPads[v.net] = (netPads[v.net] || 0) + 1;
  const lonely = Object.entries(netPads).filter(([, n]) => n < 2).map(([n]) => n);
  const quad = placed.filter(c => !byComp.has(c.Designator));
  console.log(`焊盘网络记录 ${board.padNet.size}  有网 ${board.padNet.size - nc}  NC ${nc}`);
  console.log(`具名网络 ${Object.keys(netPads).length}  单焊盘网络 ${lonely.length ? lonely.join(',') : '无'}`);
  if (board.dupPadNet.length) { console.log('⚠ 重复 PAD_NET（同焊盘多条不同网络）:', board.dupPadNet.join(', ')); fail = 1; }
  const noNet = [];
  for (const [k, v] of board.padNet) if (!v.net) noNet.push(k);
  if (noNet.length) console.log('NC 焊盘:', noNet.join(' '));
  if (quad.length) { console.log('⚠ 无 PAD_NET 的器件（贴片但无网络）:', quad.map(c => c.Designator).join(', ')); fail = 1; }
  // 有网焊盘但无任何铜（GND 靠铺铜，单列）
  const noCopper = [];
  for (const [k, v] of board.padNet) {
    if (!v.net || v.net === 'GND') continue;
    const [d, num] = k.split('|');
    const c = placed.find(x => x.Designator === d); if (!c) continue;
    const pad = (board.footprints.get(c.Footprint) || []).find(p => p.num === num); if (!pad) continue;
    const pb = padBox(c, pad);
    const cu = board.tracks.some(t => t.netName === v.net && padSegDist(pb, t) <= 1.5)
      || board.vias.some(x => x.netName === v.net && Math.abs(x.centerX - pb.cx) <= pb.w / 2 && Math.abs(x.centerY - pb.cy) <= pb.h / 2);
    if (!cu) noCopper.push(k + '(' + v.net + ')');
  }
  if (noCopper.length) { console.log('⚠ 有网络但无走线/过孔接入:', noCopper.join(' ')); fail = 1; }
  else console.log('有网络焊盘均有铜接入（GND 未计入，靠铺铜）');
}

function cmdBom() {
  const bomFile = opt('bom', findOne(path.join(root, 'production'), /BOM.*\.xlsx$/i));
  if (!bomFile || !fs.existsSync(bomFile)) {
    console.log('未找到 BOM xlsx（production/BOM*.xlsx），先用 --bom <文件> 指定');
    fail = 1; return;
  }
  let rows;
  try { rows = xlsxRows(bomFile); } catch (e) { console.log('BOM 读取失败:', bomFile, e.message); fail = 1; return; }
  if (!rows.length) { console.log('BOM 为空:', bomFile); fail = 1; return; }
  console.log('BOM 文件', path.relative(root, bomFile));
  const hdr = rows[0].map(s => s.trim().toLowerCase());
  const di = hdr.findIndex(h => /designator/.test(h));
  const qi = hdr.findIndex(h => /quantity/.test(h));
  if (di < 0) { console.log('BOM 表头未找到 Designator 列'); fail = 1; return; }
  const bom = [];
  let qty = 0;
  for (const r of rows.slice(1)) {
    if (!r[di]) continue;
    const d = r[di].split(/[,;\s]+/).filter(Boolean);
    d.forEach(x => bom.push(x));
    if (qi >= 0) qty += Number(r[qi]) || 0;
  }
  const pcbSet = new Set(designators), bomSet = new Set(bom);
  const missing = designators.filter(d => !bomSet.has(d));
  const extra = bom.filter(d => !pcbSet.has(d));
  console.log(`PCB ${designators.length} 件 / BOM ${bom.length} 个位号（数量合计 ${qty}）`);
  if (missing.length) {
    console.log('BOM 缺少:', missing.join(', '));
    console.log('  提示：若缺的都是直插件，检查导出选项是否误选「仅贴片」；若含贴片件，检查该件的「加入 BOM」属性。');
    fail = 1;
  }
  if (extra.length) { console.log('BOM 多出:', extra.join(', ')); fail = 1; }
  if (!missing.length && !extra.length) console.log('BOM 与 PCB 位号一致');
  const pnp = opt('pnp', findOne(path.join(root, 'production'), /(pick|place|pnp).*\.xlsx$/i));
  if (pnp) {
    const pr = xlsxRows(pnp);
    const pd = pr[0].findIndex(h => /designator/i.test(h));
    const ps = new Set(pr.slice(1).map(r => r[pd]).filter(Boolean));
    const pMiss = designators.filter(d => !ps.has(d));
    const pExtra = [...ps].filter(d => !pcbSet.has(d));
    console.log(`PnP ${ps.size} 件` + (pMiss.length ? `  缺 ${pMiss.join(',')}` : '') + (pExtra.length ? `  多 ${pExtra.join(',')}` : ''));
    if (pMiss.length || pExtra.length) fail = 1;
  }
}

function cmdDrill() {
  const zip = opt('zip', findOne(path.join(root, 'production'), /gerber.*\.zip$/i));
  if (!zip) { console.log('未找到 Gerber zip（production/Gerber*.zip），先用 --zip <文件> 指定'); fail = 1; return; }
  const z = readZip(zip);
  const drills = [...z.keys()].filter(n => /\.drl$/i.test(n));
  console.log('钻孔文件:', drills.join(', ') || '无');
  const tools = new Set();
  let npth = false;
  for (const n of drills) {
    const txt = z.get(n).toString('utf8');
    if (/NPTH|NON[_ ]?PLATED/i.test(n) || /TYPE=NPTH|NON[_ ]?PLATED/i.test(txt)) npth = true;
    for (const m of txt.matchAll(/T\d+C([\d.]+)/g)) tools.add((+m[1]).toFixed(3));
  }
  console.log('刀径(mm):', [...tools].sort().join(', ') || '无');
  // 板级 PAD 的孔 = 实际要钻的孔；与刀径逐个比对，不写死任何孔径
  const holes = [];
  for (const d of board.docs) {
    if (d.docType !== 'PCB') continue;
    for (const L of board.lines.slice(d.start, d.end)) {
      if (!L.startsWith('{"type":"PAD"')) continue;
      const p = pay(L); if (!p.trim()) continue;
      const o = JSON.parse(p);
      if (!o.hole || !o.hole.width) continue;
      holes.push({ mm: o.hole.width * 0.0254, plated: o.plated !== false });
    }
  }
  const toolMm = [...tools].map(Number);
  const missing = holes.filter(h => !toolMm.some(t => Math.abs(t - h.mm) <= 0.05));
  if (holes.length) console.log(`板级孔 ${holes.length} 个（PTH ${holes.filter(h => h.plated).length} / NPTH ${holes.filter(h => !h.plated).length}）`);
  if (missing.length) {
    console.log('⚠ PCB 有孔但 Gerber 刀径里没有:', [...new Set(missing.map(h => h.mm.toFixed(2) + 'mm'))].join(', '));
    fail = 1;
  }
  if (holes.some(h => !h.plated) && !npth) { console.log('⚠ PCB 有非金属化孔，但没有 NPTH 钻孔文件（导出时未勾 NPTH）'); fail = 1; }
}


function cmdSpace() {
  const min = Number(opt('min', '5.98'));
  const top = Number(opt('top', '20'));
  const pads = [];
  for (const c of placed) for (const p of (board.footprints.get(c.Footprint) || [])) {
    const net = board.padNet.get(c.Designator + '|' + p.num);
    pads.push({ name: c.Designator + '.' + p.num, net: (net && net.net) || '', layer: p.layer === 12 ? 12 : c.layer, box: padBox(c, p) });
  }
  const sameLayer = (a, b) => a === 12 || b === 12 || a === b;
  const hits = [];
  for (let i = 0; i < pads.length; i++) {
    const A = pads[i];
    for (const t of board.tracks) {
      if (!sameLayer(A.layer, t.layerId) || (A.net && t.netName === A.net)) continue;
      const d = padSegDist(A.box, t) - t.width / 2;
      if (d < min) hits.push([d, `pad ${A.name}(${A.net || 'NC'}) vs trk ${t.netName}`, `(${t.startX},${t.startY})-(${t.endX},${t.endY}) L${t.layerId}`]);
    }
    for (const v of board.vias) {
      if (A.net && v.netName === A.net) continue;
      const d = padSegDist(A.box, { startX: v.centerX, startY: v.centerY, endX: v.centerX, endY: v.centerY }) - v.viaDiameter / 2;
      if (d < min) hits.push([d, `pad ${A.name}(${A.net || 'NC'}) vs via ${v.netName}`, `(${v.centerX},${v.centerY})`]);
    }
    for (let j = i + 1; j < pads.length; j++) {
      const B = pads[j];
      if (!sameLayer(A.layer, B.layer)) continue;
      if (A.net && B.net === A.net) continue;
      const d = padPadDist(A.box, B.box);
      if (d < min) hits.push([d, `pad ${A.name}(${A.net || 'NC'}) vs pad ${B.name}(${B.net || 'NC'})`, '']);
    }
  }
  const trk = board.tracks;
  for (let i = 0; i < trk.length; i++) {
    const a = trk[i];
    for (let j = i + 1; j < trk.length; j++) {
      const b = trk[j];
      if (a.layerId !== b.layerId || a.netName === b.netName) continue;
      const d = trackTrackDist(a, b);
      if (d < min) hits.push([d, `trk ${a.netName} vs trk ${b.netName}`, `L${a.layerId} (${a.startX},${a.startY})-(${a.endX},${a.endY})`]);
    }
    for (const v of board.vias) {
      if (v.netName === a.netName) continue;
      const d = padSegDist({ cx: v.centerX, cy: v.centerY, w: v.viaDiameter, h: v.viaDiameter, ang: 0 }, a) - a.width / 2;
      if (d < min) hits.push([d, `trk ${a.netName} vs via ${v.netName}`, `L${a.layerId} (${a.startX},${a.startY})-(${a.endX},${a.endY}) via(${v.centerX},${v.centerY})`]);
    }
  }
  hits.sort((a, b) => a[0] - b[0]);
  console.log(`同层异网络间距 < ${min} mil 的共 ${hits.length} 处`);
  for (const h of hits.slice(0, top)) console.log(`  ${h[0].toFixed(1).padStart(7)}  ${h[1]}  ${h[2]}`);
  if (hits.length) fail = 1;
}

function cmdFresh() {
  const src = walkFiles(path.join(root, 'pcb'))
    .concat(walkFiles(path.join(root, 'sch')))
    .filter(f => /\.(epcb2|esch2|ecfg|eprj3)$/i.test(f));
  const srcMax = Math.max(0, ...src.map(f => fs.statSync(f).mtimeMs));
  const prod = path.join(root, 'production');
  const targets = [
    ['BOM', findOne(prod, /BOM.*\.xlsx$/i)],
    ['Gerber', findOne(prod, /gerber.*\.zip$/i)],
    ['PnP', findOne(prod, /(pick|place|pnp).*\.xlsx$/i)],
  ];
  if (!src.length) { console.log('未找到 pcb/ 或 sch/ 源文件'); fail = 1; return; }
  const fmt = ms => new Date(ms).toLocaleString();
  console.log('源文件最新:', fmt(srcMax));
  for (const [name, f] of targets) {
    if (!f) { console.log(`⚠ ${name} 缺失（production/ 下没有对应文件）`); fail = 1; continue; }
    const m = fs.statSync(f).mtimeMs;
    const ok = m >= srcMax;
    console.log(`${ok ? 'ok  ' : '⚠ 旧 '}${name} ${fmt(m)}  ${path.relative(root, f)}`);
    if (!ok) fail = 1;
  }
}

const table = { stats: cmdStats, nets: cmdNets, bom: cmdBom, drill: cmdDrill, space: cmdSpace, fresh: cmdFresh };
const cmd = args.find(a => Object.prototype.hasOwnProperty.call(table, a));
if (!cmd) { console.log('用法: node tools/lceda-check.mjs <stats|nets|bom|drill|space|fresh> [工程根目录] [--选项]'); process.exit(1); }
table[cmd]();
process.exit(fail);


