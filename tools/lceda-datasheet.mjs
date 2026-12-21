#!/usr/bin/env node
/**
 * lceda-datasheet.mjs — 数据手册清单与文本抽取（配合 06-器件资料.md）
 *
 * 用法：
 *   node tools/lceda-datasheet.mjs --scan [目录]      # 生成清单表（默认 <工程根>/docs/datasheets）
 *   node tools/lceda-datasheet.mjs --text <pdf> [--pages 1-3]
 *
 * 依赖：core 只用 Node；page count / 文本抽取用系统的 pdfinfo / pdftotext（poppler），缺了自动降级。
 * 只读，不修改任何文件。退出码：0 = 正常，1 = 参数错误 / 目录为空 / 缺 pdftotext。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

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

const scanIdx = flagAt('scan');
if (scanIdx >= 0) {
  const next = args[scanIdx + 1];
  const dir = next && !next.startsWith('--') ? path.resolve(next) : path.resolve(process.cwd(), 'docs/datasheets');
  process.exit(scan(dir));
}
if (flagAt('text') >= 0) process.exit(text(opt('text')));

console.log('用法: node tools/lceda-datasheet.mjs --scan [目录]');
console.log('      node tools/lceda-datasheet.mjs --text <pdf> [--pages 1-3]');
process.exit(1);
