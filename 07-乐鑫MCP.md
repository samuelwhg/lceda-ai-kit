# 07 乐鑫 MCP（固件阶段）

> 定位：**PCB 打样回来、开始写固件**时才用。做板阶段（00~06）不需要装，装了也用不上。
> 四个 server 里只有一个免认证，其余三个都要走认证；本页把认证与过期重连写全，Agent 照着配即可。

## 1. 四个 server

| name | 传输 | 端点 / 命令 | 认证 | 什么时候用 |
|---|---|---|---|---|
| `espressif-components` | streamable-http | `https://components.espressif.com/mcp` | **免认证** | 找组件、示例工程、参考实现 |
| `espressif-docs` | stdio（`mcp-remote` 桥） | `https://mcp.espressif.com/docs` | **OAuth** | 查芯片/模组手册、ESP-IDF 与 API 文档 |
| `espressif-engineering` | stdio（`mcp-remote` 桥） | `https://ts-mcp.espressif.com/mcp` | **OAuth** | 编译/连接/排查类问答，依赖 docs 的资料 |
| `ESP-RainMaker-MCP` | stdio（本地 Python，`uv`） | `<clone>/esp-rainmaker-mcp/server.py` | **CLI 登录**（浏览器） | RainMaker 云、设备配网与远程控制 |

- 三个 HTTP 端点实测在线（裸 GET 返回 `405`，需 POST JSON-RPC，属正常）。
- docs + engineering 一起开效果最好：排错时要两边对照。
- RainMaker 与板子设计无关（云侧设备管理）；只做本地方案可以不装。

## 2. 认证

### 2.1 components：什么都不用做

免认证，直接配 URL 即可。

### 2.2 docs / engineering：OAuth，用 mcp-remote 桥

客户端不支持 OAuth 时才需要桥；桥自己管 token 刷新。

```bash
npm i -g mcp-remote          # 实测 npm 上最新 0.19.0
```

首次真正调用工具时会**自动拉起浏览器**让你登录乐鑫账号；登录一次后 token 落在：

```
~/.mcp-auth/mcp-remote-v1/
```

- Windows 下就是 `C:\Users\<你>\.mcp-auth\mcp-remote-v1\`。
- 不需要 VPN / 代理，三个端点都是公网直连。
- 授权页面卡住或超时：重跑一次，或先手工 `npx -y mcp-remote https://mcp.espressif.com/docs` 让它在终端里走完流程。

### 2.3 RainMaker：先命令行登录，再挂 MCP

```bash
git clone https://github.com/espressif/esp-rainmaker-mcp
cd esp-rainmaker-mcp
uv sync                                  # 需要 uv（Astral 的 Python 包管理器）
uv run esp-rainmaker-cli login           # 浏览器登录，凭据落在本机
```

- **不支持在 MCP 里直接填账号密码**（官方 README 明确说明），必须先走 CLI 登录。
- 登录状态可以用它的 `check_login_status()` 工具自查，未登录时它会返回 `login_instructions()`。

## 3. 过期与重连

| 症状 | 原因 | 处理 |
|---|---|---|
| 工具列表能出，调用时报 401 / unauthorized | OAuth access token 过期，refresh 失败 | 等桥自动刷新；不行就删 `~/.mcp-auth/mcp-remote-v1/` 里的缓存，再调一次工具重新授权 |
| 调用直接报连接错误、工具列表空 | 桥进程没起来（node 路径错、`mcp-remote` 没装） | 检查配置里的 `command`，用 `npx -y mcp-remote <url>` 这种不依赖绝对路径的写法 |
| RainMaker 工具报未登录 | `esp-rainmaker-cli` 的登录失效 | 重新 `uv run esp-rainmaker-cli login`，再新开会话 |
| 改了配置但行为没变 | 客户端只在启动时读配置 | **新开一个会话**再试 |
| 只有 docs 能用、engineering 不通 | 两个 OAuth 会话独立 | 分别授权一次，别只授权 docs |

判断顺序：先看工具是否挂上（列表里有没有 `mcp__<name>__*`）→ 再看调用是否 401 → 最后才怀疑账号权限。

## 4. 配置

### 4.1 可移植写法（推荐，不依赖绝对路径）

```json
{
  "mcpServers": {
    "espressif-docs": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://mcp.espressif.com/docs"]
    },
    "espressif-engineering": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://ts-mcp.espressif.com/mcp"]
    },
    "espressif-components": {
      "type": "http",
      "url": "https://components.espressif.com/mcp"
    }
  }
}
```

Windows 上 `npx` 可能要从 `npx.cmd` 起：报错就把 `command` 换成 `npx.cmd`，或填全局安装后的 `...\node_modules\mcp-remote\dist\proxy.js` 绝对路径。

### 4.2 需要 RainMaker 时追加

```json
{
  "mcpServers": {
    "ESP-RainMaker-MCP": {
      "command": "uv",
      "args": ["run", "--with", "esp-rainmaker-cli", "--with", "mcp[cli]",
               "mcp", "run", "<clone绝对路径>/esp-rainmaker-mcp/server.py"]
    }
  }
}
```

`<clone绝对路径>` 必须写真实路径，不能是 `~` 或相对路径。

## 5. 配完怎么验证

1. 新开会话，确认工具列表里出现 `mcp__espressif-docs__*` 等前缀（RainMaker 是 `mcp__ESP-RainMaker-MCP__*`）。
2. 各调一个只读工具：docs 搜一个芯片手册名、components 搜一个组件、RainMaker 跑 `check_login_status()`。
3. 全部返回正常再开始写固件；有一个 401 就按 §3 处理，别带着半通的 MCP 干活。

## 6. 什么时候让 Agent 配

- 板子已在打样或已回来，**用户明确说要写固件/调通** → 按本页配置。
- 还在做板（00~06 阶段）→ 不配，避免无关的授权打断流程。
- 只做硬件、不做软件 → 不配 RainMaker。

配置动作会写入用户机器的客户端配置文件并触发浏览器授权，属于**改环境**：先问一句再动。
