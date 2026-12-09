#!/usr/bin/env node
/**
 * 灵搭套件授权签发器（只在卖家公司跑，不随 npm 包分发）。
 *
 *   node bin/lingda-license.mjs keygen
 *   node bin/lingda-license.mjs install-id
 *   node bin/lingda-license.mjs issue --customer "某某" --plan solo --seats 5 --until 2027-12-31 --install-id ldi_xxx --out license.json
 *   node bin/lingda-license.mjs verify --license license.json
 *
 * 私钥默认在 ~/.config/lingda/suite-license-private.pem，权限必须是 600。
 * 公钥内置在 assets/license-public.pem；换钥等于所有旧授权失效，非必要不要换。
 */
import { createPrivateKey, generateKeyPairSync, sign } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { canonical, licenseStatus } from '../lib/license.js'

const PRIVATE = process.env.LINGDA_SUITE_PRIVATE_KEY || join(homedir(), '.config', 'lingda', 'suite-license-private.pem')
const DEFAULT_FEATURES = {
  solo: ['ledger', 'quota', 'replay', 'vault', 'skyport'],
  team: ['ledger', 'quota', 'replay', 'vault', 'skyport', 'tower', 'hublink'],
  enterprise: ['ledger', 'quota', 'replay', 'vault', 'skyport', 'tower', 'hublink', 'hub'],
}
const DEFAULT_SEATS = { solo: 5, team: 25, enterprise: 999 }

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 && process.argv[index + 1] && !process.argv[index + 1].startsWith('--')
    ? process.argv[index + 1]
    : fallback
}

function keygen() {
  if (existsSync(PRIVATE)) {
    console.error(`私钥已存在，拒绝覆盖：${PRIVATE}`)
    process.exit(1)
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  mkdirSync(dirname(PRIVATE), { recursive: true })
  writeFileSync(PRIVATE, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
  const pub = publicKey.export({ type: 'spki', format: 'pem' })
  writeFileSync(join(process.cwd(), 'license-public.pem'), pub)
  console.log(`私钥：${PRIVATE}`)
  console.log('公钥已写到当前目录 license-public.pem，请替换插件 assets/license-public.pem 后发版。')
}

function issue() {
  if (!existsSync(PRIVATE)) {
    console.error(`找不到私钥：${PRIVATE}；先运行 keygen`)
    process.exit(1)
  }
  const customer = arg('customer')
  const plan = arg('plan', 'solo')
  const installId = arg('install-id')
  if (!customer) {
    console.error('缺少 --customer')
    process.exit(1)
  }
  if (!DEFAULT_FEATURES[plan]) {
    console.error(`未知套餐：${plan}（可选 ${Object.keys(DEFAULT_FEATURES).join('/')}）`)
    process.exit(1)
  }
  const seats = Number(arg('seats', DEFAULT_SEATS[plan]))
  const until = arg('until') || new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10)
  const out = resolve(arg('out', 'license.json'))
  const features = (arg('features') || DEFAULT_FEATURES[plan].join(','))
    .split(',').map((value) => value.trim()).filter(Boolean)
  const payload = {
    v: 1,
    licenseId: arg('id', `LD-${plan.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`),
    customer,
    plan,
    seats: Number.isFinite(seats) ? seats : DEFAULT_SEATS[plan],
    features,
    issuedAt: new Date().toISOString(),
    validUntil: until,
    installId: installId || null,
  }
  const key = createPrivateKey(readFileSync(PRIVATE, 'utf8'))
  const sig = sign(null, Buffer.from(canonical(payload)), key).toString('base64url')
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, JSON.stringify({ payload, sig }, null, 2) + '\n', { mode: 0o644 })
  console.log(`已签发：${out}`)
  console.log(`客户 ${customer} / ${plan} / ${payload.seats} 台 / 至 ${until}${installId ? ` / 绑定 ${installId}` : ''}`)
}

function verify() {
  const file = arg('license', join(homedir(), '.dsh', 'ops', 'suite', 'license.json'))
  const status = licenseStatus({ licensePath: file })
  console.log(JSON.stringify(status, null, 2))
  process.exit(status.ok ? 0 : 1)
}

function installId() {
  const status = licenseStatus({ licensePath: '/nonexistent' })
  console.log(status.installId || '(无法生成本机安装号)')
  if (!status.installId) process.exit(1)
}

const command = process.argv[2]
if (command === 'keygen') keygen()
else if (command === 'issue') issue()
else if (command === 'verify') verify()
else if (command === 'install-id') installId()
else {
  console.error('用法：keygen | install-id | issue | verify')
  process.exit(1)
}
