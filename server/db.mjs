import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { LEADERBOARD_MAX_SCORE, parseSnapshot, validRecord } from '../src/engine/snapshot.ts'

const SESSION_TTL = 30 * 24 * 60 * 60 * 1000

/** @param {string} phone */
export function maskPhone(phone) {
  // Preserve length so a long run of digits cannot bypass the nickname limit.
  return phone.slice(0, 3) + '*'.repeat(Math.max(4, phone.length - 7)) + phone.slice(-4)
}

/** @param {string} value */
export function sanitizeName(value) {
  return value
    .normalize('NFKC')
    .replace(/[\p{Cc}\p{Cf}<>]/gu, '')
    .trim()
    .replace(/\d{11,}/g, maskPhone)
}

// Legacy rows can predate nickname validation. Mask both the top list and personal rank.
/** @typedef {Record<string, import('node:sqlite').SQLOutputValue>} RankRow */
/** @param {RankRow | undefined} row @param {number} [rank] */
function publicRank(row, rank) {
  if (!row) return null
  return {
    rank: rank ?? Number(row.rank),
    nickname: sanitizeName(String(row.nickname)),
    bestScore: row.bestScore,
    bestLevel: row.bestLevel,
  }
}

/** @param {RankRow} row @param {number} index */
function publicEntry(row, index) {
  return { ...publicRank(row, index + 1), updatedAt: row.updatedAt, isMe: Boolean(row.isMe) }
}

