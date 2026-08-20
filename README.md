# dsh-computer-use

DeepSeek Harness 的 **Computer Use** 插件：让 AI 能截屏、移动鼠标、点击、输入，像人一样操作你电脑上的任意 GUI 应用。

- **总开关**：DSH 设置页里的开关 + **输入框快捷开关**（输入卡工具行、附件按钮旁），开启才启用控制功能；关闭 = 终止后台服务 + 隐藏工具（彻底断电）+ **自动清理运行期间产生的所有截图**。两处开关共用同一状态，实时同步。
- **高危审批**：删除/提交/购买/支付/发送/确认/改密码/卸载/系统设置等高危动作逐次弹窗审批，普通操作自主执行。
- **视觉闭环**：`computer_screenshot` 截屏 → `vision_analyze` 看图定坐标 → `computer_click` 等操作；任务完成后清理截图。

## 架构

```
DSH (TypeScript, 控制面)
  ├─ host 半边  src/*.ts          → 注册设置段 + 管理后端生命周期 + 注册工具 + 审批守卫
  ├─ web 半边   src/client/*.tsx  → 设置页开关 UI + 输入框快捷开关（走 ctx.settingsScope）
  │
  └─ Python 后端 python/server.py → 只执行原语（截屏/鼠标/键盘/窗口），不做危险判定
        监听 127.0.0.1 随机端口，要求 Bearer token
```

控制面与执行面分离：危险判定和审批完全在 DSH 侧（TypeScript），Python 后端是"哑"执行器，且只能从本机 loopback 访问。

## 工具清单（模型可见）

| 工具 | 作用 |
|---|---|
| `computer_screenshot` | 截屏存 PNG，返回路径 |
| `computer_screen_size` | 屏幕分辨率 |
| `computer_cursor_pos` | 光标位置 |
| `computer_windows` | 列出可见窗口（hwnd/标题/类名/pid） |
| `computer_foreground` | 前台窗口 |
| `computer_focus_window` | 聚焦某窗口 |
| `computer_move` | 移动鼠标 |
| `computer_click` | 点击（left/right/middle，可连击） |
| `computer_scroll` | 滚动 |
| `computer_drag` | 拖拽 |
| `computer_type` | 输入文本 |
| `computer_press_keys` | 按组合键/快捷键 |

## 环境要求

- Windows（后端用 pyautogui + mss + ctypes user32）
- Python 3.10+，且已安装依赖：
  ```powershell
  pip install -r python/requirements.txt
  ```
  （即 `pyautogui`、`mss`、`Pillow`）

## 安装

把本文件夹放入 DSH 的插件目录（例如 `profiles/web/vendor/dsh-computer-use`），然后在 profile 的 `package.json` 里加依赖与 bundle，或直接用插件管理器安装：

```sh
dsh plugin --profile web add dsh-computer-use
# 重启 dsh web
```

## 配置

安装后，DSH 设置页会出现 **Computer Use** 分区，含：

- `enabled`：总开关（默认关）
- `pythonPath`：Python 解释器（默认 `python`）
- `port`：保留端口（默认 `0` = 自动随机，实际端口从 state 文件读取）
- `shotDir`：截图输出目录（默认系统临时目录）
- `timeoutMs`：后端超时（默认 15000）
- `riskyWords`：追加高危词（与内置默认词合并）

对应 `settings.yaml` 的 `computer-use:` 段。

## 安全说明

1. **开关是总闸**：关闭即终止 Python 进程、工具调用立即失败，并自动清理运行期间产生的所有截图。
2. **高危动作逐次审批**：命中内置/追加高危词的点击、拖拽、输入、按键会先过 `ctx.approval`，拒绝/取消/审批不可用一律 fail-closed（不执行）。
3. **后端 loopback 隔离 + token**：只监听 127.0.0.1，每次启动换随机 Bearer token，本机其他进程无法误调。

## 开发

```sh
pnpm install
pnpm build        # tsc 编译 host + esbuild 打包 client bundle
```

MIT License.
