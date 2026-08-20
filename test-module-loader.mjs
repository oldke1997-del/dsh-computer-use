// 模拟 DSH web 前端的 __ModuleLoader__ 加载 client bundle
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const code = readFileSync(new URL('./lib/client.js', import.meta.url), 'utf8')
let captured = null
globalThis.window = {
  __ModuleLoader__: {
    load: (m) => { captured = m }
  }
}

// DSH web 的 ModuleLoader 用真实 require 解析 react / @deepseek-ai/* 等 external
const req = createRequire('C:/Users/99604/AppData/Roaming/npm/node_modules/@deepseek-ai/dsh/node_modules/')

// 在 window 作用域内执行 bundle（其内部调用 window.__ModuleLoader__.load）
const fn = new Function('window', code)
fn(globalThis.window)

console.log('=== ModuleLoader 捕获的模块 ===')
console.log('id:', captured?.id)
const factory = captured?.factory
const exportsObj = factory ? factory(req) : null
console.log('factory 返回 keys:', exportsObj ? Object.keys(exportsObj).join(', ') : '(null)')
console.log('apply 类型:', typeof exportsObj?.apply)
console.log('inject:', JSON.stringify(exportsObj?.inject))

const ok =
  captured?.id === 'dsh-computer-use' &&
  typeof exportsObj?.apply === 'function' &&
  Array.isArray(exportsObj?.inject) &&
  exportsObj?.inject.includes('slots') &&
  exportsObj?.inject.includes('settingsScope')
console.log(ok ? 'PASS: client bundle 加载格式正确' : 'FAIL')
