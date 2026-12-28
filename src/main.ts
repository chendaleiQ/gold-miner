import './styles/main.css'
import { accountDialogs, accountMenu } from './accountMenu'
import { track } from './analytics'
import { CloudSync } from './api/cloud'
import { AUTH_KEY, readAuth } from './api/client'
import { CanvasRenderer } from './render/canvasRenderer'
import { SoundEngine } from './audio/soundEngine'
import {
  advanceFromShop,
  buyShopItem,
  createInitialState,
  enterShop,
  remapWorld,
  startNewGame,
  tickGame,
  togglePause,
} from './engine/gameState'
import { launchHook, useDynamite } from './engine/physics'
import { viewportWorld } from './config/world'
import type { ShopItemId, SlotId } from './types/game'
import {
  createSnapshotFromState,
  deleteSlot,
  findFirstEmptySlot,
  loadSaveStore,
  restoreStateFromSnapshot,
  saveToSlot,
  setActiveSlotId,
  syncActiveSlot,
} from './engine/saveSlots'
import {
  boostTags,
  preferredSlot,
  restartConfirmation,
  slotCards,
  titleActions,
  type MenuMode,
} from './saveMenu'

const currentWorld = () => viewportWorld(window.innerWidth, window.innerHeight)
const state = createInitialState(currentWorld())
const audio = new SoundEngine()
const byId = (id: string) => document.getElementById(id)!
const app = byId('app')
const icons = {
  audio: '<path d="M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 4q7 8 0 16"/>',
  mute: '<path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6m-6 0 6-6"/>',
  pause: '<path stroke-width="4" d="M8 5v14M16 5v14"/>',
  trophy: '<path d="M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7M12 15v5m-5 1h10"/>',
  time: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  play: '<path fill="currentColor" d="M6 4v16l13-8z"/>',
}
function icon(name: keyof typeof icons) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
}
const guide = `<p class="touch-guide">轻点矿场出钩 · 回收时点炸药丢弃物品</p>
<div class="guide">
  <div><kbd>空格</kbd><kbd>↓</kbd><span>放钩</span></div>
  <div><kbd>↑</kbd><kbd>E</kbd><span>炸药</span></div>
  <div><kbd>P</kbd><span>暂停</span></div>
  <div><kbd>M</kbd><span>静音</span></div>
</div>`
app.innerHTML = `
  <section id="game" data-world="${state.world.orientation}" class="title" aria-label="黄金矿工">
    <header id="hud">
      <div class="goal" aria-label="当前金额 / 目标金额"><strong id="amount"><span id="money"></span> / <span id="target"></span></strong>
        <div class="track"><div id="progress"></div></div>
      </div>
      <span id="level"></span>
      <strong id="clock">${icon('time')}<span id="seconds"></span></strong>
      <button class="square" data-action="pause" id="pause" aria-label="暂停游戏" title="暂停（P）">${icon('pause')}</button>
      <button class="square" data-action="sound" id="sound"></button>
    </header>
    <div class="stage">
      <canvas aria-label="矿场，轻点出钩"></canvas>
      <div id="goal-banner" role="status" hidden>🎉 已达标！继续淘金冲高分！</div>
      <div id="cover">
        <nav class="title-tools">
          <button class="account-pill" data-action="account"></button>
          <button data-action="board">🏆 排行榜</button>
        </nav>
        <div class="hero">
          <h1 data-title="黄金矿工">黄金矿工</h1>
          <p class="record">${icon('trophy')}最高纪录 <b id="record"></b></p>
          <div id="title-actions"></div>
        </div>
        <footer>${guide}<p class="desktop-guide">点击矿场放钩 · 回收时右键或点击炸药</p></footer>
      </div>
    </div>
    <div id="dock">
      <div id="hint" hidden>轻点矿场出钩</div>
      <div id="survey"><div><b>勘探奖 +$250</b><span id="samples"></span></div><span id="boosts"></span></div>
      <button data-action="bomb" id="bomb" title="销毁回收中的物品">💣 炸药 <b id="stock"></b></button>
    </div>
    <div id="overlay" aria-live="polite" hidden></div>
  </section>
  <dialog id="save-menu" aria-labelledby="save-title">
    <header><div class="save-heading"><h2 id="save-title"></h2>
      <button class="account-pill" data-action="account"></button></div><div id="save-note" role="status"></div></header>
    <div id="slot-list"></div>
    <div class="save-footer"><button data-action="close-saves">关闭</button></div>
  </dialog>
  ${accountDialogs}
  <div id="save-error" role="status" hidden>无法写入本机存档，进度可能丢失</div>`

