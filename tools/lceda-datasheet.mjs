#!/usr/bin/env node
/**
 * lceda-datasheet.mjs — 数据手册下载、清单与文本抽取（配合 06-器件资料.md）
 *
 * 用法：
 *   node tools/lceda-datasheet.mjs --fetch <厂商> <料号> [--into <目录>] [--force]
 *   node tools/lceda-datasheet.mjs --scan [目录]      # 生成清单表（默认 <工程根>/docs/datasheets）
 *   node tools/lceda-datasheet.mjs --text <pdf> [--pages 1-3]
 *
 * 只对已验证有稳定直连模板的厂商（TI / ST / onsemi）下载；其余厂商提示用浏览器保存。
 * 依赖：core 只用 Node；page count / 文本抽取用系统的 pdfinfo / pdftotext（poppler），缺了自动降级。
 * 退出码：0 = 正常，1 = 参数错误 / 下载失败 / 目录为空 / 缺 pdftotext。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const TEMPLATES = {
  TI: p => `https://www.ti.com/lit/ds/symlink/${p.toLowerCase()}.pdf`,
  ST: p => `https://www.st.com/resource/en/datasheet/${p.toLowerCase()}.pdf`,
  onsemi: p => `https://www.onsemi.com/pdf/datasheet/${p.toLowerCase()}-d.pdf`,
};
const BIG_VENDORS = ['ADI', 'Renesas', 'Espressif', 'Nordic', 'Microchip', 'Silicon Labs', 'NXP', 'Rohm', 'Toshiba', 'Diodes', 'Maxim'];

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : null; };
const flagAt = name => args.indexOf('--' + name);

function has(bin) {
  try { execFileSync(bin, ['-v'], { stdio: 'pipe' }); return true; } catch { return false; }
}

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (/\.pdf$/i.test(e.name)) out.push(p);
  }
  return out;
}

function pdfInfo(file) {
  const r = { pages: '', title: '' };
  try {
    const t = execFileSync('pdfinfo', [file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    r.pages = (t.match(/^Pages:\s+(\d+)/m) || [])[1] || '';
    r.title = (t.match(/^Title:\s+(.+)$/m) || [])[1] || '';
  } catch { /* 没装 poppler 就留空 */ }
  return r;
}

function scan(dir) {
  const files = walk(dir);
  if (!files.length) {
    console.log(`目录里没有 PDF: ${dir}`);
    console.log('下载后按 <厂商>/<型号>.pdf 放进去，再跑一次 --scan');
    return 1;
  }
  const rows = files.map(f => {
    const buf = fs.readFileSync(f);
    const rel = path.relative(dir, f).replace(/\\/g, '/');
    const vendor = rel.includes('/') ? rel.split('/')[0] : '-';
    const model = path.basename(f, path.extname(f)).trim();
    const info = pdfInfo(f);
    return {
      model, vendor, rel, pages: info.pages || '-', title: info.title,
      size: (buf.length / 1024).toFixed(0) + 'K',
      sha: crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12),
    };
  });
  const byHash = new Map();
  for (const r of rows) byHash.set(r.sha, (byHash.get(r.sha) || 0) + 1);

  console.log('| 型号 | 厂商 | 页数 | 大小 | sha256 | 文件 |');
  console.log('|---|---|---|---|---|---|');
  for (const r of rows.sort((a, b) => a.vendor.localeCompare(b.vendor) || a.model.localeCompare(b.model))) {
    const dup = byHash.get(r.sha) > 1 ? ' ⚠重复' : '';
    console.log(`| ${r.model} | ${r.vendor} | ${r.pages} | ${r.size} | \`${r.sha}\` | ${r.rel}${dup} |`);
  }
  const dups = [...byHash.values()].filter(n => n > 1).length;
  console.log(`\n共 ${rows.length} 份，${dups} 组内容重复。`);
  console.log('把表贴到 docs/sources.md，并在每份手册的 wiki 页里写版本与 URL。');
  return 0;
}

