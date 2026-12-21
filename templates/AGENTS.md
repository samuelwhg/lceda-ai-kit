# AGENTS

> 本文件由 `lceda-init.mjs` 生成（工程 `{{PROJECT}}`，{{DATE}}）。
> **只做索引，不复制正文**：约束改了先改套件，再重跑生成命令。

## 0. 套件位置

```
KIT = {{KIT}}
```

升级：`git -C "{{KIT}}" pull --ff-only`，然后重跑 `node "{{KIT}}/tools/lceda-init.mjs" --force`。

## 1. 顺序（不许跳）

`00 澄清需求` → `01 编辑` → `02 格式（只在写脚本改文件时）` → `03 换料` → `04 下单`

## 2. 七条硬约束

| # | 约束 | 正文 |
|---|---|---|
| 1 | **没有需求确认单不动文件**；确认单与关键器件资料齐全才开工 | `{{KIT}}/00-需求澄清.md` §8 |
| 2 | 每问都给推荐选项；读不出来的写「待确认」，**不许假设** | `00` §1、§B3 |
| 3 | 选型后**必须核库存**（在售 + SMT + 库存 ≥ 需求×1.1） | `00` §5 |
| 4 | 直接改盘前**先关 EDA**；要开着改就走 `lceda-pro invoke` | `01-工作流.md` R2 |
| 5 | 改前备份，改完用**同一套脚本复核** | `01` R3、R6 |
| 6 | **不臆造**封装/器件/UUID；引脚以 PCB 实际网络为准 | `01` R5、R7 |
| 7 | 线宽信号 ≥10mil、电源 ≥15mil，不直角，差分并走，4 层板加回流过孔 | `05-布局布线.md` |

其余：`01` 的 R1/R4 与三条红线、`02` 的 9 条解析陷阱、`04` 的脚本门禁，都要遵守。

## 3. 常用命令

```bash
node "{{KIT}}/tools/lceda-check.mjs" stats      # 工程概况（在工程根目录执行）
node "{{KIT}}/tools/lceda-check.mjs" nets       # 焊盘网络/孤网/有网无铜
node "{{KIT}}/tools/lceda-check.mjs" fresh      # 生产文件是否落后于源文件
node "{{KIT}}/tools/lceda-check.mjs" route      # 线宽/直角/回流过孔（05）
node "{{KIT}}/tools/lceda-stock.mjs" C25804 --qty 10
lceda-pro doctor                                # CLI 状态
lceda-pro doc api --search <关键词>              # 查 API，别凭记忆
```

## 4. 本工程事实（人工填，别猜）

- 知识库：`docs/`（已建）或本文件（未建）——
- 板框 / 层叠 / 工艺：
- 网络与命名约定：
- 位号分配与已锁定件：
- 已下单记录（日期/板厂/数量）：
- 待确认：

## 5. 固件阶段（板子打样后）

触发：用户说要写固件 / 调通，或板子已在打样。**做板阶段不要配。**

四个乐鑫官方 MCP，认证与过期重连见 `{{KIT}}/07-乐鑫MCP.md`：

| name | 认证 |
|---|---|
| `espressif-components` | 免认证 |
| `espressif-docs` | OAuth（`mcp-remote` 桥，token 在 `~/.mcp-auth/mcp-remote-v1/`） |
| `espressif-engineering` | OAuth（同上，与 docs 独立授权） |
| `ESP-RainMaker-MCP` | 先 `uv run esp-rainmaker-cli login`，再挂本地 server.py |

- 401 / 工具列表为空 → 按 07 §3 处理，别带着半通的 MCP 干活。
- 改客户端配置并触发浏览器授权属于**改环境**，先问用户。

## 6. 维护

- 本文件只索引，正文一律在套件里；本文件与套件冲突时以套件为准。
- 重新生成：`node "{{KIT}}/tools/lceda-init.mjs" --force`
