import { showDialog } from './ui/position'
import { svgIcon } from './ui/icons'
import { track } from './analytics'
import { ApiError, fetchDailyLeaderboard, fetchLeaderboard } from './api/client'
import type { CloudSync } from './api/cloud'

export const accountDialogs = `
  <dialog class="game-dialog" id="account" aria-labelledby="account-title">
    <header class="dialog-head"><h2 id="account-title"></h2><button type="button" class="dialog-close" aria-label="关闭" data-action="close-account">${svgIcon('close')}</button></header>
    <form class="dialog-body account-form" novalidate>
      <label id="phone-field">手机号
        <input name="phone" type="password" autocomplete="tel-national" inputmode="numeric" maxlength="11" placeholder="请输入 11 位手机号" />
      </label>
      <p id="phone-info"></p>
      <label>矿工昵称 <span id="optional">（选填）</span>
        <input name="nickname" autocomplete="nickname" maxlength="16" placeholder="最多 16 个字" />
      </label>
      <p class="privacy">仅用于多设备云存档与排行榜，榜单不公开手机号。<br>当前不验证短信，知道号码的人也可登录。</p>
      <p id="account-error" role="alert"></p>
      <button class="primary btn-primary" type="submit"></button>
      <button type="button" class="btn-ghost" data-action="logout">退出登录</button>
    </form>
  </dialog>
  <dialog class="game-dialog" id="leaderboard" aria-labelledby="board-title">
    <header class="dialog-head"><div><h2 id="board-title">排行榜</h2><small id="board-day"></small></div>
      <button class="dialog-close" aria-label="关闭" data-action="close-board">${svgIcon('close')}</button>
      <nav class="lb-tabs" aria-label="选择排行榜">
        <button data-action="board">${svgIcon('trophy')} 全服总榜</button>
        <button data-action="daily-board">${svgIcon('clock')} 今日挑战榜</button>
      </nav>
    </header>
    <div id="ranks" class="ranks" aria-live="polite"></div>
    <div id="my-rank" class="save-footer dialog-foot" aria-live="polite"></div>
  </dialog>`

// Cached profiles can predate server-side nickname masking.
function displayName(value: string) {
  return value.normalize('NFKC').replace(/(\d{3})\d{4,}(\d{4})/g, '$1****$2')
}

