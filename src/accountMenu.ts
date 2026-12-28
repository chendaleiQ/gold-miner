import { track } from './analytics'
import { ApiError, fetchDailyLeaderboard, fetchLeaderboard } from './api/client'
import type { CloudSync } from './api/cloud'

export const accountDialogs = `
  <dialog id="account" aria-labelledby="account-title">
    <header><h2 id="account-title"></h2><button type="button" data-action="close-account">关闭</button></header>
    <form novalidate>
      <label id="phone-field">手机号
        <input name="phone" type="tel" autocomplete="tel-national" inputmode="numeric" maxlength="11" placeholder="请输入 11 位手机号" />
      </label>
      <p id="phone-info"></p>
      <label>矿工昵称 <span id="optional">（选填）</span>
        <input name="nickname" autocomplete="nickname" maxlength="16" placeholder="最多 16 个字" />
      </label>
      <p class="privacy">仅用于多设备云存档与排行榜，榜单不公开手机号。<br>当前不验证短信，知道号码的人也可登录。</p>
      <p id="account-error" role="alert"></p>
      <button class="primary" type="submit"></button>
      <button type="button" data-action="logout">退出登录</button>
    </form>
  </dialog>
  <dialog id="leaderboard" aria-labelledby="board-title">
    <header><div><h2 id="board-title">排行榜</h2><small id="board-day"></small></div>
      <button data-action="close-board">关闭</button>
      <nav aria-label="选择排行榜">
        <button data-action="board">🏆 全服总榜</button>
        <button data-action="daily-board">📅 今日挑战榜</button>
      </nav>
    </header>
    <div id="ranks" aria-live="polite"></div>
    <div id="my-rank" class="save-footer"></div>
  </dialog>`

// Cached profiles can predate server-side nickname masking.
function displayName(value: string) {
  return value.normalize('NFKC').replace(/(\d{3})\d{4,}(\d{4})/g, '$1****$2')
}

// All menu instances share the same dialogs, including after a cloud session swap.
let boardRequest = 0
let accountRequest = 0

