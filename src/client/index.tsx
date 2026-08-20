/**
 * dsh-computer-use client face：设置页里的一个独立 section。
 *
 * 提供：
 *  - 总开关（enabled）——开启才启动后端、开放 computer_* 工具；关闭彻底断电；
 *  - 显示当前状态（后端是否在跑）。
 *
 * 读写走 ctx.settingsScope.bind（Host settings 文档的浏览器镜像），
 * 与 host 半边的 installSettingsSection 共用同一个 `computer-use` 命名空间。
 */
import { useSyncExternalStore, useState } from 'react'
import type { SettingsScope } from '@deepseek-ai/dsh-client-runtime/client'

interface ConfigValue {
  enabled: boolean
  pythonPath: string
  port: number
  shotDir: string
  timeoutMs: number
  riskyWords: string[]
}

const NS = 'computer-use'

function injectCss(): void {
  if (typeof document === 'undefined') return
  const tag = 'dsh-computer-use/style.css'
  if (document.querySelector(`style[data-plugin-css=${JSON.stringify(tag)}]`) !== null) return
  const style = document.createElement('style')
  style.dataset.plugin = NS
  style.dataset.pluginCss = tag
  style.textContent = `
.dcu-wrap{display:flex;flex-direction:column;gap:16px;font-size:13px}
.dcu-title{font-size:16px;font-weight:600;margin:0}
.dcu-desc{color:var(--dsw-alias-label-tertiary,inherit);margin:0;font-size:12.5px}
.dcu-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border:1px solid var(--dsw-alias-border-l2-darkmode-thin,rgba(127,127,127,.22));border-radius:10px;background:var(--dsw-alias-surface-2,rgba(127,127,127,.06))}
.dcu-row .lbl{font-weight:600}
.dcu-row .sub{font-size:11.5px;color:var(--dsw-alias-label-tertiary,inherit)}
.dcu-switch{position:relative;width:44px;height:24px;flex:none;cursor:pointer}
.dcu-switch input{opacity:0;width:0;height:0}
.dcu-slider{position:absolute;inset:0;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.28));border-radius:999px;transition:.18s}
.dcu-slider:before{content:'';position:absolute;width:18px;height:18px;left:3px;top:3px;background:#fff;border-radius:50%;transition:.18s}
.dcu-switch input:checked+.dcu-slider{background:var(--dsw-alias-interactive-bg-primary,#2f81f7)}
.dcu-switch input:checked+.dcu-slider:before{transform:translateX(20px)}
.dcu-badge{display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600}
.dcu-badge.on{background:rgba(63,185,80,.18);color:#3fb950}
.dcu-badge.off{background:rgba(127,127,127,.18);color:var(--dsw-alias-label-tertiary,inherit)}
.dcu-list{display:flex;flex-wrap:wrap;gap:8px;margin:0;padding:0;list-style:none}
.dcu-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 6px 4px 10px;border-radius:999px;background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));font-size:12px}
.dcu-chip button{border:none;background:transparent;cursor:pointer;color:var(--dsw-alias-label-secondary,inherit);font-size:14px;line-height:1;padding:2px 4px;border-radius:4px}
.dcu-chip button:hover{background:var(--dsw-alias-interactive-bg-hover-danger,rgba(216,97,97,.2));color:#d86161}
.dcu-add{display:flex;gap:8px;margin-top:8px}
.dcu-add input{flex:1;background:var(--dsw-specific-input-major,transparent);border:1px solid var(--dsw-alias-border-l2-darkmode-thin,rgba(127,127,127,.22));border-radius:8px;padding:6px 10px;color:var(--dsw-alias-label-primary,inherit);font-size:12.5px}
.dcu-add button{border:none;border-radius:8px;padding:6px 12px;background:var(--dsw-alias-interactive-bg-primary,#2f81f7);color:#fff;cursor:pointer;font-size:12.5px}
.dcu-add button:disabled{opacity:.5;cursor:default}
.dcu-hint{color:var(--dsw-alias-label-tertiary,inherit);font-size:11.5px;margin:4px 0 0}
.dcu-section-title{font-size:13px;font-weight:600;margin:0 0 4px}
/* 输入框工具行开关（conversation.input.left，附件按钮旁） */
.dcu-toggle-btn{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:none;border-radius:8px;background:transparent;cursor:pointer;color:var(--dsw-alias-label-tertiary,inherit);transition:color .15s,background .15s}
.dcu-toggle-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14))}
.dcu-toggle-btn.on{color:#3fb950}
.dcu-toggle-btn.on:hover{background:rgba(63,185,80,.15)}
.dcu-toggle-btn:disabled{opacity:.5;cursor:default}
.dcu-toggle-btn svg{width:15px;height:15px;display:block}
`
  document.head.appendChild(style)
}

interface SectionFace {
  scope: SettingsScope<ConfigValue>
}