const money = (score: number) => '$' + score.toLocaleString('en-US')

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
  let boardDay: string | undefined

  function updateLabels() {
    const auth = cloud.auth
    for (const el of document.querySelectorAll<HTMLElement>('.account-pill')) {
      if (!auth) {
        el.innerHTML = svgIcon('user') + ' 登录云存档'
        continue
      }
      const name = document.createElement('span')
      name.textContent = displayName(auth.nickname)
      const status = document.createElement('small')
      status.className = cloud.offline ? 'offline' : 'sync-status'
      status.textContent = cloud.offline ? '待同步' : '云同步'
      el.innerHTML = svgIcon('user')
      el.append(name, status)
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
    showDialog(account)
  }

  nickname.oninput = () => {
    if (/\d{11}/.test(nickname.value.normalize('NFKC'))) nickname.value = displayName(nickname.value)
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
      if (board.open) void showBoard(dailyBoard, dailyBoard ? boardDay : undefined)
    } catch (e) {
      if (!isCurrent()) return
      if (!cloud.auth && phone.disabled) showAccount()
      error.textContent = e instanceof ApiError ? displayName(e.message) : '连接失败，请检查网络后重试'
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

  async function showBoard(daily = false, day?: string): Promise<void> {
    const changed = !board.open || dailyBoard !== daily
    if (daily || !board.open) boardDay = day
    dailyBoard = daily
    byId('board-title').innerHTML = !daily ? '排行榜'
      : day ? '<small>每日挑战榜</small>' : '<small>今日挑战榜 · 同种子无尽冲榜</small>'
    const date = byId('board-day')
    date.textContent = ''
    for (const tab of board.querySelectorAll<HTMLButtonElement>('nav button')) {
      const dailyTab = tab.dataset.action === 'daily-board'
      tab.setAttribute('aria-pressed', String(dailyTab === daily))
      if (dailyTab) tab.innerHTML = svgIcon('clock') + (boardDay ? ' 当日挑战榜' : ' 今日挑战榜')
    }
    const request = ++boardRequest
    const ranks = byId('ranks')
    const footer = byId('my-rank')
    ranks.textContent = '正在加载排行榜…'
    const guest = '<button class="btn-primary" data-action="account">登录手机号上榜</button>'
    let token = cloud.auth?.token
    footer.innerHTML = token ? '正在查询我的排名…' : guest
    if (!board.open) {
      showDialog(board, day ? document.querySelector('#overlay [data-action="daily-result"]') : document.activeElement)
    }
    if (changed) track(daily ? 'daily_leaderboard_open' : 'leaderboard_open')
    ranks.scrollTop = 0
    try {
      if (!daily) await cloud.flush()
      if (request !== boardRequest || !board.open) return
      token = cloud.auth?.token
      if (!token) footer.innerHTML = guest
      const data = daily
        ? await fetchDailyLeaderboard(day, token)
        : await fetchLeaderboard(token)
      if (request !== boardRequest || !board.open) return
      if (cloud.auth?.token !== token) return showBoard(daily, day)
      if ('day' in data && typeof data.day === 'string')
        date.textContent = displayName(data.day) + ' · 北京时间'
      ranks.textContent = data.entries.length ? '' : '还没有成绩，来挖第一块金子吧！'
      for (const entry of data.entries) {
        const row = document.createElement('div')
        row.className = entry.isMe ? 'rank mine' : 'rank'
        const medal = (['medal1', 'medal2', 'medal3'] as const)[entry.rank - 1]
        const position = document.createElement('span')
        if (medal) position.innerHTML = svgIcon(medal, 'ui-icon-lg')
        else position.textContent = String(entry.rank)
        position.setAttribute('aria-label', `第 ${entry.rank} 名`)
        row.append(position)
        for (const text of [displayName(entry.nickname), `第 ${entry.bestLevel} 关`, money(entry.bestScore)]) {
          const span = document.createElement('span')
          span.textContent = text
          row.append(span)
        }
        if (entry.isMe) {
          const badge = document.createElement('strong')
          badge.textContent = '我'
          row.children[1].prepend(badge)
        }
        ranks.append(row)
      }
      const me = data.myEntry
      if (cloud.auth) {
        if (daily && me) {
          footer.replaceChildren(
            `我 · 第 ${me.rank} 名`,
            document.createElement('br'),
            `最高分 ${money(me.bestScore)} · 抵达第 ${me.bestLevel} 关`,
          )
        } else {
          footer.textContent = me
            ? `我 · 第 ${me.rank} 名　最高 ${money(me.bestScore)} · 第 ${me.bestLevel} 关`
            : '我 · 暂未上榜'
        }
      }
    } catch (error) {
      if (request !== boardRequest || !board.open) return
      if (token && error instanceof ApiError && error.status === 401) cloud.expireSession(token)
      ranks.innerHTML = `<p>暂时无法加载排行榜</p><button class="btn-secondary" data-action="${daily ? 'daily-board' : 'board'}">重试</button>`
      footer.innerHTML = cloud.auth ? '我的排名暂不可用' : guest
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
              error.textContent = displayName(String(e.message))
            })
            .finally(() => {
              if (isCurrent()) submit.disabled = logout.disabled = false
            })
          break
        }
        case 'board':
        case 'daily-board':
          void showBoard(action === 'daily-board', action === 'daily-board' && board.open ? boardDay : undefined)
          break
        case 'close-board':
          closeBoard()
          break
      }
    },
  }
}
