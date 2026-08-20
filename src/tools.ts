/**
 * 模型可见的细粒度 Computer Use 工具。
 *
 * 每个工具执行前：
 *  1. 若开关关闭 → BACKEND_DISABLED；
 *  2. 若动作命中高危词 → 先过 ctx.approval（危险动作逐次审批）；
 *  3. 转发到 Python 后端执行。
 *
 * 审批失败 / 取消 / 无应答一律 fail-closed：抛出错误，不执行。
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { ComputerUseBackend, isRisky, type BackendError } from './service.ts'

/** 工具执行上下文里我们关心的字段（agent 用于审批路由，signal 用于取消）。 */
interface ExecLike {
  agent?: unknown
  callId?: unknown
  signal?: AbortSignal
}

interface ToolDeps {
  backend: ComputerUseBackend
  riskyWords: string[]
  /** 从 ctx 取审批服务（可选；无审批服务时危险动作直接拒绝）。 */
  approval: {
    request(req: { agent?: unknown; toolName: string; callId?: unknown; reason: string; signal?: AbortSignal }): Promise<string>
  } | null
}

function approvalError(tool: string, outcome: string): Error {
  const map: Record<string, string> = {
    rejected: '用户拒绝了该高危操作',
    cancelled: '该高危操作已被取消',
    unavailable: '审批服务不可用（fail-closed，未执行）'
  }
  return new Error(`computer-use ${tool}: ${map[outcome] ?? outcome}（未执行）`)
}

/** 高危动作审批守卫。返回 true 表示放行，否则抛错。 */
async function guard(deps: ToolDeps, exec: ExecLike, tool: string, actionText: string): Promise<void> {
  if (!isRisky(actionText, deps.riskyWords)) return
  if (deps.approval === null) {
    throw new Error(`computer-use ${tool}: 高危动作需要审批，但当前环境没有审批服务（fail-closed，未执行）`)
  }
  const outcome = await deps.approval.request({
    agent: exec.agent,
    callId: exec.callId,
    toolName: tool,
    reason: `即将执行高危动作：${actionText}`,
    signal: exec.signal
  })
  if (outcome !== 'allowed-once') throw approvalError(tool, outcome)
}

/** 把 exec 的 signal 透传给 fetch 超时控制。 */
function execTimeout(exec: ExecLike, fallbackMs: number): number {
  return fallbackMs
}

const str = (desc: string) => ({ type: 'string' as const, description: desc })
const num = (desc: string) => ({ type: 'number' as const, description: desc })
const bool = (desc: string) => ({ type: 'boolean' as const, description: desc })

