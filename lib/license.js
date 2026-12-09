/**
 * 套件授权：单机离线验签。
 *
 * 为什么放在空港：空港本来就是套件的壳，用户打开它第一眼就该知道
 * "这台机器买到哪一档、还能用到哪天"，而不是去翻环境变量或问客服。
 *
 * 三条纪律：
 *  1. 私钥永远不进包、不进仓库；这里只内置公钥。
 *  2. 授权文件是纯数据，验签失败就当作没授权，不猜、不降级放行。
 *  3. 没授权不影响单包使用：空港只把状态说清楚，不替别的插件做拦截。
 */
import { createPublicKey, verify as cryptoVerify } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_PUBLIC_KEY = join(HERE, '..', 'assets', 'license-public.pem')
const DEFAULT_LICENSE = join(homedir(), '.dsh', 'ops', 'suite', 'license.json')
const DEFAULT_INSTALL_ID = join(homedir(), '.dsh', 'ops', 'suite', 'install-id')

/** 稳定的 JSON 规范化：签什么、验什么必须逐字节一致。 */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`
  }
  return JSON.stringify(value)
}

export function decodeSignature(input) {
  const text = String(input ?? '').trim()
  if (!text) return Buffer.alloc(0)
  const normalized = text.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  return Buffer.from(padded, 'base64')
}

export function verifyPayload(payload, signature, publicKey) {
  try {
    const key = typeof publicKey === 'string'
      ? createPublicKey(publicKey)
      : publicKey
    return cryptoVerify(null, Buffer.from(canonical(payload)), key, decodeSignature(signature))
  } catch {
    return false
  }
}

function expand(path) {
  if (!path) return path
  if (path === '~') return homedir()
  if (path.startsWith('~/')) return join(homedir(), path.slice(2))
  return resolve(path)
}

function readPublicKey(options) {
  if (options.publicKey) return options.publicKey
  const path = expand(options.publicKeyPath || process.env.LINGDA_SUITE_PUBLIC_KEY || DEFAULT_PUBLIC_KEY)
  if (!existsSync(path)) throw new Error(`公钥不存在：${path}`)
  return readFileSync(path, 'utf8')
}

/** 安装号：第一次运行时生成，之后固定；不采集主机名、用户名等身份信息。 */
export function ensureInstallId(path = DEFAULT_INSTALL_ID) {
  const file = expand(path)
  try {
    if (existsSync(file)) {
      const value = readFileSync(file, 'utf8').trim()
      if (value) return value
    }
    mkdirSync(dirname(file), { recursive: true })
    const value = `ldi_${randomBytes(16).toString('hex')}`
    writeFileSync(file, value + '\n', { mode: 0o600 })
    return value
  } catch {
    return null
  }
}

function stateOf(payload, installId, now) {
  const validUntil = payload.validUntil || payload.valid_until || null
  if (validUntil) {
    const end = new Date(validUntil)
    if (Number.isNaN(end.getTime())) return { state: 'invalid', reason: 'validUntil 不是合法日期' }
    if (now > end) return { state: 'expired', reason: '授权已过期' }
  }
  const bound = payload.installId || payload.install_id || null
  if (bound && bound !== installId) return { state: 'unbound', reason: '授权不属于这台机器' }
  return { state: 'valid', reason: '' }
}

/**
 * 读授权并给出一个"人话状态"。任何异常都收敛成状态，不抛给面板。
 * @param {{licensePath?: string, publicKey?: string, publicKeyPath?: string, installIdPath?: string, now?: number}} options
 */
export function licenseStatus(options = {}) {
  const now = options.now instanceof Date ? options.now : new Date(options.now ?? Date.now())
  const installId = ensureInstallId(options.installIdPath || process.env.LINGDA_SUITE_INSTALL_ID || DEFAULT_INSTALL_ID)
  const path = expand(options.licensePath || process.env.LINGDA_SUITE_LICENSE || DEFAULT_LICENSE)
  const base = {
    path,
    installId,
    plan: null,
    customer: null,
    seats: null,
    features: [],
    validUntil: null,
    daysLeft: null,
  }

  if (!existsSync(path)) {
    return { ok: false, ...base, state: 'missing', reason: '还没有导入套件授权' }
  }

  let file
  try {
    file = JSON.parse(readFileSync(path, 'utf8'))
  } catch (error) {
    return { ok: false, ...base, state: 'invalid', reason: `授权文件读不出来：${error instanceof Error ? error.message : String(error)}` }
  }

  const payload = file?.payload
  const signature = file?.sig || file?.signature
  if (!payload || !signature) {
    return { ok: false, ...base, state: 'invalid', reason: '授权文件缺少 payload 或 sig' }
  }

  try {
    if (!verifyPayload(payload, signature, readPublicKey(options))) {
      return { ok: false, ...base, state: 'invalid', reason: '签名校验失败' }
    }
  } catch (error) {
    return { ok: false, ...base, state: 'invalid', reason: `验签失败：${error instanceof Error ? error.message : String(error)}` }
  }

  const verdict = stateOf(payload, installId, now)
  const validUntil = payload.validUntil || payload.valid_until || null
  const daysLeft = validUntil && !Number.isNaN(new Date(validUntil).getTime())
    ? Math.ceil((new Date(validUntil).getTime() - now.getTime()) / 86400000)
    : null

  return {
    ok: verdict.state === 'valid',
    ...base,
    state: verdict.state,
    reason: verdict.reason,
    plan: payload.plan ?? null,
    customer: payload.customer ?? null,
    seats: payload.seats ?? null,
    features: Array.isArray(payload.features) ? payload.features : [],
    licenseId: payload.licenseId ?? null,
    validUntil,
    daysLeft,
  }
}

export const __internal = { stateOf, DEFAULT_LICENSE, DEFAULT_INSTALL_ID, DEFAULT_PUBLIC_KEY }
