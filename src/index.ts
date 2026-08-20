/**
 * dsh-computer-use 插件入口。
 *
 * 一个 Cordis 双面插件：
 *  - host 半边（本文件）：注册 settings 命名空间（含 enabled 开关）、
 *    管理 Python 后端生命周期（开关联动），注册模型可见工具；
 *  - web 半边（src/client）：设置页里的开关 UI。
 *
 * 安全模型：开关是总闸；高危动作（见 DEFAULT_RISKY_WORDS）在工具层逐次过
 * ctx.approval，普通操作自主执行。Python 后端只执行原语，
 * 不做任何危险判定。
 */
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import z from '@deepseek-ai/schemastery'
import { installSettingsSection, settingsNamespace } from '@deepseek-ai/dsh-settings'
import { COMPUTER_USE_SETTINGS_NAMESPACE } from './settings-namespace.ts'
import { ComputerUseBackend } from './service.ts'
import { registerTools } from './tools.ts'

const __dirname = dirname(fileURLToPath(import.meta.url))
// 编译产物 lib/index.js → 插件根目录在上一级。
const PLUGIN_DIR = join(__dirname, '..')

/** Cordis 插件名 —— 必须与 cordis.patch.yml 的 row id 一致。 */
export const name = 'dsh-computer-use'

export const inject = ['tools', 'systemPrompt']

export const Config = z.object({
  /** 总开关：true 才启动后端并开放控制工具；false 终止后端、工具调用即失败。 */
  enabled: z.boolean().default(false),
  /** Python 解释器路径或命令名（用于启动后端）。 */
  pythonPath: z.string().default('python'),
  /** 保留端口提示（0 = 由后端自选随机端口，实际端口从 state 文件读取）。 */
  port: z.number().default(0),
  /** 截图输出目录（空 = 系统临时目录下的 dsh-computer-use）。 */
  shotDir: z.string().default(''),
  /** 后端启动/请求超时（毫秒）。 */
  timeoutMs: z.number().default(15000),
  /** 追加的高危词（命中即触发逐次审批），与内置默认词合并。 */
  riskyWords: z.array(z.string()).default([])
})

export interface ComputerUseConfig {
  enabled: boolean
  pythonPath: string
  port: number
  shotDir: string
  timeoutMs: number
  riskyWords: string[]
}

function assertConfig(config: ComputerUseConfig): void {
  if (typeof config.pythonPath !== 'string' || config.pythonPath.trim() === '') {
    throw new Error('dsh-computer-use: pythonPath must be a non-empty string')
  }
  if (!Number.isFinite(config.timeoutMs) || config.timeoutMs < 1000) {
    throw new Error('dsh-computer-use: timeoutMs must be >= 1000')
  }
  if (!Number.isInteger(config.port) || config.port < 0) {
    throw new Error('dsh-computer-use: port must be a non-negative integer')
  }
}

export function apply(ctx: any, rawConfig: ComputerUseConfig): void {
  // schemastery 已在构造前填好默认值；assertConfig 只做 schema 表达不了的约束。
  assertConfig(rawConfig)

  const backend = new ComputerUseBackend(rawConfig, PLUGIN_DIR)

  // settings 段：让 settings.yaml 出现 `computer-use:` 段，web 设置页据此渲染开关 UI。
  installSettingsSection(ctx, settingsNamespace(COMPUTER_USE_SETTINGS_NAMESPACE), Config, rawConfig, {
    validate: assertConfig,
    setSource: (current) => {
      backend.updateConfig(current())
    },
    onChange: () => {
      void backend.sync()
    }
  })

  // 审批服务是可选注入：有则危险动作走逐次审批，无则 fail-closed。
  let approval: { request(req: { agent?: unknown; toolName: string; callId?: unknown; reason: string; signal?: AbortSignal }): Promise<string> } | null = null
  ctx.inject(['approval'], (host: any) => {
    approval = host.approval ?? null
  })

  registerTools(ctx, {
    backend,
    riskyWords: rawConfig.riskyWords,
    approval
  })

  ctx.systemPrompt.section({
    name: 'tool:computer-use',
    order: 120,
    text: 'computer_* 工具用于接管用户电脑上的 GUI 应用（截屏/鼠标/键盘/窗口）。先 computer_screenshot 再 vision_analyze 看屏幕、定坐标，再操作。高危动作（删除/提交/购买/支付/发送/确认/改密码/卸载/系统设置）会被逐次审批；普通操作自主执行。运行结束后（关闭开关或卸载插件）会自动清理本次运行产生的所有截图，无需手动删除。'
  })

  // 加载后按当前开关状态同步一次；插件卸载时终止后端。
  void backend.sync()
  ctx.on('dispose', () => {
    backend.dispose()
  })
}
