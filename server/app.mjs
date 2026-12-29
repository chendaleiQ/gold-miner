import { BlockList, isIP } from 'node:net'
import { createServer } from 'node:http'
import { readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { sanitizeName, openDatabase } from './db.mjs'
import { getBeijingDayString } from '../src/config/daily.ts'
import { validSnapshot, validRecord } from '../src/engine/snapshot.ts'

/** @typedef {import('node:http').IncomingMessage} Request */
/** @typedef {import('node:http').ServerResponse} Response */

class HttpError extends Error {
  /** @param {number} status @param {string} message */
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

/** @param {Response} res @param {unknown} data @param {number} [status] */
function json(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': res.getHeader('Cache-Control') ?? 'no-store',
  })
  res.end(JSON.stringify(data))
}

/** @param {Request} req @returns {Promise<Record<string, unknown>>} */
async function readBody(req) {
  const limit = 128 * 1024
  if (Number(req.headers['content-length']) > limit) throw new HttpError(413, '请求过大')
  let size = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > limit) throw new HttpError(413, '请求过大')
    chunks.push(chunk)
  }
  try {
    const data = size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
    if (data && typeof data === 'object' && !Array.isArray(data)) return data
  } catch {
    // Reject malformed JSON and non-object payloads alike.
  }
  throw new HttpError(400, '请求格式错误')
}

/** @param {unknown} value */
function nickname(value) {
  if (typeof value !== 'string') throw new HttpError(400, '请输入昵称')
  const name = sanitizeName(value)
  if (!name || [...name].length > 16) throw new HttpError(400, '昵称需为 1 至 16 个字')
  return name
}

const privatePeers = new BlockList()
privatePeers.addSubnet('10.0.0.0', 8)
privatePeers.addSubnet('172.16.0.0', 12)
privatePeers.addSubnet('192.168.0.0', 16)

/** @param {Request} req */
function clientAddress(req) {
  const peer = req.socket.remoteAddress ?? 'unknown'
  const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(peer)
  // BlockList also matches IPv4-mapped IPv6 peers against IPv4 subnets.
  if (!loopback && !(process.env.TRUST_PROXY === '1' &&
    privatePeers.check(peer, isIP(peer) === 6 ? 'ipv6' : 'ipv4'))) return peer
  const real = req.headers['x-real-ip']
  const forwarded = req.headers['x-forwarded-for']
  if (typeof real === 'string' && isIP(real.trim())) return real.trim()
  const first = typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : ''
  return isIP(first) ? first : peer
}

/** @param {number} limit */
export function writeLimiter(limit) {
  /** @type {Map<string, number>} */
  const counts = new Map()
  let reset = Date.now() + 60_000
  /** @param {Request} req */
  return (req) => {
    if (!limit) return
    if (Date.now() >= reset) {
      counts.clear()
      reset = Date.now() + 60_000
    }
    const ip = clientAddress(req)
    const count = counts.get(ip) ?? 0
    if (count >= limit) throw new HttpError(429, '操作过于频繁')
    if (!count && counts.size >= 10_000) counts.delete(counts.keys().next().value ?? '')
    counts.set(ip, count + 1)
  }
}

/** @type {Record<string,string>} */
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
}

/** @param {Response} res @param {string} root @param {string} url */
async function serveFile(res, root, url) {
  let pathname
  try {
    pathname = decodeURIComponent(url)
  } catch {
    throw new HttpError(400, '路径格式错误')
  }
  if (pathname === '/') pathname = '/index.html'
  if (
    !pathname.startsWith('/') ||
    pathname.includes('\\') ||
    pathname.includes('\0') ||
    pathname.split('/').includes('..')
  )
    throw new HttpError(403, '禁止访问')
  const file = path.resolve(root, '.' + pathname)
  if (!file.startsWith(root + path.sep)) throw new HttpError(403, '禁止访问')
  try {
    const resolved = await realpath(file)
    if (!resolved.startsWith((await realpath(root)) + path.sep))
      throw new HttpError(403, '禁止访问')
    if (!(await stat(resolved)).isFile()) throw new HttpError(404, '文件不存在')
    const content = await readFile(resolved)
    res.writeHead(200, {
      'Content-Type': mime[path.extname(file)] ?? 'application/octet-stream',
      'Cache-Control': pathname.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    })
    res.end(content)
  } catch (error) {
    if (error instanceof HttpError) throw error
    throw new HttpError(404, '文件不存在')
  }
}