/** @param {string} [dbPath] */
export function openDatabase(
  dbPath = process.env.DB_PATH || path.join(process.cwd(), 'data', 'gold-miner.sqlite'),
) {
  if (dbPath !== ':memory:') mkdirSync(path.dirname(dbPath), { recursive: true })
  const db = new DatabaseSync(dbPath)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      phone TEXT PRIMARY KEY, nickname TEXT NOT NULL,
      best_score INTEGER NOT NULL DEFAULT 0, best_level INTEGER NOT NULL DEFAULT 1,
      active_slot_id INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, phone TEXT NOT NULL REFERENCES users(phone) ON DELETE CASCADE,
      created_at INTEGER NOT NULL, last_seen_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS save_slots (
      phone TEXT NOT NULL REFERENCES users(phone) ON DELETE CASCADE,
      slot_id INTEGER NOT NULL CHECK(slot_id IN (1, 2, 3)),
      payload_json TEXT NOT NULL, saved_at INTEGER NOT NULL, PRIMARY KEY(phone, slot_id)
    );
    CREATE TABLE IF NOT EXISTS daily_scores (
      day TEXT NOT NULL,
      phone TEXT NOT NULL REFERENCES users(phone) ON DELETE CASCADE,
      best_score INTEGER NOT NULL,
      best_level INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (day, phone)
    );
    CREATE INDEX IF NOT EXISTS idx_daily_scores_best_run
      ON daily_scores (day, best_score DESC, best_level DESC, updated_at ASC);
    CREATE INDEX IF NOT EXISTS record_time ON users(updated_at) WHERE best_score>0;
    CREATE INDEX IF NOT EXISTS rankings ON users(best_score DESC, best_level DESC, updated_at ASC);
  `)

  /** @template T @param {() => T} operation */
  function transaction(operation) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const value = operation()
      db.exec('COMMIT')
      return value
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  // Run each migration under the same write lock, including first launch on an old volume.
  transaction(() => {
    if (
      !db
        .prepare('PRAGMA table_info(sessions)')
        .all()
        .some((c) => c.name === 'expires_at')
    ) {
      db.exec('ALTER TABLE sessions ADD COLUMN expires_at INTEGER NOT NULL DEFAULT 0')
      db.prepare('UPDATE sessions SET expires_at=last_seen_at+?').run(SESSION_TTL)
      db.exec(`DELETE FROM sessions WHERE rowid IN (
        SELECT id FROM (SELECT rowid AS id, ROW_NUMBER() OVER
          (PARTITION BY phone ORDER BY created_at DESC, rowid DESC) AS n FROM sessions)
        WHERE n>10)`)
    }
    db.exec(`CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires_at);
      CREATE INDEX IF NOT EXISTS session_creation ON sessions(phone,created_at);`)
    if (
      !db
        .prepare('PRAGMA table_info(save_slots)')
        .all()
        .some((c) => c.name === 'revision')
    ) {
      db.exec(`ALTER TABLE save_slots ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
        ALTER TABLE save_slots ADD COLUMN deleted_revision INTEGER NOT NULL DEFAULT 0;`)
      // Remove extra fields from previously accepted JSON, including nested fields.
      const rewrite = db.prepare('UPDATE save_slots SET payload_json=? WHERE rowid=?')
      for (const row of db
        .prepare('SELECT rowid, slot_id, payload_json FROM save_slots')
        .iterate()) {
        const clean = parseSnapshot(
          JSON.parse(String(row.payload_json)),
          /** @type {1|2|3} */ (row.slot_id),
        )
        if (clean) rewrite.run(JSON.stringify(clean), row.rowid)
      }
    }
  })

  const purge = db.prepare('DELETE FROM sessions WHERE expires_at<=?')
  let nextCleanup = 0

  /** @param {string} phone */
  function profile(phone) {
    const row = db
      .prepare('SELECT nickname, best_score, best_level FROM users WHERE phone=?')
      .get(phone)
    if (!row) throw new Error('Missing user')
    return {
      maskedPhone: maskPhone(phone),
      nickname: sanitizeName(String(row.nickname)),
      bestScore: Number(row.best_score),
      bestLevel: Number(row.best_level),
    }
  }

  /** @param {string} phone */
  function saves(phone) {
    const activeSlotId =
      db.prepare('SELECT active_slot_id FROM users WHERE phone=?').get(phone)?.active_slot_id ??
      null
    /** @type {Record<number, import('../src/engine/snapshot.ts').SaveSlotSnapshot | null>} */
    const slots = { 1: null, 2: null, 3: null }
    /** @type {Record<number, number>} */
    const revisions = {}
    /** @type {Record<number, number>} */
    const deletedRevisions = {}
    for (const row of db
      .prepare(
        'SELECT slot_id, payload_json, revision, deleted_revision FROM save_slots WHERE phone=?',
      )
      .all(phone)) {
      const id = /** @type {1|2|3} */ (row.slot_id)
      revisions[id] = Number(row.revision)
      if (row.deleted_revision) deletedRevisions[id] = Number(row.deleted_revision)
      if (row.revision !== row.deleted_revision)
        slots[id] = parseSnapshot(JSON.parse(String(row.payload_json)), id)
    }
    return { activeSlotId, slots, revisions, deletedRevisions }
  }

  // Both operations run inside BEGIN IMMEDIATE. A tombstone also fences delayed PUTs
  // after the slot has been reused. Keep the old NOT NULL payload column for upgrades.
  /** @param {string} phone @param {number} id @param {string | null} payload
   * @param {number} now @param {number} [expected] */
  function mutate(phone, id, payload, now, expected) {
    const row = db
      .prepare('SELECT revision FROM save_slots WHERE phone=? AND slot_id=?')
      .get(phone, id)
    const current = Number(row?.revision ?? 0)
    if (expected !== undefined && current !== expected) return null
    const revision = current + 1
    db.prepare(
      `INSERT INTO save_slots(phone,slot_id,payload_json,saved_at,revision,deleted_revision)
      VALUES(?,?,?,?,?,?) ON CONFLICT(phone,slot_id) DO UPDATE SET
      payload_json=excluded.payload_json,saved_at=excluded.saved_at,revision=excluded.revision,
      deleted_revision=MAX(save_slots.deleted_revision,excluded.deleted_revision)`,
    ).run(phone, id, payload ?? 'null', now, revision, payload === null ? revision : 0)
    return revision
  }

  // Keep first-achiever order even when two records arrive in one millisecond.
  // Non-improving autosaves and nickname edits never change this timestamp.
  /** @param {string} phone @param {number} score @param {number} level */
  function improve(phone, score, level) {
    if (!validRecord(score, level)) throw new RangeError('成绩无效')
    db.prepare(
      `UPDATE users SET best_score=MAX(best_score, ?), best_level=MAX(best_level, ?),
      updated_at=MAX(?, (SELECT COALESCE(MAX(updated_at),0)+1 FROM users WHERE best_score>0))
      WHERE phone=? AND (best_score < ? OR best_level < ?)`,
    ).run(score, level, Date.now(), phone, score, level)
    const { bestScore, bestLevel } = profile(phone)
    return { bestScore, bestLevel }
  }

  // rowid makes identical millisecond timestamps deterministic across both queries.
  /** @param {string} phone */
  function myEntry(phone) {
    const row = db
      .prepare(
        `SELECT u.nickname, u.best_score AS bestScore, u.best_level AS bestLevel,
      1 + (SELECT COUNT(*) FROM users p WHERE p.best_score > u.best_score OR
        (p.best_score = u.best_score AND p.best_level > u.best_level) OR
        (p.best_score = u.best_score AND p.best_level = u.best_level AND
          (p.updated_at, p.rowid) < (u.updated_at, u.rowid))) AS rank
      FROM users u WHERE u.phone=? AND u.best_score>0`,
      )
      .get(phone)
    return publicRank(row)
  }

  // Rank the whole day before filtering by phone, including players below the top 50.
  const dailyOrder = 'd.best_score DESC, d.best_level DESC, d.updated_at ASC, d.rowid ASC'
  const dailyMine = db.prepare(`
    SELECT rank, nickname, ranked.best_score AS bestScore, ranked.best_level AS bestLevel
    FROM (SELECT *, ROW_NUMBER() OVER (ORDER BY ${dailyOrder}) AS rank
          FROM daily_scores d WHERE day=?) AS ranked
    JOIN users USING(phone) WHERE phone=?`)
  const dailyTop = db.prepare(`
    SELECT nickname, d.best_score AS bestScore, d.best_level AS bestLevel,
      d.updated_at AS updatedAt, d.phone IS ? AS isMe
    FROM daily_scores d JOIN users USING(phone) WHERE d.day=?
    ORDER BY ${dailyOrder}
    LIMIT 50`)

  return {
    close: () => db.close(),
    healthy: () => db.prepare('SELECT 1 AS ok').get()?.ok === 1,
    profile,
    saves,
    /** @param {string} phone @param {string} [nickname] */
    login(phone, nickname) {
      return transaction(() => {
        const now = Date.now()
        const token = randomBytes(32).toString('hex')
        db.prepare(
          `INSERT INTO users(phone,nickname,created_at,updated_at) VALUES(?,?,?,?)
          ON CONFLICT(phone) DO UPDATE SET nickname=COALESCE(?,users.nickname)`,
        ).run(phone, nickname ?? '矿工 ' + maskPhone(phone), now, now, nickname ?? null)
        purge.run(now)
        db.prepare(
          `INSERT INTO sessions(token,phone,created_at,last_seen_at,expires_at)
          VALUES(?,?,?,?,?)`,
        ).run(token, phone, now, now, now + SESSION_TTL)
        db.prepare(
          `DELETE FROM sessions WHERE rowid IN (
          SELECT rowid FROM sessions WHERE phone=? ORDER BY created_at DESC,rowid DESC
          LIMIT -1 OFFSET 10)`,
        ).run(phone)
        return { token, user: profile(phone), ...saves(phone) }
      })
    },
    /** @param {string} token */
    authenticate(token) {
      if (!token) return null
      const now = Date.now()
      if (now >= nextCleanup) {
        purge.run(now)
        nextCleanup = now + 60 * 60 * 1000
      }
      const row = db
        .prepare(
          `UPDATE sessions SET last_seen_at=?,expires_at=?
          WHERE token=? AND expires_at>? RETURNING phone`,
        )
        .get(now, now + SESSION_TTL, token, now)
      return row ? String(row.phone) : null
    },
    /** @param {string} token */
    logout(token) {
      db.prepare('DELETE FROM sessions WHERE token=?').run(token)
    },
    /** @param {string} phone @param {string} nickname */
    rename(phone, nickname) {
      db.prepare('UPDATE users SET nickname=? WHERE phone=?').run(nickname, phone)
      return profile(phone)
    },
    /** @param {string} phone @param {import('../src/engine/snapshot.ts').SaveSlotSnapshot} snapshot
     * @param {boolean} activate @param {number} [expected] */
    put(phone, snapshot, activate, expected = 0) {
      const clean = parseSnapshot(snapshot, snapshot.slotId)
      if (!clean) throw new RangeError('存档无效')
      return transaction(() => {
        const { slotId, score, level } = clean
        const savedAt = Date.now()
        clean.savedAt = savedAt
        const revision = mutate(phone, slotId, JSON.stringify(clean), savedAt, expected)
        if (revision === null) return null
        if (activate)
          db.prepare('UPDATE users SET active_slot_id=? WHERE phone=?').run(slotId, phone)
        const best = improve(phone, Math.min(score, LEADERBOARD_MAX_SCORE), level)
        return { ok: true, slotId, savedAt, revision, ...best }
      })
    },
    /** @param {string} phone @param {number} slotId @param {number} [expected] */
    remove(phone, slotId, expected) {
      return transaction(() => {
        const revision = mutate(phone, slotId, null, Date.now(), expected)
        if (revision === null) return null
        db.prepare('UPDATE users SET active_slot_id=NULL WHERE phone=? AND active_slot_id=?').run(
          phone,
          slotId,
        )
        return { ok: true, revision }
      })
    },
    /** @param {string} phone @param {number} score @param {number} level */
    submit(phone, score, level) {
      const best = improve(phone, score, level)
      return { ok: true, ...best, rank: myEntry(phone)?.rank ?? null }
    },
    /** @param {string} day @param {string | null} phone */
    dailyLeaderboard(day, phone) {
      const entries = dailyTop.all(phone, day).map(publicEntry)
      const myEntry = phone ? publicRank(dailyMine.get(day, phone)) : null
      const totalPlayers = db
        .prepare('SELECT COUNT(*) AS total FROM daily_scores WHERE day=?')
        .get(day)?.total
      return { day, entries, myEntry, totalPlayers }
    },
    /** @param {string} day @param {string} phone @param {number} score
     * @param {number} level */
    submitDaily(day, phone, score, level) {
      return transaction(() => {
        // Serialize same-millisecond improvements without moving an unchanged record.
        db.prepare(
          `INSERT INTO daily_scores(day,phone,best_score,best_level,updated_at)
          VALUES(?,?,?,?,MAX(?,(SELECT COALESCE(MAX(updated_at),0)+1 FROM daily_scores WHERE day=?)))
          ON CONFLICT(day,phone) DO UPDATE SET
            best_score=excluded.best_score, best_level=excluded.best_level,
            updated_at=excluded.updated_at
          WHERE (excluded.best_score,excluded.best_level) > (best_score,best_level)`,
        ).run(day, phone, score, level, Date.now(), day)
        const mine = dailyMine.get(day, phone)
        if (!mine) throw new Error('Missing daily score')
        const { bestScore, bestLevel, rank } = mine
        return { ok: true, day, bestScore, bestLevel, rank }
      })
    },
    /** @param {string | null} phone */
    leaderboard(phone) {
      const entries = db
        .prepare(
          `SELECT nickname, best_score AS bestScore, best_level AS bestLevel,
        updated_at AS updatedAt, phone IS ? AS isMe FROM users WHERE best_score>0
        ORDER BY best_score DESC, best_level DESC, updated_at ASC, rowid ASC LIMIT 50`,
        )
        .all(phone)
        .map(publicEntry)
      const totalPlayers = db
        .prepare('SELECT COUNT(*) AS total FROM users WHERE best_score>0')
        .get()?.total
      return { entries, myEntry: phone ? myEntry(phone) : null, totalPlayers }
    },
  }
}
