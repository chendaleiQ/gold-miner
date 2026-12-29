import { getBeijingDayString } from '../../src/config/daily'
import { makeItem } from '../../src/config/items'
import { parseSnapshot } from '../../src/engine/snapshot'
import legacy from '../../src/engine/__tests__/fixtures/shop-v1.json'
import { once } from 'node:events'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { request, type IncomingMessage } from 'node:http'
import { DatabaseSync } from 'node:sqlite'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createInitialState, startNewGame } from '../../src/engine/gameState'
import { createSnapshotFromState } from '../../src/engine/saveSlots'
import { openDatabase } from '../db.mjs'
import { createApp, writeLimiter } from '../app.mjs'

const phone = '13812345678'
const other = '13911112222'
let dir: string
let base: string
let server: ReturnType<typeof createApp>

async function start(rateLimit = 0) {
  server = createApp({
    dbPath: path.join(dir, 'data', 'game.sqlite'),
    distDir: path.join(dir, 'dist'),
    rateLimit,
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
}

async function stop() {
  server.close()
  await once(server, 'close')
}

beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'gold-miner-'))
  await start()
})
afterEach(async () => {
  vi.restoreAllMocks()
  await stop()
  rmSync(dir, { recursive: true, force: true })
})

async function api(url: string, method = 'GET', token = '', body?: unknown, expected = 200) {
  const response = await fetch(base + '/api/' + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  expect(response.status, url + ' ' + text.slice(0, 100)).toBe(expected)
  if (url.startsWith('daily-leaderboard')) {
    expect(response.headers.get('cache-control')).toMatch(/\bno-store\b/)
    expect(text).not.toMatch(/\b\d{11}\b/)
  }
  expect(text).not.toContain(phone)
  expect(text).not.toContain(other)
  return JSON.parse(text)
}

const login = (number = phone, nickname?: string) =>
  api('auth/login', 'POST', '', { phone: number, nickname })
const submit = (token: string, score: number, level: number) =>
  api('leaderboard/submit', 'POST', token, { score, level })

function snapshot(slotId: 1 | 2 | 3, score = 120, level = 3) {
  const s = createInitialState()
  startNewGame(s)
  s.level = level
  s.money = s.earned = score
  return createSnapshotFromState(s, slotId, 123)
}

describe('accounts', () => {
  it('checks the database and rejects missing or invalid credentials', async () => {
    expect(await api('health')).toEqual({ ok: true, db: 'ok', timestamp: expect.any(Number) })
    await api('auth/me', 'GET', '', undefined, 401)
    await api('saves', 'GET', 'a'.repeat(64), undefined, 401)
    await api('leaderboard/submit', 'POST', '', { score: 1, level: 1 }, 401)
  })

  it.each([
    null,
    13812345678,
    '12812345678',
    '1381234567',
    '138123456789',
    ' 13812345678',
    '1abcdefghij',
  ])('rejects phone %s', async (value) => {
    await api('auth/login', 'POST', '', { phone: value }, 400)
  })

  it('creates independent sessions and revokes only the one logged out', async () => {
    const a = await login()
    expect(a).toEqual({
      token: expect.stringMatching(/^[a-f0-9]{64}$/),
      user: {
        maskedPhone: '138****5678',
        nickname: '矿工 138****5678',
        bestScore: 0,
        bestLevel: 1,
      },
      activeSlotId: null,
      slots: { 1: null, 2: null, 3: null },
      revisions: {},
      deletedRevisions: {},
    })
    const b = await login(phone, '  矿工小明  ')
    expect(b.token).not.toBe(a.token)
    expect((await api('auth/me', 'GET', a.token)).nickname).toBe('矿工小明')
    expect((await login()).user.nickname).toBe('矿工小明')
    expect(await api('auth/logout', 'POST', a.token)).toEqual({ ok: true })
    await api('auth/me', 'GET', a.token, undefined, 401)
    expect(await api('auth/me', 'GET', b.token)).toEqual(b.user)
  })

  it('validates profile changes and masks phone numbers even inside nicknames', async () => {
    const { token } = await login()
    for (const nickname of ['', '  ', '\u0000', '<>', '矿'.repeat(17), '1'.repeat(17), 23, null]) {
      await api('auth/profile', 'PATCH', token, { nickname }, 400)
    }
    await api('auth/login', 'POST', '', { phone, nickname: ' ' }, 400)
    const user = await api('auth/profile', 'PATCH', token, { nickname: ' <山>\n' + other + ' ' })
    expect(user.nickname).toBe('山139****2222')
    expect((await login()).user).toEqual(user)
    await submit(token, 450, 1)
    expect((await api('leaderboard')).entries[0].nickname).toBe(user.nickname)
  })
})

describe('cloud saves', () => {
  it('round-trips all three slots across sessions and server restarts without overwriting backups', async () => {
    const { token } = await login()
    const save = snapshot(2)
    const first = await api('saves/2', 'PUT', token, { snapshot: save })
    expect(first).toEqual({
      ok: true,
      slotId: 2,
      revision: 1,
      savedAt: expect.any(Number),
      bestScore: 120,
      bestLevel: 3,
    })
    await api('saves/1', 'PUT', token, { snapshot: snapshot(1, 90, 4), setActive: false })
    await api('saves/3', 'PUT', token, { ...snapshot(3, 250, 1), setActive: false })
    await stop()
    await start()
    const data = await api('saves', 'GET', token)
    expect(data).toMatchObject({ activeSlotId: 2, bestScore: 250, bestLevel: 4 })
    expect(data.slots[2]).toEqual({ ...save, savedAt: first.savedAt })
    expect(data.slots[1].score).toBe(90)
    expect(data.slots[3].score).toBe(250)
    expect((await login()).slots).toEqual(data.slots)
    const second = await login(other)
    expect(second.slots).toEqual({ 1: null, 2: null, 3: null })
    await api('saves/2', 'DELETE', second.token)
    await api('saves/3', 'DELETE', token)
    expect((await api('saves', 'GET', token)).activeSlotId).toBe(2)
    expect(await api('saves/2', 'DELETE', token)).toEqual({ ok: true, revision: 2 })
    expect(await api('saves', 'GET', token)).toEqual({
      activeSlotId: null,
      bestScore: 250,
      bestLevel: 4,
      slots: { 1: data.slots[1], 2: null, 3: null },
      revisions: { 1: 1, 2: 2, 3: 2 },
      deletedRevisions: { 2: 2, 3: 2 },
    })
  })

  it('rejects invalid snapshots, slot mismatch and size overflow before updating records', async () => {
    const { token } = await login()
    const save = snapshot(1)
    for (const bad of [
      null,
      {},
      { ...save, version: 2 },
      { ...save, score: -1 },
      { ...save, score: 1_000_000_001 },
      { ...save, earned: 1_000_000_001 },
      { ...save, earned: -1 },
      { ...save, level: 0 },
      { ...save, level: 10000 },
      { ...save, slotId: 2 },
      { ...save, hook: null },
      { ...save, timeRemaining: 99 },
      { ...save, goalCelebrated: 'yes' },
      { ...save, items: [null] },
    ]) {
      await api('saves/1', 'PUT', token, { snapshot: bad }, 400)
    }
    await api('saves/4', 'PUT', token, save, 400)
    await api('saves/01', 'DELETE', token, undefined, 400)
    await api('saves/1', 'PUT', token, { snapshot: { ...save, pad: '金'.repeat(35000) } }, 413)
    expect(await api('saves', 'GET', token)).toEqual({
      activeSlotId: null,
      bestScore: 0,
      bestLevel: 1,
      slots: { 1: null, 2: null, 3: null },
      revisions: {},
      deletedRevisions: {},
    })
  })
})

describe('leaderboard', () => {
  it('keeps independent maxima, earlier ties, and hides identities for anonymous requests', async () => {
    const a = await login(phone, '甲')
    const b = await login(other, '乙')
    expect(await api('leaderboard', 'GET', a.token)).toEqual({
      entries: [],
      myEntry: null,
      totalPlayers: 0,
    })
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000)
    await submit(b.token, 300, 2)
    // Same millisecond, opposite order from registration.
    expect(await submit(a.token, 300, 2)).toEqual({
      ok: true,
      bestScore: 300,
      bestLevel: 2,
      rank: 2,
    })
    clock.mockReturnValue(3000)
    await api('auth/profile', 'PATCH', b.token, { nickname: '小乙' })
    await api('saves/1', 'PUT', b.token, snapshot(1, 100, 1))
    expect(await submit(b.token, 300, 1)).toEqual({
      ok: true,
      bestScore: 300,
      bestLevel: 2,
      rank: 1,
    })
    const board = await api('leaderboard')
    expect(board).toEqual({
      entries: [
        { rank: 1, nickname: '小乙', bestScore: 300, bestLevel: 2, updatedAt: 1000, isMe: false },
        { rank: 2, nickname: '甲', bestScore: 300, bestLevel: 2, updatedAt: 1001, isMe: false },
      ],
      myEntry: null,
      totalPlayers: 2,
    })
    expect(await submit(a.token, 90, 3)).toMatchObject({ bestScore: 300, bestLevel: 3, rank: 1 })
    const mine = await api('leaderboard', 'GET', a.token)
    expect(mine.myEntry).toEqual({ rank: 1, nickname: '甲', bestScore: 300, bestLevel: 3 })
    expect(mine.entries[0].isMe).toBe(true)
    expect(mine.entries[1].isMe).toBe(false)
    expect(await submit(b.token, 301, 1)).toMatchObject({ bestScore: 301, bestLevel: 2, rank: 1 })
  })

  it('returns the requesting player outside the top 50 and excludes score zero', async () => {
    const { token } = await login()
    await submit(token, 1, 1)
    for (let n = 0; n < 50; n++) {
      const player = await login(String(15000000000 + n))
      await submit(player.token, n + 2, 1)
    }
    await login(other)
    const board = await api('leaderboard', 'GET', token)
    expect(board.totalPlayers).toBe(51)
    expect(board.entries).toHaveLength(50)
    expect(board.myEntry.rank).toBe(51)
    expect(board.entries[49]).toMatchObject({ rank: 50, bestScore: 2, isMe: false })
    expect(JSON.stringify(board)).not.toMatch(/150\d{8}/)
  })

  it('rejects malformed scores and levels and accepts inclusive limits', async () => {
    const { token } = await login()
    for (const [score, level] of [
      [null, 1],
      ['1', 1],
      [-1, 1],
      [1.5, 2],
      [1e7 + 1, 1],
      [0, 0],
      [3, 1.1],
      [4, 10000],
    ]) {
      await api('leaderboard/submit', 'POST', token, { score, level }, 400)
    }
    expect((await submit(token, 0, 1)).rank).toBeNull()
    expect(await submit(token, 1e7, 9999)).toMatchObject({ bestScore: 1e7, bestLevel: 9999 })
  })
})

