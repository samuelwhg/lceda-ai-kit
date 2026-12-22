# LCEDA Pro × AI 工程套件

> **一句话**：一份可以整目录拷到任意位置的「PCB 工程工作流套件」，用于 AI 协作 + 嘉立创EDA专业版（EasyEDA Pro `.eprj3`）。
> 只放**通用约束、流程与工具**，不含任何具体项目的网络表、位号、坐标、路径。

## 包含什么

| 文档 | 什么时候看 |
|---|---|
| [SETUP](SETUP.md) | **安装与初始化**：前置检查、验证、建工程、故障排查 |
| [00-需求澄清](00-需求澄清.md) | **开工第一步**：空白工程怎么问、已有工程怎么摸清、库存怎么核 |
| [01-工作流](01-工作流.md) | 铁律、数据模型、安全编辑顺序、CLI 优先清单 |
| [02-格式与陷阱](02-格式与陷阱.md) | 要写脚本改 `.epcb2`/`.esch2` 时：记录类型 + 解析陷阱 |
| [03-元件替换](03-元件替换.md) | 缺料/停产需要换型号或换封装时 |
| [04-下单前检查](04-下单前检查.md) | 每次导生产文件前后 |
| [05-布局布线](05-布局布线.md) | 画线前：线宽、直角、差分、回流过孔 |
| [06-器件资料](06-器件资料.md) | 手册从哪下、怎么命名存放、怎么解析 |
| [07-乐鑫MCP](07-乐鑫MCP.md) | 固件阶段：四个官方 MCP 的认证、过期重连、配置 |

| 工具 | 作用 |
|---|---|
| [tools/lceda-check.mjs](tools/lceda-check.mjs) | 工程自检（6 条命令，只读） |
| [tools/lceda-stock.mjs](tools/lceda-stock.mjs) | 立创库存/可贴片核对 |
| [tools/lceda-init.mjs](tools/lceda-init.mjs) | 在目标工程里生成 `AGENTS.md`（约束索引）+ 备份目录 |
| [tools/lceda-datasheet.mjs](tools/lceda-datasheet.mjs) | 数据手册清单（页数/重复）与正文抽取 |
| [tools/lceda-xlsx.mjs](tools/lceda-xlsx.mjs) | 上面几个脚本共用的 xlsx/zip 读取器（零依赖） |
| [templates/AGENTS.md](templates/AGENTS.md) | 工程级 `AGENTS.md` 模板，`lceda-init` 会填好路径 |

## 安装

没有 npm 依赖，不需要 `npm install`。

1. **拿到套件**，克隆到你想放的位置（下文统一叫 `<安装路径>`）：
   ```bash
   # 国内推荐（Gitee）
   git clone https://gitee.com/samuelhg/lceda-ai-kit.git "<安装路径>"
   # 上游（GitHub）
   git clone https://github.com/samuelwhg/lceda-ai-kit.git "<安装路径>"
   ```
   两个仓库内容相同（GitHub 为上游，Gitee 为镜像）。没有 git 就直接在仓库页下载 ZIP 解压。三种方式拿到的目录一样，都不用 `npm install`。
2. **Node.js ≥ 18**（脚本只用 `node:fs` / `node:path` / `node:zlib` / `fetch`）：
   ```bash
   node --version
   ```
3. **嘉立创EDA专业版客户端 ≥ V4.1.70**（可选但强烈推荐，内置 `lceda-pro` 命令行）：
   ```bash
   lceda-pro doctor
   ```
   `{"ok":true,...}` 即可用；`connected:false` 只表示编辑器没开。没装客户端时，本套件的文件解析工具仍可独立工作。
4. **验证安装**：`cd` 到你的目标工程根目录（里面有 `pcb/*.epcb2`），执行
   ```bash
   node "<安装路径>/tools/lceda-check.mjs" stats
   ```
   打印「放置器件 …」即正常；报 `未找到 pcb/*.epcb2` 说明当前目录不是工程根。

> `<安装路径>` 就是你克隆到的那个目录，文档里所有 `<安装路径>` 都指它。想升级：`git -C "<安装路径>" pull --ff-only`。