const canvas = document.querySelector('canvas')!
const renderer = new CanvasRenderer(canvas, state.world)
const overlay = byId('overlay')
const game = byId('game')
const menu = byId('save-menu') as HTMLDialogElement
let menuMode: MenuMode = 'manage'
let pending = ''
let lastSave = 0
let lastPanel = ''
const restart = restartConfirmation((armed) => {
  const button = overlay.querySelector('[data-action="restart"]')
  if (!button) return
  button.textContent = armed ? '确认重开？' : '重新开始'
  button.classList.toggle('confirm', armed)
})
const cloud = new CloudSync(state, () => {
  lastPanel = ''
  pending = ''
  if (menu.open) {
    if (state.phase === 'title' && menuMode === 'checkpoint') menu.close()
    else renderSlots()
  }
  refresh()
})
const accounts = accountMenu(cloud)
let lastHud = ''
function showSound() {
  const button = byId('sound')
  button.innerHTML = icon(audio.muted ? 'mute' : 'audio')
  button.title = (audio.muted ? '开启' : '关闭') + '声音（M）'
  button.setAttribute('aria-label', button.title)
}
showSound()

function panel() {
  const s = state
  const button = (id: string, label: string, style = 'primary') =>
    `<button class="${style}" data-action="${id}">${label}</button>`
  switch (s.phase) {
    case 'levelIntro':
      return `<h2>第 ${s.level} 关 · ${s.levelName}</h2><p>本关赚取 <b>$${s.target - s.money}</b> 即可过关</p>`
    case 'paused':
      return `<h2>已暂停</h2><p>集齐金块、石头和钻石，额外获得 $250</p>${guide}
      <button class="account-pill" data-action="account"></button>
      <div class="sound-settings">
        <button data-action="bgm" aria-pressed="${audio.bgm}">背景音乐 <b>${audio.bgm ? '开' : '关'}</b></button>
        <button data-action="sfx" aria-pressed="${audio.sfx}">游戏音效 <b>${audio.sfx ? '开' : '关'}</b></button>
      </div>
      <div class="pause-actions">${button('pause', '继续采矿')}${button('saves', '存档管理', 'secondary')}
      ${button('restart', '重新开始', 'secondary')}${button('home', '回到首页', 'secondary')}</div>`
    case 'levelClear':
      return `<h2>第 ${s.level} 关完成！</h2>
      <p>当前金额 <b>$${s.money}</b>　剩余 ${Math.ceil(s.timeLeft)} 秒</p>${button('shop', '前往商店')}`
    case 'shop':
      return `<header class="shop-header"><h2>矿工商店</h2><b>余额 $${s.money}</b>
      <p>炸药可囤积，其他道具仅下一关有效</p></header>
      <div class="offers">${s.offers
        .map((o) => {
          const owned = o.id !== 'dynamite' && s.upgrades[o.id]
          return `<button data-buy="${o.id}" ${owned || s.money < o.price ? 'disabled' : ''}>
          <strong>${o.name}${o.id === 'dynamite' ? ' ×' + s.dynamiteCount : ''}</strong>
          <b>${owned ? '已购买' : (s.money < o.price ? '不足 ' : '购买 ') + '$' + o.price}</b><span>${o.description}</span></button>`
        })
        .join(
          '',
        )}</div><div class="shop-footer">${button('saves', '存档管理', 'secondary')}${button('next', '进入下一关')}</div>`
    case 'gameOver':
      return `<h2>本次采矿结束</h2>
      <p>第 ${s.level} 关 · ${s.timeLeft > 0 ? '矿物已采尽' : '时间到'}，还差 $${s.target - s.money}</p>
      <p>累计收入 <b>$${s.earned}</b>　采集 ${s.collected} 件</p>
      <p>最高纪录 <b>$${s.highScore.score}</b></p>${button('start', '再来一局')}${button('board', '查看全服榜', 'secondary')}${button('home', '回到首页', 'secondary')}`
    default:
      return ''
  }
}