export function apply(ctx: {
  slots: {
    inject(name: string, fn: () => unknown): void
    register(spec: Record<string, unknown>, component: unknown): unknown
  }
  settingsScope: {
    bind<T>(spec: { namespace: string }): SettingsScope<T>
  }
}): void {
  injectCss()
  const scope = ctx.settingsScope.bind<ConfigValue>({ namespace: NS })
  ctx.slots.inject('settings.section', () =>
    ctx.slots.register(
      {
        name: 'settings.section',
        id: NS,
        order: 200,
        label: () => 'Computer Use',
        inject: () => ({ scope })
      },
      ComputerUseSection
    )
  )
  // 输入框工具行（附件按钮旁）的快捷开关：点击 = 获得电脑操作权限，再点 = 立即失去权限。
  // 与设置页开关共用同一个 enabled 状态（同一命名空间），双入口实时同步。
  ctx.slots.inject('conversation.input.left', () =>
    ctx.slots.register(
      {
        name: 'conversation.input.left',
        id: `${NS}-toggle`,
        order: 110,
        label: () => 'Computer Use',
        inject: () => ({ scope })
      },
      ComposerToggle
    )
  )
}

/**
 * 输入框内（conversation.input.left，附件按钮旁）的 Computer Use 快捷开关。
 * 开启：enabled=true → host 启动 Python 后端、开放 computer_* 工具；
 * 关闭：enabled=false → host 终止后端、工具调用立即失败（失去电脑操作权限）。
 */
function ComposerToggle(props: { scope: SettingsScope<ConfigValue> }): JSX.Element {
  const scope = props.scope
  const snapshot = useSyncExternalStore(
    (cb) => scope.subscribe(cb),
    () => scope.getSnapshot()
  )
  const [busy, setBusy] = useState(false)

  const value = snapshot.value
  const enabled = snapshot.status === 'ready' && value?.enabled === true
  const writable = snapshot.writable

  const toggle = async () => {
    if (!writable || busy) return
    setBusy(true)
    try {
      await scope.set('enabled', !enabled)
    } catch (err) {
      console.error('[dsh-computer-use] 输入框开关切换失败:', err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <button
      type="button"
      className={`dcu-toggle-btn${enabled ? ' on' : ''}`}
      title={enabled ? 'Computer Use 已开启（可操作电脑）：点击关闭，失去权限' : 'Computer Use 已关闭：点击开启，获得操作电脑的权限'}
      aria-label="Computer Use 开关"
      aria-pressed={enabled}
      disabled={!writable || busy}
      onClick={() => void toggle()}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
        <line x1="12" y1="2" x2="12" y2="12" />
      </svg>
    </button>
  )
}

function ComputerUseSection(props: SectionFace & { close?: () => void }): JSX.Element {
  const scope = props.scope
  const snapshot = useSyncExternalStore(
    (cb) => scope.subscribe(cb),
    () => scope.getSnapshot()
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const value = snapshot.value
  if (snapshot.status === 'loading') {
    return <div style={{ padding: 16 }}>加载中…</div>
  }
  if (snapshot.status === 'unavailable' || value === undefined) {
    return <div style={{ padding: 16 }}>设置命名空间不可用（插件未挂载 host 半边）。</div>
  }

  const enabled = value.enabled === true
  const writable = snapshot.writable

  const toggle = async () => {
    if (!writable) return
    setBusy(true)
    setError(null)
    try {
      await scope.set('enabled', !enabled)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="dcu-wrap">
      <div>
        <h2 className="dcu-title">Computer Use</h2>
        <p className="dcu-desc">
          开启后，AI 可截屏、移动鼠标、点击、输入，像人一样操作你的 GUI 应用。
          关闭会立即终止后台执行服务、隐藏控制工具，并自动清理运行期间产生的所有截图。
        </p>
      </div>

      <div className="dcu-row">
        <div>
          <div className="lbl">
            启用控制功能{' '}
            <span className={`dcu-badge ${enabled ? 'on' : 'off'}`}>{enabled ? '已开启' : '已关闭'}</span>
          </div>
          <div className="sub">总开关：关闭 = 停服务 + 隐藏工具</div>
        </div>
        <label className="dcu-switch">
          <input type="checkbox" checked={enabled} disabled={!writable || busy} onChange={() => void toggle()} />
          <span className="dcu-slider" />
        </label>
      </div>

      <div className="dcu-row">
        <div>
          <div className="lbl">Python 解释器</div>
          <div className="sub">后端执行服务使用（已配置 {value.pythonPath || 'python'}）。本机需 pip 安装 pyautogui / mss。</div>
        </div>
      </div>

      {error !== null && <p className="dcu-hint" style={{ color: '#d86161' }}>{error}</p>}
    </div>
  )
}

// esbuild iife 不自动导出 entry；显式写入 module.exports（banner 已定义 module）。
declare const module: { exports: unknown } | undefined
if (typeof module !== 'undefined' && module !== null) {
  module.exports = {
    apply,
    inject: ['slots', 'settingsScope']
  }
}
