/**
 * 空港总览：三件套的驾驶舱。
 *
 * 它自己不采集任何数据——只消费另外三个插件 `provide` 出来的只读服务：
 *   replay.listSessions()   → 会话与花费
 *   quota.snapshot()        → 周期预算
 *   vault.list()            → 备份
 *
 * 任何一个没装，总览照样能开，只是对应的卡片显示"未安装"。
 * 这比"要求三件套都装"更符合真实使用：大多数人会先装一件。
 */
import { collectSummary } from './lib/collect.js'
import { rejectUntrusted } from './lib/admission.js'
import { createApi, handleRequest, API_PREFIX } from './lib/route.js'
import { createSkyportTool, createSuiteLicenseTool } from './lib/tool.js'
import { licenseStatus } from './lib/license.js'

export const name = '@lingda-ai/dsh-plugin-skyport'
export const inject = []

export function apply(ctx, config = {}) {
  let connection = null
  const services = { replay: null, quota: null, vault: null }
  const now = config.now ?? (() => Date.now())
  const license = () => licenseStatus({
    licensePath: config.licensePath,
    publicKeyPath: config.publicKeyPath,
    publicKey: config.publicKey,
    installIdPath: config.installIdPath,
    now: now(),
  })

  // 0.3 的运行时 ctx.inject([...], cb) 只对“已存在”的服务生效，晚到的 webServer
  // 不会触发回调，面板就会 404。改为直接监听服务注册事件，按名称晚绑定。
  const watch = (serviceName, handler) => {
    let last = null
    try {
      const current = typeof ctx.get === 'function' ? ctx.get(serviceName) : null
      if (current) {
        last = current
        handler(current)
      }
    } catch {
      /* 未声明依赖时 get 可能抛错：由下面的服务事件兜底 */
    }
    if (typeof ctx.on === 'function') {
      const off = ctx.on('internal/service', (changed, value) => {
        if (changed !== serviceName || !value || value === last) return
        last = value
        handler(value)
      })
      if (typeof ctx.effect === 'function') ctx.effect(() => off)
    }
  }

  const bind = (serviceName, key) => {
    watch(serviceName, (value) => { services[key] = value })
  }

  bind('replay', 'replay')
  bind('quota', 'quota')
  bind('vault', 'vault')

  const collect = (at, lang) => collectSummary({ ...services, license: license(), now: at, lang })
  const api = createApi({ collect, now, license })
  const route = {
    kind: 'prefix',
    path: API_PREFIX,
    handler: (req, res) => {
      if (rejectUntrusted(req, res, connection)) return
      return handleRequest(api, req, res)
    },
  }

  watch('connection', (value) => { connection = value })
  watch('webServer', (webServer) => {
    if (!webServer || typeof webServer.register !== 'function') return
    const dispose = webServer.register(route)
    if (typeof ctx.effect === 'function') ctx.effect(() => () => { try { dispose?.() } catch {} })
  })

  const tool = createSkyportTool({ collect })
  const licenseTool = createSuiteLicenseTool({ license })
  watch('tools', (registry) => {
    if (!registry || typeof registry.register !== 'function') return
    registry.register(tool)
    registry.register(licenseTool)
  })

  return {
    summary: () => collect(now()),
    license: () => license(),
    diagnostics: () => ({
      installed: Object.entries(services).filter(([, value]) => value).map(([key]) => key),
      license: license().state,
    }),
  }
}