function refresh() {
  const s = state
  audio.updateMusic(s.phase === 'playing' && !document.hidden && !pageHidden && !blurred)
  const banner = byId('goal-banner')
  const showBanner = (s.phase === 'playing' || s.phase === 'paused') && s.goalBannerLeft > 0
  if (banner.hidden === showBanner) banner.hidden = !showBanner
  const key = [s.phase, audio.bgm, audio.sfx, s.phase === 'shop' ? s.money : 0].join()
  if (lastPanel !== key) {
    restart.cancel()
    lastPanel = key
    game.className = s.phase
    byId('record').textContent = '$' + s.highScore.score
    if (s.phase === 'title') {
      const store = loadSaveStore()
      s.activeSlotId = store.activeSlotId
      byId('title-actions').innerHTML = titleActions(store, icon('play'))
    }
    const html = panel()
    overlay.hidden = !html
    const scroll = overlay.querySelector('.offers')?.scrollTop ?? 0
    overlay.innerHTML = html ? '<section class="panel">' + html + '</section>' : ''
    const offers = overlay.querySelector('.offers')
    if (offers) offers.scrollTop = scroll
    accounts.updateLabels()
    byId('pause').toggleAttribute('disabled', s.phase !== 'playing')
  }
  const second = Math.ceil(s.timeLeft)
  const canBomb =
    s.phase === 'playing' &&
    s.hook.state === 'retracting' &&
    !!s.hook.grabbedItem &&
    s.dynamiteCount > 0
  const boosts = boostTags(s.upgrades)
  const hint = s.phase === 'playing' && s.level === 1 && !s.hasLaunched
  const hudKey = [
    s.phase,
    s.money,
    s.target,
    s.level,
    second,
    s.dynamiteCount,
    canBomb,
    s.survey,
    boosts,
    hint,
  ].join()
  if (lastHud === hudKey) return
  lastHud = hudKey
  byId('amount').classList.toggle('compact', s.target >= 100000)
  byId('money').textContent = '$' + s.money
  byId('target').textContent = '$' + s.target
  byId('progress').style.width = Math.min(100, (100 * s.money) / (s.target || 1)) + '%'
  byId('hint').hidden = !hint
  byId('level').textContent = `第 ${s.level} 关`
  byId('seconds').textContent = second + '秒'
  byId('clock').classList.toggle('urgent', s.phase === 'playing' && second <= 10)
  byId('stock').textContent = '×' + s.dynamiteCount
  byId('bomb').toggleAttribute('disabled', !canBomb)
  byId('samples').innerHTML = ['金块', '石头', '钻石']
    .map((name, i) => `<i class="${s.survey & (1 << i) ? 'found' : ''}">${name}</i>`)
    .join('')
  byId('boosts').innerHTML = boosts
}

function saved(ok: boolean) {
  byId('save-error').hidden = ok
  if (!ok && menu.open) byId('save-note').textContent = '保存失败，请检查浏览器存储空间或权限'
  return ok
}

function autoSave(immediate = true) {
  lastSave = performance.now()
  const id = state.activeSlotId
  if (id && state.phase !== 'title' && readAuth()?.token !== cloud.auth?.token) return false
  const ok = saved(syncActiveSlot(state))
  if (id && ok && state.phase !== 'title') cloud.save(id, immediate)
  return ok
}

