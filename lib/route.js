export const API_PREFIX = '/dsh-skyport/api'

export function createApi({ collect, now = () => Date.now(), license = null }) {
  return {
    summary(lang) {
      const summary = collect(now(), lang)
      return { ok: true, ...summary }
    },
    license() {
      return typeof license === 'function' ? license() : null
    },
  }
}

export function handleRequest(api, req, res) {
  const send = (body, status = 200) => {
    const text = JSON.stringify(body)
    res.writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'content-length': Buffer.byteLength(text),
    })
    res.end(text)
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send({ ok: false, error: '空港总览只读' }, 405)
    return
  }
  let url
  try {
    url = new URL(req.url ?? '/', 'http://localhost')
  } catch {
    send({ ok: false, error: '请求地址不合法' }, 400)
    return
  }
  if (url.searchParams.has('license')) {
    try {
      const status = api.license()
      // 本机路径与客户名不上公开 HTTP：浏览器里任何一个页面都能打到这个只读口。
      const { path, customer, ...safe } = status ?? {}
      send({ ok: true, license: { ...safe, path: undefined, customer: undefined } })
    } catch (error) {
      send({ ok: false, error: error instanceof Error ? error.message : String(error) }, 500)
    }
    return
  }
  if (url.searchParams.has('summary') || url.search === '') {
    try {
      send(api.summary(url.searchParams.get('lang') || 'zh'))
    } catch (error) {
      send({ ok: false, error: error instanceof Error ? error.message : String(error) }, 500)
    }
    return
  }
  send({ ok: false, error: '未知查询：用 ?summary=1 或 ?license=1' })
}
