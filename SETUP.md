# SETUP 安装与初始化

> 这份文档同时给人和 AI Agent 用。人照 §1~§4 做一遍；Agent 从 §1 开始逐条执行并把结果汇报出来。
> 全部步骤只读或只创建目录，不改任何 `.eprj3` 工程文件。

## 1. 前置检查

| 项 | 要求 | 检查命令 | 不满足时 |
|---|---|---|---|
| Node.js | ≥ 18（用到了 `fetch`） | `node --version` | 装 LTS 版后重开终端 |
| 嘉立创EDA专业版客户端 | ≥ V4.1.70（要 CLI） | `lceda-pro doctor` | 装客户端；没装也能用文件解析工具，但做不了 DRC/导出 |
| 本套件位置 | 路径尽量无空格、无中文 | 看实际路径 | 有空格也能用，命令里必须加引号 |

`lceda-pro doctor` 返回 `{"ok":true,...}` 即可用：

- `connected:false` 只表示编辑器窗口没开，不是错误。
- 命令不存在 → 客户端安装目录没进 PATH，用完整路径或重新安装。

> PowerShell 抓不到 `lceda-pro` 的标准输出（`$x = & lceda-pro --help` 是空的）。在 PowerShell 里统一写成 `(& lceda-pro ... | Out-String)`，或用 Git Bash。

## 2. 获取与放置

唯一来源是这个项目的仓库（GitHub 为上游，Gitee 为国内镜像，内容相同），克隆到你选定的目录，下文统一叫 `<安装路径>`：

```bash
git clone https://gitee.com/samuelhg/lceda-ai-kit.git "<安装路径>"       # 国内推荐
git clone https://github.com/samuelwhg/lceda-ai-kit.git "<安装路径>"    # 上游
```

- 没有 git：在仓库页下载 ZIP 解压，内容与克隆一致。
- 装完的目录结构：

```
<安装路径>/
├── 00-需求澄清.md  01-工作流.md  02-格式与陷阱.md  03-元件替换.md  04-下单前检查.md
├── README.md  SETUP.md
└── tools/lceda-check.mjs  lceda-stock.mjs  lceda-xlsx.mjs
```

- **不要**复制进具体工程仓库（会变成两份会分叉的文档）。
- 没有 `package.json`，**不需要** `npm install`。
- 升级 = `git -C "<安装路径>" pull --ff-only`，然后重跑 §3。
- `<安装路径>` 在文档里是占位符，执行时替换成真实路径（含空格要加引号）。

## 3. 验证安装（三条，缺一不可）

```bash
node --version                                              # 期望 v18 或更高
lceda-pro doctor                                            # 期望 {"ok":true,...}
node <安装路径>/tools/lceda-check.mjs stats                  # 在任一已有工程根目录执行
```

第三条打印出「文件 … 行数 … 放置器件 …」= 装好了。

| 输出 | 含义 | 处理 |
|---|---|---|
| `未找到 pcb/*.epcb2，请在工程根目录执行` | 当前目录不是工程根 | `cd` 到含 `pcb/` 的目录，或把工程根当第一个参数传进去 |
| `Cannot find module ...lceda-xlsx.mjs` | 目录拷漏了 | 三个 `.mjs` 必须放在同一层 `tools/` |
| 中文乱码 | 终端编码不是 UTF-8 | `chcp 65001`，或改用 Windows Terminal |

库存工具需要网络，单独验证一次：

```bash
node <安装路径>/tools/lceda-stock.mjs C25804 --qty 10
```

期望输出 `ok` 与库存/价格。报「限流/非 JSON」就等 1 分钟或加 `--delay 2000`。

## 4. 初始化一个工程

两种情况的最后一步都是 §4.3：在工程根生成 `AGENTS.md`。**没生成就不算初始化完**。

### 4.1 空白工程（从零）

1. 建工程：CLI `lceda-pro open` 起一个空编辑器，用 `eda.dmt_Project.createProject()` 建 `.eprj3` 文件夹工程（参数见官方 `how-to-start`），或直接在 GUI 新建。
2. 确认磁盘结构：`<工程>/pcb/*.epcb2`、`<工程>/sch/Schematic1/*.esch2`。
3. 跑 §3 的 `stats` 确认能读到。
4. 跑 §4.3 生成 `AGENTS.md` + 备份目录。
5. 进 [00-需求澄清](00-需求澄清.md) §3 问需求。