function showSlots(mode: MenuMode) {
  menuMode = mode
  pending = ''
  byId('save-title').textContent = mode === 'overwrite' ? '选择要覆盖的存档位' : '存档管理'
  renderSlots()
  menu.showModal()
  byId('slot-list').scrollTop = 0
}

function renderSlots(note = '') {
  byId('save-note').textContent = note
  byId('slot-list').innerHTML = slotCards(loadSaveStore(), menuMode, pending)
}

function newRun(slotId: SlotId | null) {
  if (!slotId) return showSlots('overwrite')
  menu.close()
  startNewGame(state)
  state.activeSlotId = slotId
  track('game_start')
  autoSave()
}

function loadRun(id: SlotId) {
  if (state.phase !== 'title' && !autoSave()) return
  const slot = loadSaveStore().slots[id]
  if (!slot) return renderSlots('存档已不存在')
  Object.assign(state, restoreStateFromSnapshot(slot, state.world, state.highScore))
  track('game_continue')
  saved(setActiveSlotId(id))
  menu.close()
  lastPanel = ''
}

function slotAction(op: string, id: SlotId) {
  const occupied = loadSaveStore().slots[id]
  const needsConfirm =
    op === 'delete' || op === 'new' || (op === 'save' && occupied && state.activeSlotId !== id)
  if (needsConfirm && pending !== op + id) {
    pending = op + id
    return renderSlots()
  }
  pending = ''
  if (op === 'load') return loadRun(id)
  if (op === 'new') return newRun(id)
  if (op === 'delete') {
    if (!saved(deleteSlot(id))) return
    cloud.save(id)
    const detached = state.activeSlotId === id && state.phase !== 'title'
    if (state.activeSlotId === id) state.activeSlotId = null
    if (state.phase === 'title') lastPanel = ''
    renderSlots(detached ? '当前进度已停止自动保存，可另存到空位' : '已删除存档 ' + id)
  } else if (op === 'save') {
    // A checkpoint is a copy. Only loading it switches the autosave destination.
    const bind = !state.activeSlotId || state.activeSlotId === id
    if (!saved(saveToSlot(createSnapshotFromState(state, id), undefined, bind))) return
    if (bind) state.activeSlotId = id
    cloud.save(id)
    renderSlots('已保存到存档 ' + id)
  }
}

function action(id: string) {
  if (id !== 'restart') restart.cancel()
  switch (id) {
    case 'account':
    case 'close-account':
    case 'logout':
    case 'board':
    case 'close-board':
      accounts.handle(id)
      break
    case 'start':
      newRun(findFirstEmptySlot())
      break
    case 'continue': {
      const slot = preferredSlot(loadSaveStore())
      if (slot) loadRun(slot.slotId)
      break
    }
    case 'saves':
      showSlots(state.phase === 'title' ? 'manage' : 'checkpoint')
      break
    case 'close-saves':
      menu.close()
      break
    case 'sound':
      audio.toggle()
      showSound()
      break
    case 'bgm':
    case 'sfx':
      audio.toggle(id)
      break
    case 'restart':
      if (state.phase === 'paused' && restart.confirm())
        newRun(state.activeSlotId ?? findFirstEmptySlot())
      break
    case 'pause':
      togglePause(state)
      if (state.phase === 'paused') autoSave()
      break
    case 'shop':
      enterShop(state)
      autoSave()
      break
    case 'next':
      advanceFromShop(state)
      autoSave()
      break
    case 'home':
      if (!autoSave() && state.phase !== 'gameOver') {
        const home = overlay.querySelector('button[data-action="home"]')!
        home.textContent = '放弃进度？'
        home.setAttribute('data-action', 'discard')
        return
      }
      state.phase = 'title'
      break
    case 'discard':
      state.phase = 'title'
      break
    case 'launch':
      launchHook(state)
      break
    case 'bomb':
      if (useDynamite(state)) autoSave()
      break
  }
  refresh()
}

