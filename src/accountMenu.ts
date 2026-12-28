import { track } from './analytics'
import { ApiError, fetchLeaderboard } from './api/client'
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
    <header><h2 id="board-title">全服高分榜</h2><button data-action="close-board">关闭</button></header>
    <div id="ranks" aria-live="polite"></div>
    <div id="my-rank" class="save-footer"></div>
  </dialog>`

export function accountMenu(cloud: CloudSync) {
  const byId = (id: string) => document.getElementById(id)!
  const account = byId('account') as HTMLDialogElement
  const board = byId('leaderboard') as HTMLDialogElement
  const form = account.querySelector('form')!
  const phone = form.querySelector<HTMLInputElement>('[name="phone"]')!
  const nickname = form.querySelector<HTMLInputElement>('[name="nickname"]')!
  const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!
  const logout = form.querySelector<HTMLButtonElement>('[data-action="logout"]')!
  const error = byId('account-error')
  let boardRequest = 0

  function updateLabels() {
    const auth = cloud.auth
    for (const el of document.querySelectorAll<HTMLElement>('.account-pill')) {
      if (!auth) {
        el.textContent = '📱 登录云存档'
        continue
      }
      const name = document.createElement('span')
      name.textContent = auth.nickname
      el.replaceChildren('👤 ', name, cloud.offline ? ' · 待同步' : ' · 云同步')
    }
  }

  function showAccount() {
    const auth = cloud.auth
    form.reset()
    error.textContent = cloud.offline ? '还有进度待同步，同步成功后才能退出。' : ''
    byId('account-title').textContent = auth ? '我的账号' : '登录云存档'
    byId('phone-field').hidden = phone.disabled = !!auth
    byId('optional').hidden = !!auth
    byId('phone-info').hidden = logout.hidden = !auth
    byId('phone-info').textContent = auth?.maskedPhone ?? ''
    nickname.value = auth?.nickname ?? ''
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
    error.textContent = '正在保存…'
    try {
      if (cloud.auth) await cloud.rename(name)
      else await cloud.login(phone.value, name)
      account.close()
      if (board.open) void showBoard()
    } catch (e) {
      if (!cloud.auth && phone.disabled) showAccount()
      error.textContent = e instanceof ApiError ? e.message : '连接失败，请检查网络后重试'
    } finally {
      submit.disabled = logout.disabled = false
    }
  }
  account.onclose = () => form.reset()

  async function showBoard() {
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
      await cloud.flush()
      const data = await fetchLeaderboard(cloud.auth?.token)
      if (request !== boardRequest || !board.open) return
      ranks.textContent = data.entries.length ? '' : '还没有成绩，来挖第一块金子吧！'
      for (const entry of data.entries) {
        const row = document.createElement('div')
        row.className = entry.isMe ? 'rank mine' : 'rank'
        const medal = ['🥇', '🥈', '🥉'][entry.rank - 1]
        const fields = [
          medal ?? entry.rank,
          entry.nickname,
          '第 ' + entry.bestLevel + ' 关',
          '$' + entry.bestScore,
        ]
        for (const text of fields) {
          const span = document.createElement('span')
          span.textContent = String(text)
          row.append(span)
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
      if (cloud.auth)
        footer.textContent = me ? `我 · 第 ${me.rank} 名　最高 $${me.bestScore}` : '我 · 暂未上榜'
    } catch {
      if (request !== boardRequest || !board.open) return
      ranks.innerHTML = '<p>暂时无法加载排行榜</p><button data-action="board">重试</button>'
      if (cloud.auth) footer.textContent = '我的排名暂不可用'
    }
  }

  return {
    updateLabels,
    handle(action: string) {
      switch (action) {
        case 'account':
          showAccount()
          break
        case 'close-account':
          account.close()
          break
        case 'logout':
          error.textContent = '正在同步进度…'
          submit.disabled = logout.disabled = true
          void cloud
            .logout()
            .then(() => account.close())
            .catch((e) => {
              if (!cloud.auth) showAccount()
              error.textContent = e.message
            })
            .finally(() => {
              submit.disabled = logout.disabled = false
            })
          break
        case 'board':
          void showBoard()
          break
        case 'close-board':
          board.close()
          break
      }
    },
  }
}
