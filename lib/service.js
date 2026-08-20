/**
 * Python 后台执行服务的管理与 HTTP 客户端。
 *
 * 设计：DSH 侧（本插件）是唯一的控制面，负责：
 *  - 启动/终止 Python 子进程（配合设置页开关：开启拉起，关闭终止）；
 *  - 等待 state 文件就绪并读取真实端口；
 *  - 对每次调用做危险判定与审批（危险动作必须先过 ctx.approval）；
 *  - 通过 loopback HTTP 转发原语调用。
 *
 * Python 服务本身只做"执行"，不做任何危险判定；它要求 Bearer token，
 * 防止本机其他进程误调用。
 */
import { spawn } from 'node:child_process';
import { randomBytes, createHash } from 'node:crypto';
import { join } from 'node:path';
import { existsSync, readFileSync, rmSync, mkdirSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
function backendError(message, code) {
    const err = new Error(message);
    err.code = code;
    return err;
}
/** 默认高风险词（在 settings 里可用 riskyWords 覆盖/追加）。 */
export const DEFAULT_RISKY_WORDS = [
    // 提交 / 购买 / 发送 / 确认 / 支付
    '提交', '购买', '支付', '付款', '下单', '结算', '发送', '确认', '确定', '转账', '订阅', '续费',
    'submit', 'buy', 'purchase', 'pay', 'checkout', 'confirm', 'send', 'order', 'subscribe', 'renew',
    // 删除 / 移动文件 / 卸载 / 系统设置
    '删除', '移除', '卸载', '清空', '格式化', '移动文件', '改名', '覆盖',
    'delete', 'remove', 'uninstall', 'format', 'erase', 'overwrite', 'move',
    // 密码 / 凭据
    '密码', '口令', '凭据', '验证码',
    'password', 'passcode', 'credential', 'otp', 'verification code'
];
/** 判断一段动作描述/文本是否命中高危词。 */
export function isRisky(text, extraWords) {
    const haystack = text.toLowerCase();
    const words = [...DEFAULT_RISKY_WORDS, ...extraWords.map((w) => w.toLowerCase())];
    return words.some((w) => w.length > 0 && haystack.includes(w));
}
/** 生成 loopback 服务的一次性 Bearer token（重启即换）。 */
function makeToken() {
    return createHash('sha256').update(randomBytes(32)).digest('hex');
}
/**
 * 解析状态文件并等到它就绪（或超时）。
 * Python 启动后写入 {ready, port, pid, shotdir}；启动失败写入 {ready:false, error}。
 */
async function waitForState(statePath, timeoutMs) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (existsSync(statePath)) {
            try {
                const raw = readFileSync(statePath, 'utf8');
                const state = JSON.parse(raw);
                if (state.ready === false) {
                    throw backendError(`Python 后端启动失败：${state.error ?? '未知错误'}（请确认已 pip install -r requirements.txt）`, 'BACKEND_MISSING_DEPS');
                }
                if (state.ready && typeof state.port === 'number') {
                    return { ready: true, port: state.port, pid: state.pid ?? 0, shotdir: state.shotdir ?? '' };
                }
            }
            catch (err) {
                if (err.code)
                    throw err;
                // 文件可能写到一半，重试
            }
        }
        await new Promise((r) => setTimeout(r, 120));
    }
    throw backendError(`Python 后端在 ${timeoutMs}ms 内未就绪（state 文件缺失）`, 'BACKEND_STARTING');
}
export class ComputerUseBackend {
    pluginDir;
    child = null;
    state = null;
    token = '';
    statePath;
    shotDir;
    starting = null;
    cfg;
    constructor(cfg, pluginDir) {
        this.pluginDir = pluginDir;
        this.cfg = { ...cfg };
        const base = cfg.shotDir && cfg.shotDir.trim() !== '' ? cfg.shotDir : join(tmpdir(), 'dsh-computer-use');
        this.shotDir = base;
        this.statePath = join(base, 'service-state.json');
        mkdirSync(base, { recursive: true });
    }
    /** 用 settings 段的最新解析值更新运行配置（enabled/pythonPath/超时等）。 */
    updateConfig(cfg) {
        this.cfg = { ...cfg };
        if (cfg.shotDir && cfg.shotDir.trim() !== '' && cfg.shotDir !== this.shotDir) {
            this.shotDir = cfg.shotDir;
            this.statePath = join(this.shotDir, 'service-state.json');
            mkdirSync(this.shotDir, { recursive: true });
        }
    }
    get enabled() {
        return this.cfg.enabled;
    }
    get port() {
        return this.state?.port ?? this.cfg.port;
    }
    get isRunning() {
        return this.child !== null && this.child.exitCode === null;
    }
    /** 触发一次生命周期同步：enabled 则确保服务在跑，否则终止。 */
    async sync() {
        if (!this.cfg.enabled) {
            this.stop();
            return;
        }
        if (!this.isRunning) {
            await this.start();
        }
    }
    /** 启动 Python 子进程（幂等：已在跑/正在起则复用）。 */
    async start() {
        if (this.state && this.isRunning)
            return this.state;
        if (this.starting)
            return this.starting;
        this.starting = this.doStart();
        try {
            this.state = await this.starting;
            return this.state;
        }
        finally {
            this.starting = null;
        }
    }
    doStart() {
        return new Promise((resolve, reject) => {
            const script = join(this.pluginDir, 'python', 'server.py');
            if (!existsSync(script)) {
                reject(backendError(`找不到 Python 后端脚本 ${script}`, 'BACKEND_MISSING_DEPS'));
                return;
            }
            this.token = makeToken();
            try {
                rmSync(this.statePath, { force: true });
            }
            catch {
                // 忽略旧状态清理失败
            }
            const child = spawn(this.cfg.pythonPath, [script, '--token', this.token, '--state', this.statePath, '--shotdir', this.shotDir], {
                stdio: ['ignore', 'ignore', 'ignore'],
                windowsHide: true
            });
            this.child = child;
            child.once('error', (err) => {
                reject(backendError(`无法启动 Python（${this.cfg.pythonPath}）：${err.message}`, 'BACKEND_MISSING_DEPS'));
            });
            child.once('exit', (code) => {
                // 退出后状态作废；由工具层在下次调用时再报 BACKEND_DEAD。
                if (this.child === child)
                    this.child = null;
                if (!this.state) {
                    reject(backendError(`Python 后端进程提前退出（exit code ${code ?? 'null'}）`, 'BACKEND_DEAD'));
                }
            });
            void waitForState(this.statePath, this.cfg.timeoutMs).then(resolve, reject);
        });
    }
    /** 终止 Python 子进程（彻底关闭）。 */
    stop() {
        if (this.child && this.child.exitCode === null) {
            this.child.kill();
        }
        this.child = null;
        this.state = null;
        this.token = '';
        try {
            rmSync(this.statePath, { force: true });
        }
        catch {
            // ignore
        }
        // 运行结束：自动清理本次运行产生的所有截图。
        this.cleanupScreenshots();
    }
    /** 删除截图输出目录下的所有 PNG（运行结束 / 开关关闭 / 插件卸载时调用）。 */
    cleanupScreenshots() {
        try {
            if (!existsSync(this.shotDir))
                return;
            const names = readdirSync(this.shotDir);
            for (const name of names) {
                if (!name.toLowerCase().endsWith('.png'))
                    continue;
                try {
                    rmSync(join(this.shotDir, name), { force: true });
                }
                catch {
                    // 单个文件删除失败（如被占用）不阻断其余清理
                }
            }
        }
        catch {
            // 目录不可读/不存在：静默
        }
    }
    dispose() {
        this.stop();
    }
    /** 供工具层调用的统一入口：确保可用后执行一次 HTTP 请求。 */
    async call(method, route, body, timeoutMs) {
        if (!this.cfg.enabled) {
            throw backendError('computer-use 未开启（请在 DSH 设置页打开开关）', 'BACKEND_DISABLED');
        }
        const state = await this.start();
        const url = `http://127.0.0.1:${state.port}${route}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs ?? this.cfg.timeoutMs);
        try {
            const res = await fetch(url, {
                method,
                signal: controller.signal,
                headers: {
                    Authorization: `Bearer ${this.token}`,
                    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {})
                },
                ...(body !== undefined ? { body: JSON.stringify(body) } : {})
            });
            const text = await res.text();
            let payload = null;
            try {
                payload = text === '' ? null : JSON.parse(text);
            }
            catch {
                payload = text;
            }
            if (!res.ok) {
                const detail = payload && typeof payload === 'object' && 'error' in payload ? String(payload.error) : `HTTP ${res.status}`;
                throw backendError(`后端调用 ${route} 失败：${detail}`, 'HTTP_ERROR');
            }
            return payload;
        }
        catch (err) {
            if (err.code)
                throw err;
            if (err.name === 'AbortError') {
                throw backendError(`后端调用 ${route} 超时（${timeoutMs ?? this.cfg.timeoutMs}ms）`, 'HTTP_ERROR');
            }
            // fetch 网络错误：可能是子进程刚死
            if (!this.isRunning) {
                throw backendError('Python 后端进程已退出，请重新开启开关或检查后端依赖', 'BACKEND_DEAD');
            }
            throw backendError(`后端调用 ${route} 失败：${err.message}`, 'HTTP_ERROR');
        }
        finally {
            clearTimeout(timer);
        }
    }
}