// Touch WebViews may require activation before the later click event.
for (const event of ['pointerdown', 'touchstart']) {
  app.addEventListener(event, () => audio.unlock(), { capture: true, passive: true })
}
canvas.addEventListener('pointerdown', (e) => {
  if (!e.isPrimary || state.phase !== 'playing') return
  if (e.pointerType === 'mouse' && e.button === 2) {
    e.preventDefault()
    action('bomb')
  } else if (e.button === 0) {
    e.preventDefault()
    action('launch')
  }
})
app.addEventListener('pointerdown', (e) => {
  if ((e.target as Element).closest('button')) e.stopPropagation()
})
app.addEventListener('click', (e) => {
  const button = (e.target as Element).closest('button')
  if (!button) return
  e.stopPropagation()
  if (button.disabled) return
  button.blur()
  if (button.dataset.op) slotAction(button.dataset.op, Number(button.dataset.slot) as SlotId)
  if (button.dataset.buy && buyShopItem(state, button.dataset.buy as ShopItemId)) autoSave()
  if (button.dataset.action) action(button.dataset.action)
  refresh()
})
canvas.addEventListener('contextmenu', (e) => e.preventDefault())
window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || e.repeat)
    return
  if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return
  audio.unlock()
  const key = e.code
  if (['Space', 'ArrowDown', 'KeyS'].includes(key))
    action(
      state.phase === 'title' ? (preferredSlot(loadSaveStore()) ? 'continue' : 'start') : 'launch',
    )
  else if (['ArrowUp', 'KeyW', 'KeyE'].includes(key)) action('bomb')
  else if (['KeyP', 'Escape'].includes(key)) action('pause')
  else if (key === 'KeyM') action('sound')
  else return
  e.preventDefault()
})
let blurred = false
let pageHidden = false
function autoPause() {
  restart.cancel()
  audio.updateMusic(false)
  if (state.phase === 'playing' || state.phase === 'levelIntro') action('pause')
  else if (state.phase !== 'title') autoSave()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) autoPause()
})
window.addEventListener('beforeunload', () => autoSave())
window.addEventListener('online', () => void cloud.refresh())
window.addEventListener('storage', (event) => {
  if ((event.key === AUTH_KEY || event.key === null) && readAuth()?.token !== cloud.auth?.token) {
    // Do not let an old tab save its in-memory run under a newly selected account.
    state.phase = 'title'
    location.reload()
  }
})
window.addEventListener('pagehide', () => {
  pageHidden = true
  autoPause()
})
window.addEventListener('pageshow', () => {
  pageHidden = false
})
window.addEventListener('blur', () => {
  blurred = true
  autoPause()
})
window.addEventListener('focus', () => {
  blurred = false
})
window.addEventListener('resize', () => {
  const world = currentWorld()
  if (world.orientation !== state.world.orientation) {
    remapWorld(state, world)
    game.dataset.world = world.orientation
  }
  renderer.resize(world)
})

function feedback(event: 'grab' | 'boom') {
  try {
    navigator.vibrate?.(event === 'grab' ? 12 : 32)
  } catch {
    // WebViews may expose vibration but disallow it.
  }
}

let last = performance.now()
function frame(now: number) {
  const dt = Math.min((now - last) / 1000, 0.05)
  last = now
  if (!document.hidden && !pageHidden && !blurred) {
    const previousBest = state.highScore.score
    const checkpoint = tickGame(state, dt)
    const finished = checkpoint && (state.phase === 'gameOver' || state.phase === 'levelClear')
    if (finished) track(state.phase === 'levelClear' ? 'level_clear' : 'game_over')
    if (finished || state.highScore.score > previousBest) cloud.submit()
    if (checkpoint || (state.phase === 'playing' && now - lastSave >= 2000)) autoSave(!!finished)
  }
  for (const sound of state.sounds) {
    audio.play(sound)
    if (sound === 'grab' || sound === 'boom') feedback(sound)
  }
  state.sounds.length = 0
  refresh()
  renderer.draw(state, dt)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

void cloud.refresh()