function text(file) {
  if (!fs.existsSync(file)) { console.log('文件不存在:', file); return 1; }
  if (!has('pdftotext')) {
    console.log('缺 pdftotext（poppler-utils）。装法：scoop install poppler / choco install poppler / apt install poppler-utils');
    console.log('没有它时本工具只能出清单（--scan），不能抽正文。');
    return 1;
  }
  const pages = opt('pages');
  const a = ['-layout'];
  if (pages && /^\d+-\d+$/.test(pages)) {
    const [f, l] = pages.split('-');
    a.push('-f', f, '-l', l);
  }
  try {
    const out = execFileSync('pdftotext', [...a, file, '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    process.stdout.write(out);
    return 0;
  } catch (e) {
    console.log('抽取失败:', e.message);
    console.log('加密或扫描件（无文字层）抽不出正文，需要人工看图。');
    return 1;
  }
}

async function fetchPdf(vendorInput, part, into, force) {
  const canonical = Object.keys(TEMPLATES).find(k => k.toLowerCase() === String(vendorInput).toLowerCase());
  const vendor = canonical || vendorInput;
  const tpl = canonical ? TEMPLATES[canonical] : null;
  if (!tpl) {
    console.log(`❌ ${vendor} 没有稳定的直连模板，请用浏览器打开官网/商城页下载，存到 ${path.join(into, vendor, part + '.pdf')}`);
    if (BIG_VENDORS.some(v => v.toLowerCase() === String(vendor).toLowerCase())) {
      console.log(`   （${vendor} 属于反爬或文档号型地址，套件不猜 URL。）`);
    }
    return 1;
  }
  const url = tpl(part);
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36' } });
  const ct = res.headers.get('content-type') || '';
  if (!res.ok || !/pdf/i.test(ct)) {
    console.log(`❌ 下载失败 HTTP ${res.status} (${ct || '无 content-type'})  ${url}`);
    console.log('   料号不对、或该型号没有公开手册；换官网搜索或商城页链接。');
    return 1;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 10000) { console.log(`❌ 文件只有 ${buf.length} B，不像手册  ${url}`); return 1; }
  const dir = path.join(into, vendor);
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, part + '.pdf');
  if (fs.existsSync(out) && !force) {
    console.log(`已存在（加 --force 覆盖）: ${path.relative(process.cwd(), out)}`);
    return 0;
  }
  fs.writeFileSync(out, buf);
  console.log(`✅ ${(buf.length / 1024).toFixed(0)}K  ${path.relative(process.cwd(), out)}   ${url}`);
  return 0;
}

const fetchIdx = flagAt('fetch');
if (fetchIdx >= 0) {
  const vendor = args[fetchIdx + 1];
  const part = args[fetchIdx + 2];
  if (!vendor || !part || vendor.startsWith('--')) {
    console.log('用法: node tools/lceda-datasheet.mjs --fetch <厂商> <料号> [--into 目录] [--force]');
    console.log('支持直连: ' + Object.keys(TEMPLATES).join(' / '));
    process.exit(1);
  }
  const into = path.resolve(opt('into') || path.join(process.cwd(), 'docs', 'datasheets'));
  process.exit(await fetchPdf(vendor, part, into, args.includes('--force')));
}

const scanIdx = flagAt('scan');
if (scanIdx >= 0) {
  const next = args[scanIdx + 1];
  const dir = next && !next.startsWith('--') ? path.resolve(next) : path.resolve(process.cwd(), 'docs/datasheets');
  process.exit(scan(dir));
}
if (flagAt('text') >= 0) process.exit(text(opt('text')));

console.log('用法: node tools/lceda-datasheet.mjs --fetch <厂商> <料号> [--into 目录] [--force]');
console.log('      node tools/lceda-datasheet.mjs --scan [目录]');
console.log('      node tools/lceda-datasheet.mjs --text <pdf> [--pages 1-3]');
process.exit(1);