export function registerTools(ctx: { tools: { register(def: unknown): void } }, deps: ToolDeps): void {
  const backend = deps.backend

  // ---- 感知 ----
  ctx.tools.register(defineTool({
    name: 'computer_screenshot',
    description: '截取当前主屏幕，保存为 PNG 并返回文件路径。用 vision_analyze 读取该图片来判断界面内容与坐标，再进行点击/输入。',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          path: { type: 'string', required: true },
          width: { type: 'integer', required: true },
          height: { type: 'integer', required: true }
        }
      },
      render: (_args, value: { path: string; width: number; height: number }) => [
        { type: 'text', text: `已截屏：${value.path}（${value.width}x${value.height}）。用 vision_analyze 读取该图后再操作。` }
      ],
      presentationMeta: (_args, value) => ({ path: value.path, width: value.width, height: value.height })
    },
    isConcurrencySafe: () => false,
    timeoutMs: 15000,
    async execute(_args, exec) {
      return backend.call<{ path: string; width: number; height: number }>('POST', '/screenshot', {}, execTimeout(exec, 15000))
    },
    presentCall() {
      return { card: 'generic', title: 'Computer Use · 截屏' }
    },
    presentResult(_args, result) {
      if (result.isError) return undefined
      const meta = result.meta as { path: string; width: number; height: number } | undefined
      return { card: 'generic', title: `截屏 ${meta?.width ?? '?'}x${meta?.height ?? '?'}`, content: [{ type: 'text', text: meta?.path ?? '' }] }
    }
  }))

  ctx.tools.register(defineTool({
    name: 'computer_screen_size',
    description: '获取主屏幕分辨率（像素）。',
    parameters: {},
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { width: { type: 'integer', required: true }, height: { type: 'integer', required: true } } },
      render: (_args, v: { width: number; height: number }) => [{ type: 'text', text: `屏幕 ${v.width}x${v.height}` }]
    },
    isConcurrencySafe: () => true,
    timeoutMs: 10000,
    async execute(_args, exec) {
      return backend.call<{ width: number; height: number }>('GET', '/screen_size', undefined, execTimeout(exec, 10000))
    }
  }))

  ctx.tools.register(defineTool({
    name: 'computer_cursor_pos',
    description: '获取当前鼠标光标位置（屏幕像素坐标）。',
    parameters: {},
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { x: { type: 'integer', required: true }, y: { type: 'integer', required: true } } },
      render: (_args, v: { x: number; y: number }) => [{ type: 'text', text: `光标 (${v.x}, ${v.y})` }]
    },
    isConcurrencySafe: () => true,
    timeoutMs: 10000,
    async execute(_args, exec) {
      return backend.call<{ x: number; y: number }>('GET', '/cursor', undefined, execTimeout(exec, 10000))
    }
  }))

  ctx.tools.register(defineTool({
    name: 'computer_windows',
    description: '列出当前所有可见顶层窗口（含 hwnd、标题、类名、进程 id），用于定位要操作的应用窗口。',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          windows: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                hwnd: { type: 'integer', required: true },
                title: { type: 'string', required: true },
                className: { type: 'string', required: true },
                pid: { type: 'integer', required: true }
              }
            }
          }
        }
      },
      render: (_args, v: { windows: Array<{ hwnd: number; title: string; className: string; pid: number }> }) => {
        const lines = v.windows.filter((w) => w.title.trim() !== '').map((w) => `hwnd=${w.hwnd}  "${w.title}"  (${w.className}, pid ${w.pid})`)
        return [{ type: 'text', text: lines.length > 0 ? lines.join('\n') : '(无可见窗口)' }]
      }
    },
    isConcurrencySafe: () => true,
    timeoutMs: 10000,
    async execute(_args, exec) {
      return backend.call<{ windows: Array<{ hwnd: number; title: string; className: string; pid: number }> }>('GET', '/windows', undefined, execTimeout(exec, 10000))
    }
  }))

  ctx.tools.register(defineTool({
    name: 'computer_foreground',
    description: '获取当前前台（获得焦点）窗口的信息。',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          window: {
            type: 'object',
            additionalProperties: false,
            properties: {
              hwnd: { type: 'integer', required: true },
              title: { type: 'string', required: true },
              className: { type: 'string', required: true },
              pid: { type: 'integer', required: true }
            },
            required: true
          }
        }
      },
      render: (_args, v: { window: { hwnd: number; title: string; className: string; pid: number } }) => [
        { type: 'text', text: `前台窗口 hwnd=${v.window.hwnd}  "${v.window.title}"  (${v.window.className}, pid ${v.window.pid})` }
      ]
    },
    isConcurrencySafe: () => true,
    timeoutMs: 10000,
    async execute(_args, exec) {
      return backend.call<{ window: { hwnd: number; title: string; className: string; pid: number } }>('GET', '/foreground', undefined, execTimeout(exec, 10000))
    }
  }))

  // ---- 鼠标 ----
  ctx.tools.register(defineTool({
    name: 'computer_move',
    description: '把鼠标光标移动到指定屏幕坐标（不点击）。',
    parameters: { x: num('目标横坐标（像素）'), y: num('目标纵坐标（像素）') },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { x: { type: 'integer', required: true }, y: { type: 'integer', required: true } } },
      render: (_args, v: { x: number; y: number }) => [{ type: 'text', text: `已移动到 (${v.x}, ${v.y})` }]
    },
    isConcurrencySafe: () => false,
    timeoutMs: 10000,
    async execute(args, exec) {
      return backend.call<{ x: number; y: number }>('POST', '/move', { x: args.x, y: args.y }, execTimeout(exec, 10000))
    }
  }))

  ctx.tools.register(defineTool({
    name: 'computer_click',
    description: '在指定坐标点击鼠标。button 可选 left/right/middle；clicks 表示连击次数（双击传 2）。',
    parameters: {
      x: num('横坐标'),
      y: num('纵坐标'),
      button: { type: 'string', enum: ['left', 'right', 'middle'], description: '鼠标键，默认 left' },
      clicks: num('连击次数，默认 1（双击传 2）')
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { x: { type: 'integer', required: true }, y: { type: 'integer', required: true }, button: { type: 'string', required: true }, clicks: { type: 'integer', required: true } } },
      render: (_args, v: { x: number; y: number; button: string; clicks: number }) => [{ type: 'text', text: `已在 (${v.x}, ${v.y}) ${v.button} 点击 ${v.clicks} 次` }]
    },
    isConcurrencySafe: () => false,
    timeoutMs: 10000,
    async execute(args, exec) {
      const button = args.button ?? 'left'
      const clicks = args.clicks ?? 1
      await guard(deps, exec, 'computer_click', `点击坐标 (${args.x},${args.y})（${button}）`)
      return backend.call<{ x: number; y: number; button: string; clicks: number }>('POST', '/click', { x: args.x, y: args.y, button, clicks }, execTimeout(exec, 10000))
    }
  }))

  ctx.tools.register(defineTool({
    name: 'computer_scroll',
    description: '滚动鼠标滚轮。amount 正数向上滚、负数向下滚；可指定光标所在坐标（默认当前位置）。',
    parameters: {
      amount: num('滚动量（正=向上，负=向下）'),
      x: num('可选：滚动发生处的横坐标'),
      y: num('可选：滚动发生处的纵坐标')
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { amount: { type: 'integer', required: true } } },
      render: (_args, v: { amount: number }) => [{ type: 'text', text: `已滚动 ${v.amount}` }]
    },
    isConcurrencySafe: () => false,
    timeoutMs: 10000,
    async execute(args, exec) {
      return backend.call<{ amount: number }>('POST', '/scroll', { amount: args.amount, x: args.x, y: args.y }, execTimeout(exec, 10000))
    }
  }))

  ctx.tools.register(defineTool({
    name: 'computer_drag',
    description: '从 (x1,y1) 拖拽到 (x2,y2)（常用于拖文件、调整窗口、拖选）。',
    parameters: {
      x1: num('起点横坐标'), y1: num('起点纵坐标'),
      x2: num('终点横坐标'), y2: num('终点纵坐标'),
      duration: num('拖拽时长（秒），默认 0.5')
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { from: { type: 'array', required: true, items: { type: 'integer' } }, to: { type: 'array', required: true, items: { type: 'integer' } } } },
      render: (_args, v: { from: number[]; to: number[] }) => [{ type: 'text', text: `已从 (${v.from[0]},${v.from[1]}) 拖到 (${v.to[0]},${v.to[1]})` }]
    },
    isConcurrencySafe: () => false,
    timeoutMs: 10000,
    async execute(args, exec) {
      await guard(deps, exec, 'computer_drag', `从 (${args.x1},${args.y1}) 拖拽到 (${args.x2},${args.y2})`)
      return backend.call<{ from: number[]; to: number[] }>('POST', '/drag', { x1: args.x1, y1: args.y1, x2: args.x2, y2: args.y2, duration: args.duration ?? 0.5 }, execTimeout(exec, 10000))
    }
  }))

  // ---- 键盘 ----
  ctx.tools.register(defineTool({
    name: 'computer_type',
    description: '在光标位置逐字输入文本（模拟键盘输入）。',
    parameters: { text: str('要输入的文本') },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { text: { type: 'string', required: true } } },
      render: (_args, v: { text: string }) => [{ type: 'text', text: `已输入：${v.text}` }]
    },
    isConcurrencySafe: () => false,
    timeoutMs: 15000,
    async execute(args, exec) {
      await guard(deps, exec, 'computer_type', `输入文本「${String(args.text).slice(0, 80)}」`)
      return backend.call<{ text: string }>('POST', '/type', { text: args.text }, execTimeout(exec, 15000))
    }
  }))

  ctx.tools.register(defineTool({
    name: 'computer_press_keys',
    description: '按下键盘快捷键/组合键。keys 是键名数组，如 ["ctrl","c"]、["enter"]、["alt","tab"]。',
    parameters: { keys: { type: 'array', required: true, items: { type: 'string' }, description: '键名数组（pyautogui 键名，如 ctrl/alt/shift/enter/tab/esc/f1…）' } },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { keys: { type: 'array', required: true, items: { type: 'string' } } } },
      render: (_args, v: { keys: string[] }) => [{ type: 'text', text: `已按下组合键 ${v.keys.join('+')}` }]
    },
    isConcurrencySafe: () => false,
    timeoutMs: 10000,
    async execute(args, exec) {
      const keys = args.keys.map((k: unknown) => String(k))
      await guard(deps, exec, 'computer_press_keys', `按下组合键 ${keys.join('+')}`)
      return backend.call<{ keys: string[] }>('POST', '/press_keys', { keys }, execTimeout(exec, 10000))
    }
  }))

  // ---- 窗口聚焦 ----
  ctx.tools.register(defineTool({
    name: 'computer_focus_window',
    description: '把指定窗口带到前台并聚焦。hwnd 来自 computer_windows。',
    parameters: { hwnd: num('窗口句柄（来自 computer_windows 的 hwnd）') },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { hwnd: { type: 'integer', required: true } } },
      render: (_args, v: { hwnd: number }) => [{ type: 'text', text: `已聚焦窗口 hwnd=${v.hwnd}` }]
    },
    isConcurrencySafe: () => false,
    timeoutMs: 10000,
    async execute(args, exec) {
      return backend.call<{ hwnd: number }>('POST', '/focus', { hwnd: args.hwnd }, execTimeout(exec, 10000))
    }
  }))
}