### 4.2 已有工程（增改）

1. `stats` / `nets` / `fresh` / `space --min <规则值>` 四个命令跑一遍，整理成「现状快照」（00 §4.1 给了模板）。
2. `lceda-pro session list` 确认编辑器里没开着同一工程；开着就先关，或在 CLI 会话里用 API 改。
3. 跑 §4.3 生成 `AGENTS.md` + 备份目录，改动前再做一份 `<文件>.<日期>.bak`。
4. 进 [00-需求澄清](00-需求澄清.md) §4.2 问差异问题。

### 4.3 生成 AGENTS.md（两种都要）

```bash
cd "<工程根>"
node "<安装路径>/tools/lceda-init.mjs"
```

它只做两件事，不碰任何 `.eprj3` 文件：

1. 按 [templates/AGENTS.md](templates/AGENTS.md) 生成 `<工程根>/AGENTS.md`，自动填好 `<安装路径>` 与工程名。这是给 Agent 的**约束索引**：七条硬约束 + 命令 + 本工程事实栏，正文全部指回套件。
2. 建备份目录 `<工程名>_backup/`（可用 `--backup-dir` 改名）。

| 情况 | 行为 |
|---|---|
| 已存在且内容相同 | 报「已是最新」，退出码 0 |
| 已存在但内容不同 | 不覆盖，退出码 1；确认要覆盖加 `--force` |
| 目录下没有 `pcb/` | 提示不像是工程根，退出码 1；确认无误加 `--force` |

生成后把 `AGENTS.md` §4「本工程事实」补上（板框、层叠、网络约定、位号、订单、待确认）。流程正文一律引用套件，不要复制进来。

### 4.4 知识库（可选，推荐）

`AGENTS.md` 只放索引，项目事实建议单独建库。建库前先问用户（话术见 [00 §6.1](00-需求澄清.md)），要建就用 `project-kb` 技能装一次、在工程根说「创建知识库」：

- 国内 <https://gitee.com/samuelhg/kb-skill>，镜像 <https://github.com/samuelwhg/kb-skill>
- 装库不等于建库；建库只补缺失文件，不覆盖已有内容
- 建完把 `AGENTS.md` §4 的「知识库」一行改成 `docs/`，需求确认单和芯片资料都入库（[00 §6.2](00-需求澄清.md)）

## 5. Agent 自检清单

Agent 完成安装后，用实际输出回答这五条，缺一条就是没装好：

1. `<安装路径>` 的实际绝对路径，以及 `git -C "<安装路径>" log --oneline -1` 的版本行（ZIP 安装就说明来源日期）。
2. `node --version` 的实际版本号。
3. `lceda-pro doctor` 的 `ok` 与 `connected` 值。
4. `stats` 打印的器件数/网络数（或「目标目录还不是工程根」并说明如何定位）。
5. `lceda-stock.mjs C25804 --qty 10` 是否返回库存数值。
6. 目标工程里 `AGENTS.md` 与 `<工程名>_backup/` 是否已生成（`lceda-init.mjs` 第二次运行应报「已是最新」）。

## 6. 故障排查

| 现象 | 原因 | 处理 |
|---|---|---|
| `git clone` HTTPS 报 `Connection was reset` | 网络对 GitHub 不通 | 换 Gitee 地址 `https://gitee.com/samuelhg/lceda-ai-kit.git`，或下载 ZIP |
| `lceda-pro` 不是命令 | 安装目录未进 PATH | 用完整路径；或把 `<安装目录>` 加进 PATH |
| PowerShell 里 `lceda-pro` 无输出 | 该程序不走 PowerShell 管道 | `(& lceda-pro ... | Out-String)`，或换 Git Bash |
| `npm` 报「禁止运行脚本」 | PowerShell 执行策略 | 管理员执行 `Set-ExecutionPolicy RemoteSigned` |
| 库存接口 403 返回 HTML | 请求过密被限流 | 等 1 分钟，调大 `--delay` |
| `space` 报一堆违例但 GUI DRC 通过 | 脚本只算铜皮对象，不含铺铜/板框/丝印 | 以 `eda.pcb_Drc.check` 为准，见 04 §1 |
| 改完的文件几分钟后被还原 | 编辑器整文件回写 | 直接改盘前先关 EDA，或改走 `lceda-pro invoke`（01 R2） |