> 官方安装指引（VS Code / Git / Node ≥ 20.5.0）见 <https://prodocs.easyeda.com/cn/api/guide/how-to-start.html>；本套件自身只要 Node ≥ 18。要开发 `.eext` 扩展是另一条轨，7 步逐条写在 [SETUP §2.1](SETUP.md)。

### 交给 AI Agent 自动安装

把下面整段复制给 Agent，只需要改 `<工程根目录>`（你的工程在哪）；安装路径没指定就让 Agent 自己选并告诉你。它会装完并停在「等你确认需求」这一步：

```text
你负责安装并使用「LCEDA Pro × AI 工程套件」。
仓库：https://gitee.com/samuelhg/lceda-ai-kit.git（国内）或 https://github.com/samuelwhg/lceda-ai-kit.git

0. 先问我一句：套件装到哪个目录（默认建议 ~/lceda-ai-kit），记作 KIT；
   没装 git 就用 ZIP；装了 git 优先克隆 Gitee 地址，Gitee 不通再试 https://github.com/samuelwhg/lceda-ai-kit.git；
1. 完整读 $KIT/SETUP.md，按 §1~§3 检查环境并验证安装；
   如果我要的是开发 .eext 扩展（而不是用套件改板），按 SETUP.md §2.1 的官方 7 步另做，不要混进套件安装；
2. 用真实输出汇报四项：node 版本、lceda-pro doctor 的 ok/connected、stats 的器件/网络数、lceda-stock 查询 C25804 的库存；
   任何一项失败就按 SETUP.md §6 排查，不要跳过、不要假设成功；
3. 目标工程是：<工程根目录>（不存在就说明要新建空白工程，按 SETUP.md §4.1 建）；
   然后在该工程根目录执行 `node $KIT/tools/lceda-init.mjs`，生成 AGENTS.md 与备份目录，并把生成的 AGENTS.md 读完；
4. 再读 $KIT/00-需求澄清.md，按对应情况问我需求：
   - 每个问题都给出你推荐的选项和一句理由，让我一句话就能答；
   - 需要读文件才能判断的先读，读不出来的列成「待确认」，不要猜；
   - 选型后先跑 $KIT/tools/lceda-stock.mjs 核对库存，没确认的需求不许开工；
   - 顺便问我要不要建知识库（00 §6.1），要建就先装 project-kb 再建；
5. 我确认需求确认单之后，先按 00 §6.2 抓齐关键芯片的完整资料并入库，再按 $KIT/01-工作流.md 开始改文件。
```

> Agent 侧不需要额外依赖：套件零 npm 包，只需要 Node ≥ 18；装了嘉立创EDA专业版客户端才能用 DRC、导出、器件搜索等 CLI 能力。

## 怎么用

1. 本套件是独立目录，克隆到哪都行，**不要**复制进具体工程仓库（会分叉成两份）。
2. 在**目标工程根目录**调用（脚本按当前工作目录找 `pcb/*.epcb2`、`sch/**`、`production/`，无需配置）：
   ```bash
   node "<安装路径>/tools/lceda-check.mjs" <命令>
   ```
   也可以先 `cd <安装路径>`，把工程根当参数传进去（路径含空格要加引号）：
   ```bash
   node tools/lceda-check.mjs "<工程根>" <命令>
   ```
   工程根和套件是兄弟目录时，用相对路径更省事：
   ```bash
   node ../lceda-ai-kit/tools/lceda-check.mjs stats
   ```
3. 新工程按 [00 §6](00-需求澄清.md) 问一句「要不要建知识库」，推荐建：`project-kb` 技能，国内 <https://gitee.com/samuelhg/kb-skill>、镜像 <https://github.com/samuelwhg/kb-skill>。知识库只写**项目事实**（板框、层叠、网络、位号、芯片资料、决策）；流程一律引用本套件，不复制正文。
4. 顺序永远是：**`lceda-init` 生成 AGENTS.md → 00 澄清 → 01 编辑 → 02 格式 → 05 布线 → 04 下单**，中途换料走 03。

## 命令

`lceda-check.mjs`（在工程根目录执行）：