export function accountMenu(cloud: CloudSync, onLogin?: () => void) {
  const byId = (id: string) => document.getElementById(id)!
  const account = byId('account') as HTMLDialogElement
  const board = byId('leaderboard') as HTMLDialogElement
  const form = account.querySelector('form')!
  const phone = form.querySelector<HTMLInputElement>('[name="phone"]')!
  const nickname = form.querySelector<HTMLInputElement>('[name="nickname"]')!
  const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!
  const logout = form.querySelector<HTMLButtonElement>('[data-action="logout"]')!
  const error = byId('account-error')
  boardRequest++
  accountRequest++
  let dailyBoard = false

  function updateLabels() {
    const auth = cloud.auth
    for (const el of document.querySelectorAll<HTMLElement>('.account-pill')) {
      if (!auth) {
        el.textContent = '📱 登录云存档'
        continue
      }
      const name = document.createElement('span')
      name.textContent = displayName(auth.nickname)
      const status = document.createElement('small')
      status.className = cloud.offline ? 'offline' : 'sync-status'
      status.textContent = cloud.offline ? '待同步' : '云同步'
      el.replaceChildren('👤 ', name, status)
    }
  }

  function closeAccount() {
    accountRequest++
    if (account.open) account.close()
  }

  function closeBoard() {
    boardRequest++
    if (board.open) board.close()
  }

  function showAccount() {
    accountRequest++
    submit.disabled = logout.disabled = false
    const auth = cloud.auth
    form.reset()
    error.textContent = cloud.offline ? '还有进度待同步，同步成功后才能退出。' : ''
    byId('account-title').textContent = auth ? '我的账号' : '登录云存档'
    byId('phone-field').hidden = phone.disabled = !!auth
    byId('optional').hidden = !!auth
    byId('phone-info').hidden = logout.hidden = !auth
    byId('phone-info').textContent = displayName(auth?.maskedPhone ?? '')
    nickname.value = displayName(auth?.nickname ?? '')
    submit.textContent = auth ? '保存昵称' : '登录并同步'
    account.showModal()
  }

  form.onsubmit = async (event) => {
    event.preventDefault()
    if (submit.disabled) return
    const name = nickname.value.trim()
    if (!cloud.auth && !/^1[3-9]\d{9}$/.test(phone.value)) {
      error.textContent = '请输入正确的 11 位手机号'
      return phone.focus()
    }
    if (cloud.auth && !name) {
      error.textContent = '昵称不能为空'
      return nickname.focus()
    }
    submit.disabled = logout.disabled = true
    const request = ++accountRequest
    const isCurrent = () => request === accountRequest && account.open
    error.textContent = '正在保存…'
    try {
      const loggingIn = !cloud.auth
      if (cloud.auth) await cloud.rename(name)
      else await cloud.login(phone.value, name, isCurrent)
      if (!isCurrent() || (loggingIn && !cloud.auth)) return
      closeAccount()
      if (loggingIn) onLogin?.()
      if (board.open) void showBoard(dailyBoard)
    } catch (e) {
      if (!isCurrent()) return
      if (!cloud.auth && phone.disabled) showAccount()
      error.textContent = e instanceof ApiError ? e.message : '连接失败，请检查网络后重试'
    } finally {
      if (isCurrent()) submit.disabled = logout.disabled = false
    }
  }
  account.onclose = () => {
    if (account.open) return
    accountRequest++
    form.reset()
  }
  board.onclose = () => {
    if (!board.open) boardRequest++
  }

  async function showBoard(daily = false) {
    dailyBoard = daily
    byId('board-title').innerHTML = daily ? '<small>今日挑战榜 · 同种子无尽冲榜</small>' : '排行榜'
    const date = byId('board-day')
    date.textContent = ''
    for (const tab of board.querySelectorAll<HTMLButtonElement>('nav button'))
      tab.setAttribute('aria-pressed', String((tab.dataset.action === 'daily-board') === daily))
    const request = ++boardRequest
    const ranks = byId('ranks')
    const footer = byId('my-rank')
    ranks.textContent = '正在加载排行榜…'
    footer.innerHTML = cloud.auth
      ? '正在查询我的排名…'
      : '<button data-action="account">登录手机号上榜</button>'
    if (!board.open) {
      board.showModal()
      track('leaderboard_open')
    }
    ranks.scrollTop = 0
    try {
      if (!daily) await cloud.flush()
      if (request !== boardRequest || !board.open) return
      const data = daily
        ? await fetchDailyLeaderboard(undefined, cloud.auth?.token)
        : await fetchLeaderboard(cloud.auth?.token)
      if (request !== boardRequest || !board.open) return
      if ('day' in data) date.textContent = data.day + ' · 北京时间'
      ranks.textContent = data.entries.length ? '' : '还没有成绩，来挖第一块金子吧！'
      for (const entry of data.entries) {
        const row = document.createElement('div')
        row.className = entry.isMe ? 'rank mine' : 'rank'
        const medal = ['🥇', '🥈', '🥉'][entry.rank - 1]
        const fields = [
          medal ?? entry.rank,
          displayName(entry.nickname),
          daily ? `抵达第 ${entry.bestLevel} 关` : `第 ${entry.bestLevel} 关`,
          '$' + entry.bestScore,
        ]
        for (const text of fields) {
          const span = document.createElement('span')
          span.textContent = String(text)
          row.append(span)
        }
        if (daily) {
          const label = document.createElement('small')
          label.textContent = '最高分'
          row.lastElementChild!.prepend(label, document.createElement('br'))
        }
        if (entry.isMe) {
          const badge = document.createElement('strong')
          badge.textContent = '我'
          row.children[1].prepend(badge)
        }
        row.firstElementChild!.setAttribute('aria-label', '第 ' + entry.rank + ' 名')
        ranks.append(row)
      }
      const me = data.myEntry
      if (cloud.auth) {
        if (daily && me) {
          footer.replaceChildren(
            `我 · 第 ${me.rank} 名`,
            document.createElement('br'),
            `最高分 $${me.bestScore} · 抵达第 ${me.bestLevel} 关`,
          )
        } else {
          footer.textContent = me
            ? `我 · 第 ${me.rank} 名　最高 $${me.bestScore} · 第 ${me.bestLevel} 关`
            : '我 · 暂未上榜'
        }
      }
    } catch {
      if (request !== boardRequest || !board.open) return
      ranks.innerHTML = `<p>暂时无法加载排行榜</p><button data-action="${daily ? 'daily-board' : 'board'}">重试</button>`
      if (cloud.auth) footer.textContent = '我的排名暂不可用'
    }
  }

  return {
    dismiss() {
      closeAccount()
      closeBoard()
    },
    updateLabels,
    showBoard,
    handle(action: string) {
      switch (action) {
        case 'account':
          showAccount()
          break
        case 'close-account':
          closeAccount()
          break
        case 'logout': {
          const request = ++accountRequest
          const isCurrent = () => request === accountRequest && account.open
          error.textContent = '正在同步进度…'
          submit.disabled = logout.disabled = true
          void cloud
            .logout()
            .then(() => {
              if (isCurrent()) closeAccount()
            })
            .catch((e) => {
              if (!isCurrent()) return
              if (!cloud.auth) showAccount()
              error.textContent = e.message
            })
            .finally(() => {
              if (isCurrent()) submit.disabled = logout.disabled = false
            })
          break
        }
        case 'board':
        case 'daily-board':
          void showBoard(action === 'daily-board')
          break
        case 'close-board':
          closeBoard()
          break
      }
    },
  }
}