/** @param {{ dbPath?: string, distDir?: string, rateLimit?: number }} [options] */
export function createApp({ dbPath, distDir = 'dist', rateLimit = 120 } = {}) {
  const db = openDatabase(dbPath)
  const root = path.resolve(distDir)
  const limit = writeLimiter(rateLimit)
  /** @param {Request} req @param {Response} res */
  async function route(req, res) {
    const url = (req.url || '/').split('?')[0]
    const method = req.method
    if (!url.startsWith('/api/')) {
      if (method === 'GET' || method === 'HEAD') return serveFile(res, root, url)
      throw new HttpError(405, '请求方式错误')
    }
    if (method === 'GET' && url === '/api/health') {
      if (!db.healthy()) throw new HttpError(503, '数据库不可用')
      return json(res, { ok: true, db: 'ok', timestamp: Date.now() })
    }
    const write = method !== 'GET' && method !== 'HEAD'
    if (write) limit(req)
    const data = write ? await readBody(req) : {}
    if (method === 'POST' && url === '/api/auth/login') {
      const { phone } = data
      if (typeof phone !== 'string' || !/^1[3-9]\d{9}$/.test(phone))
        throw new HttpError(400, '手机号格式错误')
      return json(
        res,
        db.login(phone, data.nickname === undefined ? undefined : nickname(data.nickname)),
      )
    }
    const token = /^Bearer ([a-f0-9]{64})$/i.exec(req.headers.authorization ?? '')?.[1] ?? ''
    const phone = db.authenticate(token)
    if (method === 'GET' && (url === '/api/leaderboard' || url === '/api/daily-leaderboard')) {
      res.setHeader('Cache-Control', 'no-store, private')
      if (url === '/api/leaderboard') return json(res, db.leaderboard(phone))
      const days = new URL(req.url ?? '/', 'http://localhost').searchParams.getAll('day')
      const day = days[0] ?? getBeijingDayString()
      if (
        days.length > 1 ||
        !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
        !Number.isFinite(Date.parse(day)) ||
        new Date(day).toISOString().slice(0, 10) !== day
      )
        throw new HttpError(400, '日期无效')
      return json(res, db.dailyLeaderboard(day, phone))
    }
    if (!phone) throw new HttpError(401, '请先登录')
    if (method === 'GET' && url === '/api/auth/me') return json(res, db.profile(phone))
    if (method === 'PATCH' && url === '/api/auth/profile')
      return json(res, db.rename(phone, nickname(data.nickname)))
    if (method === 'POST' && url === '/api/auth/logout') {
      db.logout(token)
      return json(res, { ok: true })
    }
    if (method === 'GET' && url === '/api/saves') {
      const { bestScore, bestLevel } = db.profile(phone)
      return json(res, { ...db.saves(phone), bestScore, bestLevel })
    }
    if (url.startsWith('/api/saves/') && (method === 'PUT' || method === 'DELETE')) {
      const id = url.slice('/api/saves/'.length)
      if (id !== '1' && id !== '2' && id !== '3') throw new HttpError(400, '存档位无效')
      const slotId = /** @type {1|2|3} */ (Number(id))
      const { revision } = data
      if (
        revision !== undefined &&
        (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
      )
        throw new HttpError(400, '存档版本无效')
      if (method === 'DELETE') {
        const result = db.remove(phone, slotId, revision)
        if (!result) throw new HttpError(409, '存档版本已更新')
        return json(res, result)
      }
      const { setActive, ...direct } = data
      const snapshot = 'snapshot' in data ? data.snapshot : direct
      if (Buffer.byteLength(JSON.stringify(snapshot)) > 100 * 1024)
        throw new HttpError(413, '存档过大')
      if (
        !validSnapshot(snapshot, slotId) ||
        (setActive !== undefined && typeof setActive !== 'boolean')
      )
        throw new HttpError(400, '存档无效')
      const result = db.put(phone, snapshot, setActive !== false, revision)
      if (!result) throw new HttpError(409, '存档版本已更新')
      return json(res, result)
    }
    if (method === 'POST' && url === '/api/daily-leaderboard/submit') {
      const { day, score, level, maxCombo } = data
      if (day !== getBeijingDayString()) throw new HttpError(400, '仅可提交北京时间今天的成绩')
      if (
        typeof score !== 'number' ||
        typeof level !== 'number' ||
        !validRecord(score, level) ||
        level > 999 ||
        // Older clients still send combo counts. They do not affect the best run.
        (maxCombo !== undefined &&
          (typeof maxCombo !== 'number' ||
            !Number.isInteger(maxCombo) ||
            maxCombo < 0 ||
            maxCombo > 999))
      )
        throw new HttpError(400, '成绩无效')
      return json(res, db.submitDaily(day, phone, score, level))
    }
    if (method === 'POST' && url === '/api/leaderboard/submit') {
      const { score, level } = data
      if (
        typeof score !== 'number' ||
        typeof level !== 'number' ||
        !validRecord(score, level) ||
        (data.earned !== undefined && !validRecord(data.earned, level))
      )
        throw new HttpError(400, '成绩无效')
      return json(res, db.submit(phone, score, level))
    }
    throw new HttpError(404, '接口不存在')
  }

  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    route(req, res).catch((error) => {
      req.resume()
      if (error instanceof HttpError) json(res, { error: error.message }, error.status)
      else {
        console.error('Gold Miner request failed', error)
        json(res, { error: '服务器错误' }, 500)
      }
    })
  })
  server.once('close', db.close)
  return server
}