| 命令 | 查什么 | 可选项 |
|---|---|---|
| `stats` | 记录/器件/网络/走线统计，判断文件是否读对 | — |
| `nets` | 焊盘网络、NC、孤网、重复 `PAD_NET`、有网无铜 | — |
| `bom` | BOM/PnP 位号与 PCB 的差集 | `--bom <xlsx>` `--pnp <xlsx>` |
| `drill` | 板级孔与 Gerber 刀径对账、NPTH 文件是否存在 | `--zip <gerber.zip>` |
| `space` | 同层异网络间距（焊盘/走线/过孔两两） | `--min <mil>` 默认 5.98、`--top <n>` 默认 20 |
| `route` | 线宽下限、直角拐角、回流过孔 | `--sig-min` 默认 10、`--pwr-min` 默认 15、`--power <正则>`、`--return-via <mil>` |
| `fresh` | 生产文件是否晚于源文件（`pcb/`、`sch/`） | — |

`lceda-stock.mjs`（不需要工程，直接查）：

| 用法 | 说明 |
|---|---|
| `-- <C编号...> --qty N` | 按数量核对库存/贴片等级 |
| `--from-bom <BOM.xlsx> --boards N` | 按 BOM 全量核对，`--boards` 为计划片数 |
| `--ratio 1.1` `--delay 1000` | 库存余量系数、请求间隔（被限流时调大） |
| `--urls` | 只输出 `C编号 / 型号 / 厂商 / 商城链接`，用于抓数据手册（见 00 §6.2） |

- 不传 `--bom/--pnp/--zip` 时自动取 `production/` 下**最新**的同名文件。
- 退出码 `0` = 通过，`1` = 有失败项（脚本项必须全绿才算过）。
- 脚本只是**预筛**，规则判定以 `lceda-pro` 调 DRC 为准。

`lceda-init.mjs`（在工程根目录执行，写 `AGENTS.md` + 备份目录，不碰工程文件）：

| 用法 | 说明 |
|---|---|
| `-- <工程根>` | 指定工程；省略就用当前目录 |
| `--force` | 覆盖已存在且内容不同的 `AGENTS.md` |
| `--backup-dir <名字>` | 备份目录名，默认 `<工程名>_backup` |

`lceda-datasheet.mjs`（手册清单与正文抽取，见 [06](06-器件资料.md)）：

| 用法 | 说明 |
|---|---|
| `--fetch <厂商> <料号>` | 直接下载；仅 TI / ST / onsemi 有已验证模板，其它厂商提示用浏览器 |
| `--scan [目录]` | 列出 PDF 的型号/厂商/页数/sha256，标出重复；默认扫 `docs/datasheets` |
| `--text <pdf> [--pages 1-3]` | 用系统 `pdftotext` 抽正文（查引脚表、电气极限） |

> `pdfinfo` / `pdftotext` 是可选依赖（poppler-utils）；没装时 `--scan` 页数留空、`--text` 直接报错，不猜。

## 官方文档

- 扩展 API 开发指南：<https://prodocs.easyeda.com/cn/api/guide/>
- 如何开始（环境/SDK/构建）：<https://prodocs.easyeda.com/cn/api/guide/how-to-start.html>
- 命令行客户端 CLI：<https://prodocs.easyeda.com/cn/api/guide/cli.html>
- API 参考：<https://prodocs.easyeda.com/cn/api/reference/pro-api.html>

给 AI 用的精简版：<https://prodocs.lceda.cn/docs/cli-for-ai.md>、<https://prodocs.lceda.cn/docs/how-to-start-for-ai.md>。
查 API 别凭记忆，直接 `lceda-pro doc api --search <关键词>`（见 01 §4）。

## 首次使用要改的地方

- 每个工程跑一次 `node "<安装路径>/tools/lceda-init.mjs"`，它会生成 `AGENTS.md` 和备份目录；`AGENTS.md` 的「本工程事实」一栏由你或 Agent 填。
- [04-下单前检查](04-下单前检查.md) 里的 `<最小间距 mil>` 换成该工程 DRC 规则值（脚本默认 5.98 mil = 0.152 mm，即嘉立创常规工艺下限）。

## 维护约定

- 本套件只写**跨项目成立**的内容；某个项目的坑写进那个项目的知识库，再回填一条通用教训到这里（去敏）。
- 脚本与文档里不允许出现任何具体项目的路径、孔径、位号、坐标（早期版本硬编码过 2.2 mm 安装孔和套件绝对路径，均已改掉）。
- 新增文档必须在本页表格登记，否则视为孤儿页。
