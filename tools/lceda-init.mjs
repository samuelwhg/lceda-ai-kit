#!/usr/bin/env node
/**
 * lceda-init.mjs — 在目标工程里生成 AGENTS.md（约束索引）并建备份目录
 *
 * 用法（在工程根目录执行，或把工程根当参数传）：
 *   node <安装路径>/tools/lceda-init.mjs [工程根] [--force] [--backup-dir <名字>]
 *
 * 只写 AGENTS.md 与备份目录，不碰任何 .eprj3 文件。退出码：0 = 成功，1 = 拒绝执行。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const kit = path.resolve(here, '..');
const templatePath = path.join(here, '..', 'templates', 'AGENTS.md');

const args = process.argv.slice(2);
const force = args.includes('--force');
const valued = new Set(['--backup-dir']);
const opts = new Map();
const positional = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (valued.has(a)) { opts.set(a.slice(2), args[++i]); continue; }
  if (a.startsWith('--')) continue;
  positional.push(a);
}
const root = path.resolve(positional[0] || process.cwd());

const fwd = p => p.replace(/\\/g, '/');

function main() {
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    console.log('目录不存在:', root);
    return 1;
  }
  if (!fs.existsSync(templatePath)) {
    console.log('模板缺失:', templatePath, '（套件目录不完整，重新克隆）');
    return 1;
  }
  if (!fs.existsSync(path.join(root, 'pcb'))) {
    console.log(`⚠ ${root} 下没有 pcb/，不像是工程根；确认无误就加 --force 继续`);
    if (!force) return 1;
  }

  const project = path.basename(root);
  const body = fs.readFileSync(templatePath, 'utf8')
    .replace(/\{\{KIT\}\}/g, fwd(kit))
    .replace(/\{\{PROJECT\}\}/g, project)
    .replace(/\{\{DATE\}\}/g, new Date().toISOString().slice(0, 10));

  const target = path.join(root, 'AGENTS.md');
  const old = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null;
  let refused = false;
  if (old === body) {
    console.log('AGENTS.md 已是最新，未改动');
  } else if (old !== null && !force) {
    const diff = old.split('\n').length - body.split('\n').length;
    console.log(`⚠ ${path.relative(root, target)} 已存在且内容不同（行数差 ${diff}），未覆盖`);
    console.log('  要覆盖请加 --force，或先手工合并');
    refused = true;
  } else {
    fs.writeFileSync(target, body, 'utf8');
    console.log(`${old === null ? '已创建' : '已覆盖'} ${path.relative(root, target)}（KIT=${fwd(kit)}）`);
  }

  const backupDir = path.join(root, opts.get('backup-dir') || project + '_backup');
  if (fs.existsSync(backupDir)) console.log('备份目录已存在:', path.relative(root, backupDir));
  else { fs.mkdirSync(backupDir); console.log('已创建备份目录:', path.relative(root, backupDir)); }

  console.log('\n下一步：读 AGENTS.md，按 00-需求澄清.md 问需求；确认单齐了再动文件。');
  return refused ? 1 : 0;
}

process.exit(main());
