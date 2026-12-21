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

| 工具 | 作用 |
|---|---|
| [tools/lceda-check.mjs](tools/lceda-check.mjs) | 工程自检（6 条命令，只读） |
| [tools/lceda-stock.mjs](tools/lceda-stock.mjs) | 立创库存/可贴片核对 |
| [tools/lceda-xlsx.mjs](tools/lceda-xlsx.mjs) | 上面两个脚本共用的 xlsx/zip 读取器（零依赖） |

## 安装

没有 npm 依赖，不需要 `npm install`。

1. **Node.js ≥ 18**（脚本只用 `node:fs` / `node:path` / `node:zlib` / `fetch`）：
   ```bash
   node --version
   ```
2. **嘉立创EDA专业版客户端 ≥ V4.1.70**（可选但强烈推荐，内置 `lceda-pro` 命令行）：
   ```bash
   lceda-pro doctor
   ```
   `{"ok":true,...}` 即可用；`connected:false` 只表示编辑器没开。没装客户端时，本套件的文件解析工具仍可独立工作。
3. 验证安装：在**任意已有工程根目录**执行
   ```bash
   node <kit路径>/tools/lceda-check.mjs stats
   ```
   打印「放置器件 …」即正常；报 `未找到 pcb/*.epcb2` 说明当前目录不是工程根。

> `<kit路径>` 指本目录所在位置。套件不写死安装路径，文档里一律用这个占位符。

### 交给 AI Agent 自动安装

把下面整段复制给 Agent，先把两处占位符 `<kit路径>`、`<工程根目录>` 换成真实路径。它会自己装完并停在「等你确认需求」这一步：

```text
你负责初始化并使用「LCEDA Pro × AI 工程套件」。
套件目录：<kit路径>

1. 先完整读 <kit路径>/SETUP.md，按 §1~§3 检查环境并验证安装；
2. 用真实输出汇报四项：node 版本、lceda-pro doctor 的 ok/connected、stats 的器件/网络数、lceda-stock 查询 C25804 的库存；
   任何一项失败就按 SETUP.md §6 排查，不要跳过、不要假设成功；
3. 目标工程是：<工程根目录>（不存在就说明要新建空白工程，按 SETUP.md §4.1 建）；
4. 然后读 <kit路径>/00-需求澄清.md，按对应情况问我需求：
   - 每个问题都给出你推荐的选项和一句理由，让我一句话就能答；
   - 需要读文件才能判断的先读，读不出来的列成「待确认」，不要猜；
   - 选型后先跑 lceda-stock 核对库存，没确认的需求不许开工；
5. 我确认需求确认单之后，才按 01-工作流.md 开始改文件。
```

> Agent 侧不需要额外依赖：套件零 npm 包，只需要 Node ≥ 18；装了嘉立创EDA专业版客户端才能用 DRC、导出、器件搜索等 CLI 能力。

## 怎么用

1. 本套件是独立目录，放哪都行，不进具体工程仓库。
2. 在**目标工程根目录**调用（脚本按当前工作目录找 `pcb/*.epcb2`、`sch/**`、`production/`，无需配置）：
   ```bash
   node <kit路径>/tools/lceda-check.mjs <命令>
   ```
   也可以传工程根（路径含空格要加引号）：
   ```bash
   node tools/lceda-check.mjs "<工程根>" <命令>
   ```
3. 新工程建自己的知识库，只写**项目事实**（板框、层叠、网络、位号、决策）；流程一律引用本套件，不复制正文。
4. 顺序永远是：**00 澄清 → 01 编辑 → 02 格式 → 04 下单**，中途换料走 03。

## 命令

`lceda-check.mjs`（在工程根目录执行）：

| 命令 | 查什么 | 可选项 |
|---|---|---|
| `stats` | 记录/器件/网络/走线统计，判断文件是否读对 | — |
| `nets` | 焊盘网络、NC、孤网、重复 `PAD_NET`、有网无铜 | — |
| `bom` | BOM/PnP 位号与 PCB 的差集 | `--bom <xlsx>` `--pnp <xlsx>` |
| `drill` | 板级孔与 Gerber 刀径对账、NPTH 文件是否存在 | `--zip <gerber.zip>` |
| `space` | 同层异网络间距（焊盘/走线/过孔两两） | `--min <mil>` 默认 5.98、`--top <n>` 默认 20 |
| `fresh` | 生产文件是否晚于源文件（`pcb/`、`sch/`） | — |

`lceda-stock.mjs`（不需要工程，直接查）：

| 用法 | 说明 |
|---|---|
| `-- <C编号...> --qty N` | 按数量核对库存/贴片等级 |
| `--from-bom <BOM.xlsx> --boards N` | 按 BOM 全量核对，`--boards` 为计划片数 |
| `--ratio 1.1` `--delay 1000` | 库存余量系数、请求间隔（被限流时调大） |

- 不传 `--bom/--pnp/--zip` 时自动取 `production/` 下**最新**的同名文件。
- 退出码 `0` = 通过，`1` = 有失败项（脚本项必须全绿才算过）。
- 脚本只是**预筛**，规则判定以 `lceda-pro` 调 DRC 为准。

## 官方文档

- 扩展 API 开发指南：<https://prodocs.easyeda.com/cn/api/guide/>
- 如何开始（环境/SDK/构建）：<https://prodocs.easyeda.com/cn/api/guide/how-to-start.html>
- 命令行客户端 CLI：<https://prodocs.easyeda.com/cn/api/guide/cli.html>
- API 参考：<https://prodocs.easyeda.com/cn/api/reference/pro-api.html>

给 AI 用的精简版：<https://prodocs.lceda.cn/docs/cli-for-ai.md>、<https://prodocs.lceda.cn/docs/how-to-start-for-ai.md>。
查 API 别凭记忆，直接 `lceda-pro doc api --search <关键词>`（见 01 §4）。

## 首次使用要改的地方

- 建 `<备份目录>`（默认 `<工程名>_backup/`），第一次改动前先备份。
- [04-下单前检查](04-下单前检查.md) 里的 `<最小间距 mil>` 换成该工程 DRC 规则值（脚本默认 5.98 mil = 0.152 mm，即嘉立创常规工艺下限）。

## 维护约定

- 本套件只写**跨项目成立**的内容；某个项目的坑写进那个项目的知识库，再回填一条通用教训到这里（去敏）。
- 脚本与文档里不允许出现任何具体项目的路径、孔径、位号、坐标（早期版本硬编码过 2.2 mm 安装孔和套件绝对路径，均已改掉）。
- 新增文档必须在本页表格登记，否则视为孤儿页。
