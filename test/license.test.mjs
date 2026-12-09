import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canonical, licenseStatus, verifyPayload } from '../lib/license.js'

function fixture(payload, { publicKey, privateKey, installId = 'ldi_test' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ld-license-'))
  const installPath = join(dir, 'install-id')
  writeFileSync(installPath, installId + '\n', { mode: 0o600 })
  const sig = sign(null, Buffer.from(canonical(payload)), privateKey).toString('base64url')
  const licensePath = join(dir, 'license.json')
  writeFileSync(licensePath, JSON.stringify({ payload, sig }))
  return { dir, licensePath, installPath, publicKey }
}

const base = {
  v: 1,
  licenseId: 'LD-TEST-1',
  customer: '测试客户',
  plan: 'solo',
  seats: 5,
  features: ['ledger', 'quota', 'replay', 'vault', 'skyport'],
  validUntil: '2027-12-31',
  installId: 'ldi_test',
}

test('canonical 对键顺序不敏感', () => {
  assert.equal(canonical({ b: 2, a: 1 }), canonical({ a: 1, b: 2 }))
  assert.equal(canonical([{ b: 2, a: 1 }]), '[{"a":1,"b":2}]')
})

test('签名正确时授权有效', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const { licensePath, installPath } = fixture(base, { publicKey, privateKey })
  const status = licenseStatus({ licensePath, installIdPath: installPath, publicKey, now: new Date('2026-12-09') })
  assert.equal(status.ok, true)
  assert.equal(status.state, 'valid')
  assert.equal(status.plan, 'solo')
  assert.equal(status.seats, 5)
  assert.equal(status.daysLeft, 387)
})

test('改一个字符就验不过', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const { licensePath, installPath } = fixture(base, { publicKey, privateKey })
  const file = JSON.parse(readFileSync(licensePath, 'utf8'))
  file.payload.seats = 50
  writeFileSync(licensePath, JSON.stringify(file))
  const status = licenseStatus({ licensePath, installIdPath: installPath, publicKey })
  assert.equal(status.ok, false)
  assert.equal(status.state, 'invalid')
  assert.match(status.reason, /签名/)
})

test('过期与换机都拒绝', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const expired = fixture({ ...base, validUntil: '2026-01-01' }, { publicKey, privateKey })
  assert.equal(licenseStatus({ licensePath: expired.licensePath, installIdPath: expired.installPath, publicKey }).state, 'expired')

  const other = fixture({ ...base, installId: 'ldi_other' }, { publicKey, privateKey })
  assert.equal(licenseStatus({ licensePath: other.licensePath, installIdPath: other.installPath, publicKey }).state, 'unbound')
})

test('没有授权文件时明确返回 missing', () => {
  const { publicKey } = generateKeyPairSync('ed25519')
  const dir = mkdtempSync(join(tmpdir(), 'ld-license-'))
  const status = licenseStatus({ licensePath: join(dir, 'nope.json'), installIdPath: join(dir, 'id'), publicKey })
  assert.equal(status.ok, false)
  assert.equal(status.state, 'missing')
  assert.ok(status.installId)
})

test('verifyPayload 接受 base64url 与标准 base64', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const sig = sign(null, Buffer.from(canonical(base)), privateKey)
  assert.equal(verifyPayload(base, sig.toString('base64url'), publicKey), true)
  assert.equal(verifyPayload(base, sig.toString('base64'), publicKey), true)
})

test('授权接口不下发本机路径与客户名', async () => {
  const { createApi, handleRequest } = await import('../lib/route.js')
  const status = { ok: true, state: 'valid', plan: 'solo', customer: '隐私客户', path: '/home/user/.dsh/license.json', installId: 'ldi_x' }
  const api = createApi({ collect: () => ({ ok: true }), license: () => status })
  let body = ''
  const res = {
    writeHead() {},
    end(text) { body = text },
  }
  handleRequest(api, { method: 'GET', url: '/dsh-skyport/api?license=1' }, res)
  const parsed = JSON.parse(body)
  assert.equal(parsed.license.customer, undefined)
  assert.equal(parsed.license.path, undefined)
  assert.equal(parsed.license.installId, 'ldi_x')
})

test('过期授权会进入提醒，而不是静默', async () => {
  const { collectSummary } = await import('../lib/collect.js')
  const summary = collectSummary({ license: { ok: false, state: 'expired', validUntil: '2026-01-01' } })
  assert.equal(summary.modules.license.state, 'expired')
  assert.ok(summary.tips.some((tip) => tip.text.includes('过期')))
})
