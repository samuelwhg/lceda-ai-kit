#!/usr/bin/env node
/**
 * lceda-stock.mjs — 立创商城库存/可贴片核对（不限工程，跨项目复用）
 *
 * 用法：
 *   node tools/lceda-stock.mjs C25804 C14663 [--qty 10]
 *   node tools/lceda-stock.mjs --from-bom <BOM.xlsx> [--boards 5]
 *   node tools/lceda-stock.mjs --from-bom <BOM.xlsx> --urls     # 只列 型号/厂商/商城链接，用于抓手册
 *
 * 判据：在售 + 可贴片(SMT) + 库存 >= 需求 × --ratio(默认 1.1)
 * 数据源：嘉立创器件接口（编辑器放置器件时用的同一份数据），只读，不下载库内容。
 * 退出码：0 = 全部满足，1 = 有不满足项或查询失败。需要 Node >= 18。
 */
import fs from 'node:fs';
import path from 'node:path';
import { xlsxRows } from './lceda-xlsx.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const ratio = Number(opt('ratio', '1.1'));
const boards = Number(opt('boards', '1'));
const flatQty = Number(opt('qty', '1'));
const bomFile = opt('from-bom', null);
const urlsOnly = args.includes('--urls');

const API = 'https://easyeda.com/api/products/';
const HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36', Referer: 'https://easyeda.com/' };

const DELAY = Number(opt('delay', '1000'));
let nextSlot = 0;
async function throttle() {
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + DELAY;
  if (at > now) await new Promise(r => setTimeout(r, at - now));
}

async function fetchPart(lcsc) {
  let last = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    await throttle();
    const res = await fetch(API + encodeURIComponent(lcsc) + '/components', { headers: HEADERS });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('json')) { last = 'HTTP ' + res.status + ' 非 JSON（接口限流，等 1 分钟重试或调大 --delay）'; continue; }
    const json = await res.json();
    if (!json || !json.result) { last = '无此器件'; continue; }
    return json.result;
  }
  throw new Error(last || '查询失败');
}

function toItem(lcsc, need, result) {
  const cn = result.szlcsc || {};
  const intl = result.lcsc || {};
  const para = (result.dataStr && result.dataStr.head && result.dataStr.head.c_para) || {};
  const stock = Math.max(Number(cn.stock) || 0, Number(intl.stock) || 0);
  const price = Number(intl.price) || Number(cn.price) || 0;
  return {
    lcsc,
    need,
    title: result.title || '',
    stock,
    moq: Number(intl.min) || Number(cn.min) || 0,
    price,
    listed: stock > 0 || price > 0,
    smt: result.SMT === true,
    onSale: Number(result.jlcOnSale) === 1,
    partClass: para['JLCPCB Part Class'] || '',
    manu: para.Manufacturer || '',
    mpn: para['Manufacturer Part'] || '',
    url: (intl.url || cn.url || ''),
  };
}

function verdict(it) {
  const bad = [];
  if (!it.onSale) bad.push('不在售');
  if (!it.smt) bad.push('不可贴片');
  if (!it.listed) bad.push('商城无报价/无库存（自建器件或已下架），需人工确认');
  const need = Math.ceil(it.need);
  if (it.listed && it.stock < need) bad.push(`库存不足(${it.stock}<${need})`);
  return bad;
}

function line(it) {
  const bad = verdict(it);
  const need = Math.ceil(it.need);
  const moqWarn = it.moq > need ? ` 起订${it.moq}≥需求` : '';
  return [
    it.lcsc.padEnd(8),
    it.title.slice(0, 26).padEnd(28),
    `库存 ${String(it.stock).padStart(9)}  需求 ${String(need).padStart(5)}`,
    `¥${it.price.toFixed(4)}`,
    it.smt ? 'SMT' : '非SMT',
    it.onSale ? '在售' : '停售',
    it.partClass || '-',
    bad.length ? '⚠ ' + bad.join(' ') : 'ok' + moqWarn,
  ].join('  ');
}

async function main() {
  const ids = [];
  if (bomFile) {
    if (!fs.existsSync(bomFile)) { console.log('未找到 BOM:', bomFile); return 1; }
    const rows = xlsxRows(bomFile);
    const hdr = rows[0].map(s => s.trim().toLowerCase());
    const si = hdr.findIndex(h => /supplier part/.test(h));
    const qi = hdr.findIndex(h => /quantity/.test(h));
    if (si < 0) { console.log('BOM 表头未找到 Supplier Part 列'); return 1; }
    for (const r of rows.slice(1)) {
      const id = (r[si] || '').trim();
      if (!/^C\d+$/i.test(id)) continue;
      ids.push({ lcsc: id.toUpperCase(), need: Number(r[qi] || 1) * boards * ratio });
    }
    console.log(`BOM ${path.basename(bomFile)}：${ids.length} 个立创编号，${boards} 片，库存下限 = 数量×${ratio}`);
  }
  for (const a of args) if (/^C\d+$/i.test(a)) ids.push({ lcsc: a.toUpperCase(), need: flatQty * ratio });

  if (!ids.length) {
    console.log('用法: node tools/lceda-stock.mjs <C编号...> [--qty N]');
    console.log('      node tools/lceda-stock.mjs --from-bom <BOM.xlsx> [--boards N] [--ratio 1.1] [--urls]');
    return 1;
  }

  const seen = new Map();
  for (const it of ids) if (!seen.has(it.lcsc)) seen.set(it.lcsc, it);
  const queue = [...seen.values()];
  const out = [];
  let failed = 0;
  const worker = async () => {
    while (queue.length) {
      const it = queue.shift();
      try {
        out.push(toItem(it.lcsc, it.need, await fetchPart(it.lcsc)));
      } catch (e) {
        out.push({ lcsc: it.lcsc, need: it.need, title: '', stock: 0, moq: 0, price: 0, listed: false, smt: false, onSale: false, partClass: '', error: e.message });
      }
    }
  };
  await Promise.all([worker(), worker()]);

  out.sort((a, b) => a.lcsc.localeCompare(b.lcsc));
  if (urlsOnly) {
    for (const it of out) {
      if (it.error) { failed++; console.log(`${it.lcsc}\t错误: ${it.error}`); continue; }
      console.log([it.lcsc, it.title, it.manu, it.mpn, it.url].join('\t'));
    }
    return failed ? 1 : 0;
  }
  for (const it of out) {
    if (it.error) { failed++; console.log(it.lcsc.padEnd(8) + '  ⚠ 查询失败: ' + it.error); continue; }
    if (verdict(it).length) failed++;
    console.log(line(it));
  }
  console.log(failed ? `\n⚠ ${failed} 个器件不满足下单条件` : '\n全部满足下单条件');
  return failed ? 1 : 0;
}

process.exit(await main());