describe('HTTP', () => {
  it('rejects oversized Content-Length and chunked bodies, and malformed JSON', async () => {
    await api('auth/login', 'POST', '', { pad: 'x'.repeat(128 * 1024) }, 413)
    const res = await fetch(base + '/api/auth/login', { method: 'POST', body: '{' })
    expect(res.status).toBe(400)
    const req = request(base + '/api/auth/login', { method: 'POST' })
    req.write('a'.repeat(65536))
    req.end('b'.repeat(65537))
    const [response] = await once(req, 'response')
    response.resume()
    expect(response.statusCode).toBe(413)
  })

  it('limits writes per IP without blocking reads', async () => {
    await stop()
    await start(1)
    const { token } = await login()
    await api('auth/profile', 'PATCH', token, { nickname: '矿工' }, 429)
    await api('auth/me', 'GET', token)
  })

  it('serves static assets with cache policy and rejects encoded traversal and symlinks', async () => {
    const dist = path.join(dir, 'dist')
    mkdirSync(path.join(dist, 'assets'), { recursive: true })
    writeFileSync(path.join(dist, 'index.html'), '<h1>首页</h1>')
    writeFileSync(path.join(dist, 'assets/app.js'), 'console.log(123)')
    writeFileSync(path.join(dir, 'secret'), 'secret')
    symlinkSync(path.join(dir, 'secret'), path.join(dist, 'leak'))
    const home = await fetch(base + '/')
    expect(await home.text()).toContain('首页')
    expect(home.headers.get('cache-control')).toBe('no-cache')
    const asset = await fetch(base + '/assets/app.js?v=123')
    expect(asset.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(asset.headers.get('content-type')).toContain('javascript')
    expect(await asset.text()).toBe('console.log(123)')
    for (const pathname of [
      '/%2e%2e%2fsecret',
      '/assets/..%2F..%2Fsecret',
      '/leak',
      '/..%5Csecret',
    ]) {
      expect((await fetch(base + pathname)).status).toBe(403)
    }
    expect((await fetch(base + '/missing')).status).toBe(404)
    expect((await fetch(base + '/%zz')).status).toBe(400)
  })

  it('serves .woff2 and .woff font assets with font MIME types, nosniff, and immutable caching', async () => {
    const dist = path.join(dir, 'dist')
    mkdirSync(path.join(dist, 'assets'), { recursive: true })
    writeFileSync(path.join(dist, 'assets/lilita-one.woff2'), Buffer.from('wOF2'))
    writeFileSync(path.join(dist, 'assets/legacy.woff'), Buffer.from('wOFF'))
    const woff2 = await fetch(base + '/assets/lilita-one.woff2')
    expect(woff2.status).toBe(200)
    expect(woff2.headers.get('content-type')).toBe('font/woff2')
    expect(woff2.headers.get('x-content-type-options')).toBe('nosniff')
    expect(woff2.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    const woff = await fetch(base + '/assets/legacy.woff')
    expect(woff.status).toBe(200)
    expect(woff.headers.get('content-type')).toBe('font/woff')
    expect(woff.headers.get('x-content-type-options')).toBe('nosniff')
    expect(woff.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
  })
})

describe('session lifecycle', () => {
  const day = 86_400_000
  it('renews the 30 day TTL on use, rejects expired sessions, and purges on login', async () => {
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
    const a = await login()
    const b = await login()
    clock.mockReturnValue(now + 29 * day)
    await api('auth/me', 'GET', b.token)
    clock.mockReturnValue(now + 30 * day)
    await api('auth/me', 'GET', a.token, undefined, 401)
    await api('auth/me', 'GET', b.token)
    clock.mockReturnValue(now + 61 * day)
    await login(other)
    const db = new DatabaseSync(path.join(dir, 'data', 'game.sqlite'))
    try {
      expect(db.prepare('SELECT count(*) AS n FROM sessions').get()?.n).toBe(1)
    } finally {
      db.close()
    }
  })

  it('retains the latest ten logins for each phone even within a single millisecond', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.now())
    const separate = await login(other)
    const sessions = []
    for (let i = 0; i < 11; i++) sessions.push(await login())
    await api('auth/me', 'GET', sessions[0].token, undefined, 401)
    for (const session of [...sessions.slice(1), separate])
      await api('auth/me', 'GET', session.token)
  })

  it('upgrades existing sessions from last_seen_at and strips unknown legacy save fields', async () => {
    const { token } = await login()
    await stop()
    const db = new DatabaseSync(path.join(dir, 'data', 'game.sqlite'))
    db.exec(`DROP INDEX session_expiry;
      ALTER TABLE sessions DROP COLUMN expires_at;
      ALTER TABLE save_slots DROP COLUMN revision;
      ALTER TABLE save_slots DROP COLUMN deleted_revision;`)
    const original = snapshot(1)
    db.prepare('INSERT INTO save_slots VALUES(?,?,?,?)').run(
      phone,
      1,
      JSON.stringify({ ...original, levelName: other, extra: phone }),
      123,
    )
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run('a'.repeat(64), phone, 0, 0)
    db.close()
    await start()
    await api('auth/me', 'GET', 'a'.repeat(64), undefined, 401)
    const saves = await api('saves', 'GET', token)
    expect(saves.slots[1]).toEqual(original)
    expect(saves.revisions).toEqual({ 1: 1 })
    const migrated = new DatabaseSync(path.join(dir, 'data', 'game.sqlite'))
    try {
      const row = migrated.prepare('SELECT payload_json FROM save_slots').get()
      expect(JSON.parse(String(row?.payload_json))).toEqual(original)
    } finally {
      migrated.close()
    }
  })
})

describe('revision and snapshot boundaries', () => {
  it('fences delayed uploads across delete, restart, clock rollback and deliberate reuse', async () => {
    const { token } = await login()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(3000)
    const first = await api('saves/1', 'PUT', token, { snapshot: snapshot(1), revision: 0 })
    clock.mockReturnValue(1000)
    await api('saves/1', 'DELETE', token, { revision: first.revision })
    await stop()
    await start()
    const stale = { snapshot: snapshot(1, 999), revision: first.revision }
    await api('saves/1', 'PUT', token, stale, 409)
    await api('saves/1', 'PUT', token, stale.snapshot, 409)
    await api('saves/1', 'PUT', token, { ...stale, revision: -1 }, 400)
    expect(await api('saves', 'GET', token)).toMatchObject({
      activeSlotId: null,
      slots: { 1: null },
      revisions: { 1: 2 },
      deletedRevisions: { 1: 2 },
      bestScore: 120,
    })
    await api('saves/1', 'PUT', token, { snapshot: snapshot(1, 200), revision: 2 })
    await api('saves/1', 'PUT', token, stale, 409)
    await api('saves/1', 'DELETE', token, { revision: 1 }, 409)
    expect(await api('saves', 'GET', token)).toMatchObject({
      slots: { 1: { score: 200 } },
      revisions: { 1: 3 },
      deletedRevisions: { 1: 2 },
    })
  })

  it('returns only canonical nested fields and accepts the exact inclusive score/level bounds', async () => {
    const { token } = await login()
    const clean = snapshot(1, 1_000_000_000, 9999)
    const dirty = structuredClone(clean)
    dirty.levelName = phone
    for (const object of [dirty, dirty.hook, dirty.hook.origin, dirty.items[0], dirty.upgrades])
      Object.assign(object, { secret: other })
    const res = await api('saves/1', 'PUT', token, { snapshot: dirty })
    expect(res.bestScore).toBe(10_000_000)
    expect((await login()).slots[1]).toEqual({
      ...clean,
      savedAt: res.savedAt,
      levelName: '无尽深井',
    })
    await api('saves/2', 'PUT', token, snapshot(2, 0, 1))
    await api('leaderboard/submit', 'POST', token, { score: 1, level: 1, earned: 10_000_001 }, 400)
    const db = openDatabase(':memory:')
    try {
      db.login(phone)
      expect(() => db.put(phone, { ...clean, earned: 1_000_000_001 }, true)).toThrow(RangeError)
      expect(() => db.submit(phone, 0, 10000)).toThrow(RangeError)
      expect(() => db.submit(phone, 10_000_001, 1)).toThrow(RangeError)
      expect(db.profile(phone).bestScore).toBe(0)
    } finally {
      db.close()
    }
  })
})

describe('proxy write limits', () => {
  it('keeps distinct real IP buckets behind a loopback HTTP proxy', async () => {
    await stop()
    await start(1)
    const loginVia = async (headers: Record<string, string>) => {
      const response = await fetch(base + '/api/auth/login', {
        method: 'POST',
        headers,
        body: JSON.stringify({ phone }),
      })
      await response.text()
      return response.status
    }
    expect(await loginVia({ 'X-Real-IP': '192.0.2.1' })).toBe(200)
    expect(await loginVia({ 'X-Real-IP': '192.0.2.2' })).toBe(200)
    expect(await loginVia({ 'X-Forwarded-For': '192.0.2.1, 127.0.0.1' })).toBe(429)
    expect(await loginVia({ 'X-Real-IP': '192.0.2.3', 'X-Forwarded-For': '192.0.2.1' })).toBe(200)
  })

  it('only trusts private bridge peers when enabled', () => {
    const hit = (peer: string, ip: string) =>
      limit({ socket: { remoteAddress: peer }, headers: { 'x-real-ip': ip } } as unknown as IncomingMessage)
    const limit = writeLimiter(1)
    try {
      vi.stubEnv('TRUST_PROXY', '0')
      hit('172.18.0.1', '192.0.2.1')
      expect(() => hit('172.18.0.1', '192.0.2.2')).toThrow('操作过于频繁')
      vi.stubEnv('TRUST_PROXY', '1')
      hit('172.18.0.1', '192.0.2.1')
      hit('172.18.0.1', '192.0.2.2')
      expect(() => hit('::ffff:172.18.0.1', '192.0.2.1')).toThrow('操作过于频繁')
      hit('172.32.0.1', '192.0.2.1')
      expect(() => hit('172.32.0.1', '192.0.2.2')).toThrow('操作过于频繁')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('ignores untrusted headers, evicts the oldest of 10000 IPs and resets on expiry', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(0)
    const limit = writeLimiter(1)
    const hit = (ip: string, peer = '::ffff:127.0.0.1') =>
      limit({
        socket: { remoteAddress: peer },
        headers: { 'x-real-ip': ip },
      } as unknown as IncomingMessage)
    for (let i = 0; i < 10000; i++) hit('2001:db8::' + i.toString(16))
    expect(() => hit('2001:db8::0', '::1')).toThrow('操作过于频繁')
    hit('192.0.2.5')
    hit('2001:db8::0')
    expect(() => hit('2001:db8::2')).toThrow('操作过于频繁')
    hit('192.0.2.5', '203.0.113.1')
    expect(() => hit('192.0.2.6', '203.0.113.1')).toThrow('操作过于频繁')
    clock.mockReturnValue(60000)
    hit('192.0.2.5')
  })
})

describe('daily leaderboard', () => {
  const route = 'daily-leaderboard'
  const post = (token: string, score: number, level: number, maxCombo?: number) =>
    api(route + '/submit', 'POST', token, { day: getBeijingDayString(), score, level, maxCombo })

  it('rolls over at Beijing midnight, validates dates, and keeps both boards private', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-27T15:59:59Z'))
    const { token } = await login()
    expect(await post(token, 0, 1, 0)).toMatchObject({ day: '2026-12-27', rank: 1 })
    clock.mockReturnValue(Date.parse('2026-12-27T16:00:00Z'))
    expect(await api(route, 'GET', token)).toEqual({
      day: '2026-12-28',
      entries: [],
      myEntry: null,
      totalPlayers: 0,
    })
    expect((await api(route + '?day=2026-12-27')).totalPlayers).toBe(1)
    for (const day of [
      '',
      '2026-1-01',
      '2026-02-29',
      '2026-13-01',
      '2026-12-28x',
      '2026-12-28&day=bad',
    ])
      await api(route + '?day=' + day, 'GET', '', undefined, 400)
    for (const board of [route, 'leaderboard']) {
      const response = await fetch(base + '/api/' + board)
      expect(response.headers.get('cache-control')).toBe('no-store, private')
      await response.text()
    }
  })

  it('requires auth, today and bounded integers for every value', async () => {
    const { token } = await login()
    const day = getBeijingDayString()
    const good = { day, score: 1, level: 1, maxCombo: 0 }
    await api(route + '/submit', 'POST', '', good, 401)
    for (const patch of [
      { day: undefined },
      { day: day + 'T00:00:00Z' },
      { day: getBeijingDayString(Date.now() - 86400000) },
      { day: getBeijingDayString(Date.now() + 86400000) },
      { score: -1 },
      { score: 1e7 + 1 },
      { score: 1.2 },
      { score: '1' },
      { score: null },
      { level: 0 },
      { level: 1000 },
      { level: 2.1 },
      { level: true },
      { maxCombo: -1 },
      { maxCombo: 1000 },
      { maxCombo: 0.1 },
    ])
      await api(route + '/submit', 'POST', token, { ...good, ...patch }, 400)
    expect((await api(route)).totalPlayers).toBe(0)
    expect(await post(token, 1e7, 999, 999)).toEqual({
      ok: true,
      day,
      rank: 1,
      bestScore: 1e7,
      bestLevel: 999,
    })
    expect((await api('leaderboard')).totalPlayers).toBe(0)
    expect((await api('saves', 'GET', token)).revisions).toEqual({})
  })

  it.each([1, 8, 35])('returns reached level %i on submit and on both rank views', async (level) => {
    const { token } = await login()
    const best = { bestScore: 800, bestLevel: level, rank: 1 }
    expect(await post(token, 800, level)).toEqual({ ok: true, day: getBeijingDayString(), ...best })
    const board = await api(route, 'GET', token)
    expect(board.myEntry).toMatchObject(best)
    expect(board.entries).toMatchObject([{ ...best, isMe: true }])
  })

  it('keeps one best run and breaks ties by level then first achievement, ignoring combo', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.now())
    const a = await login(phone, '<甲>' + other)
    const b = await login(other)
    await post(a.token, 500, 8, 2)
    await post(b.token, 500, 8, 99)
    const before = await api(route)
    expect(before.myEntry).toBeNull()
    expect(before.entries.map((e: { isMe: boolean }) => e.isMe)).toEqual([false, false])
    expect(before.entries[0].nickname).toBe('甲139****2222')
    expect(await post(a.token, 499, 35, 999)).toMatchObject({ bestScore: 500, bestLevel: 8, rank: 1 })
    await post(a.token, 500, 8, 100)
    expect(await api(route)).toEqual(before)
    expect(await post(b.token, 500, 35)).toMatchObject({ bestLevel: 35, rank: 1 })
    expect(await post(a.token, 500, 35)).toMatchObject({ bestLevel: 35, rank: 2 })
    const board = await api(route, 'GET', a.token)
    expect(board.myEntry).toEqual({
      nickname: '甲139****2222',
      rank: 2,
      bestScore: 500,
      bestLevel: 35,
    })
    expect(board.entries).toEqual([
      {
        ...board.myEntry,
        rank: 1,
        nickname: '矿工 139****2222',
        updatedAt: expect.any(Number),
        isMe: false,
      },
      { ...board.myEntry, updatedAt: expect.any(Number), isMe: true },
    ])
    expect(board.entries[0].updatedAt).toBeLessThan(board.entries[1].updatedAt)
    expect(await post(a.token, 501, 1)).toMatchObject({ bestScore: 501, bestLevel: 1, rank: 1 })
    expect((await api(route, 'GET', a.token)).entries[0]).toMatchObject({
      bestScore: 501,
      bestLevel: 1,
      isMe: true,
    })
  })

  it('adds only daily_scores to a classic database and preserves sessions, profiles and saves', async () => {
    const { token } = await login(phone, '大力士华')
    await api('saves/1', 'PUT', token, snapshot(1))
    const saves = await api('saves', 'GET', token)
    const profile = await api('auth/me', 'GET', token)
    await stop()
    const file = path.join(dir, 'data', 'game.sqlite')
    const old = new DatabaseSync(file)
    const schema = "SELECT name, sql FROM sqlite_schema WHERE type='table' ORDER BY name"
    old.exec('DROP TABLE daily_scores')
    const classic = old.prepare(schema).all()
    old.close()
    expect(classic.map((row) => row.name)).toEqual(['save_slots', 'sessions', 'users'])
    await start()
    await post(token, 900, 35)
    expect(await api('auth/me', 'GET', token)).toEqual(profile)
    expect(await api('saves', 'GET', token)).toEqual(saves)
    const upgraded = new DatabaseSync(file)
    try {
      expect(upgraded.prepare(schema).all().filter((row) => row.name !== 'daily_scores')).toEqual(classic)
      expect(upgraded.prepare('PRAGMA table_info(daily_scores)').all().map((row) => row.name))
        .toEqual(['day', 'phone', 'best_score', 'best_level', 'updated_at'])
    } finally {
      upgraded.close()
    }
  })

  it('masks legacy names on reads and shares write limits with login', async () => {
    await stop()
    await start(2)
    const { token } = await login()
    await post(token, 320, 2, 1)
    await api(route + '/submit', 'POST', token, {}, 429)
    const db = new DatabaseSync(path.join(dir, 'data', 'game.sqlite'))
    try {
      db.prepare('UPDATE users SET nickname=? WHERE phone=?').run('旧' + other, phone)
    } finally {
      db.close()
    }
    const board = await api(route, 'GET', token)
    expect(board.entries[0].nickname).toBe('旧139****2222')
    expect(board.myEntry.nickname).toBe(board.entries[0].nickname)
    expect((await api('auth/me', 'GET', token)).nickname).toBe(board.myEntry.nickname)
  })

  it('keeps the personal rank outside the 50 visible entries', async () => {
    const { token } = await login()
    await post(token, 1, 1, 0)
    for (let i = 0; i < 50; i++) await post((await login(String(13500000000 + i))).token, 2, 1, 0)
    const board = await api(route, 'GET', token)
    expect(board.entries).toHaveLength(50)
    expect(board.totalPlayers).toBe(51)
    expect(board.myEntry.rank).toBe(51)
  })
})

it('round-trips pre-2.0 shop fixtures and new classic items, perks and fever through PUT', async () => {
  const { token } = await login()
  const s = createInitialState()
  startNewGame(s)
  s.biome = 'crystal_cavern'
  s.levelEvent = 'diamond_rush'
  s.perks = { combo_master: 2 }
  s.combo = 2
  s.maxCombo = 6
  s.feverMeter = 75
  s.feverRemaining = 3
  s.items = [
    makeItem('frozen_chest', 200, 300),
    makeItem('mimic_chest', 300, 400),
    makeItem('mythril', 400, 500),
  ]
  for (const snapshot of [...legacy, createSnapshotFromState(s, 3)]) {
    const id = snapshot.slotId as 1 | 2 | 3
    const { savedAt } = await api('saves/' + id, 'PUT', token, { snapshot })
    const saved = (await api('saves', 'GET', token)).slots[id]
    expect(saved).toEqual({ ...parseSnapshot(snapshot, id), savedAt })
    if (id === 3) expect(saved).toEqual({ ...snapshot, savedAt })
  }
})
