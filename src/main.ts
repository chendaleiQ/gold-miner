import './styles/main.css'
import { CanvasRenderer } from './render/canvasRenderer'
import { SoundEngine } from './audio/soundEngine'
import {
  advanceFromShop,
  buyShopItem,
  createInitialState,
  enterShop,
  startNewGame,
  tickGame,
  togglePause,
} from './engine/gameState'
import { launchHook, useDynamite } from './engine/physics'
import { SHOP_ITEMS } from './config/items'
import type { ShopItemId } from './types/game'

const state = createInitialState()
const audio = new SoundEngine()
const byId = (id: string) => document.getElementById(id)!
const app = byId('app')
const icons = {
  audio: '<path d="M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 4q7 8 0 16"/>',
  mute: '<path d="M3 9h4l5-5v16l-5-5H3zM16 9l6 6m-6 0 6-6"/>',
  pause: '<path stroke-width="4" d="M8 5v14M16 5v14"/>',
  restart: '<path d="M4 11a8 8 0 1 1 2 7M4 4v7h7"/>',
  trophy: '<path d="M6 3h12v6a6 6 0 0 1-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7M12 15v5m-5 1h10"/>',
  bomb: '<circle cx="10" cy="14" r="8"/><path d="m15 8 3-3m-1-3 4 4M6 13q0-2 3-3"/>',
  time: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  play: '<path fill="currentColor" d="M6 4v16l13-8z"/>',
}
function icon(name: keyof typeof icons) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
}
const guide = `<div class="guide">
  <div><kbd>空格</kbd><kbd>↓</kbd><span>放钩</span></div>
  <div><kbd>↑</kbd><kbd>E</kbd><span>炸药</span></div>
  <div><kbd>P</kbd><span>暂停</span></div>
  <div><kbd>M</kbd><span>音效</span></div>
</div>`
app.innerHTML = `
  <section id="game" class="title" aria-label="黄金矿工">
    <header id="hud">
      <div><small>当前金额</small><strong id="money"></strong></div>
      <div><small>目标金额</small><strong id="target"></strong></div>
      <div><small>关卡</small><strong id="level"></strong></div>
      <div id="clock"><small>倒计时</small><strong>${icon('time')}<span id="seconds"></span></strong></div>
      <button data-action="bomb" id="bomb" title="回收物品时使用炸药（↑ / W / E）">${icon('bomb')}炸药 <b id="stock"></b></button>
      <button class="square" data-action="pause" id="pause" aria-label="暂停游戏" title="暂停（P）">${icon('pause')}</button>
      <button class="square" data-action="restart" id="restart" aria-label="重新开始" title="重新开始">${icon('restart')}</button>
      <button class="square" data-action="sound" id="sound"></button>
    </header>
    <div class="stage">
      <canvas width="960" height="640" aria-label="矿场，点击或按空格放钩，右键使用炸药"></canvas>
      <div id="cover">
        <div class="hero">
          <h1 data-title="黄金矿工">黄金矿工</h1>
          <p class="record">${icon('trophy')}最高纪录 <b id="record"></b></p>
          <button class="primary start" data-action="start">${icon('play')}开始采矿</button>
        </div>
        <footer>${guide}<p>点击矿场放钩 · 回收时右键或点击炸药</p></footer>
      </div>
      <div id="overlay" aria-live="polite" hidden></div>
    </div>
    <div id="survey"><div><b>勘探奖 +$250</b><span id="samples"></span></div><span id="boosts"></span></div>
  </section>`

const canvas = document.querySelector('canvas')!
const renderer = new CanvasRenderer(canvas)
const overlay = byId('overlay')
const game = byId('game')
let lastPanel = ''
let confirming = false
let lastHud = ''
function showSound() {
  const button = byId('sound')
  button.innerHTML = icon(audio.muted ? 'mute' : 'audio')
  button.title = (audio.muted ? '开启' : '关闭') + '音效（M）'
  button.setAttribute('aria-label', button.title)
}
showSound()

function panel() {
  const s = state
  const button = (id: string, label: string, style = 'primary') =>
    `<button class="${style}" data-action="${id}">${label}</button>`
  if (confirming)
    return `<h2>重新开始？</h2><p>本局进度会清空，最高纪录保留。</p>
    ${button('cancel', '返回游戏')}${button('start', '确认重开', 'secondary')}`
  switch (s.phase) {
    case 'levelIntro':
      return `<h2>第 ${s.level} 关 · ${s.levelName}</h2><p>本关赚取 <b>$${s.target - s.money}</b> 即可过关</p>`
    case 'paused':
      return `<h2>已暂停</h2><p>集齐金块、石头和钻石，额外获得 $250</p>${guide}
      ${button('pause', '继续采矿')}${button('restart', '重新开始', 'secondary')}`
    case 'levelClear':
      return `<h2>第 ${s.level} 关完成！</h2>
      <p>当前金额 <b>$${s.money}</b>　剩余 ${Math.ceil(s.timeLeft)} 秒</p>${button('shop', '前往商店')}`
    case 'shop':
      return `<h2>矿工商店</h2><p>余额 <b>$${s.money}</b>　除炸药外，道具仅下一关有效</p>
      <div class="offers">${s.offers
        .map((o) => {
          const owned = o.id !== 'dynamite' && s.upgrades[o.id]
          return `<button data-buy="${o.id}" ${owned || s.money < o.price ? 'disabled' : ''}>
          <strong>${o.name}${o.id === 'dynamite' ? ' ×' + s.dynamiteCount : ''}</strong>
          <b>${owned ? '已购买' : '$' + o.price}</b><span>${o.description}</span></button>`
        })
        .join('')}</div>${button('next', '进入下一关')}`
    case 'gameOver':
      return `<h2>本次采矿结束</h2>
      <p>第 ${s.level} 关 · ${s.timeLeft > 0 ? '矿物已采尽' : '时间到'}，还差 $${s.target - s.money}</p>
      <p>累计收入 <b>$${s.earned}</b>　采集 ${s.collected} 件</p>
      <p>最高纪录 <b>$${s.highScore.score}</b></p>${button('start', '再来一局')}${button('home', '回到首页', 'secondary')}`
    default:
      return ''
  }
}

function refresh() {
  const s = state
  const key = [s.phase, confirming, s.phase === 'shop' ? s.money : 0].join()
  if (lastPanel !== key) {
    lastPanel = key
    game.className = s.phase
    byId('record').textContent = '$' + s.highScore.score
    const html = panel()
    overlay.hidden = !html
    overlay.innerHTML = html ? '<section class="panel">' + html + '</section>' : ''
    byId('pause').toggleAttribute('disabled', s.phase !== 'playing' && s.phase !== 'paused')
    byId('restart').toggleAttribute('disabled', !['playing', 'paused'].includes(s.phase))
    if (html) overlay.scrollTop = 0
  }
  const second = Math.ceil(s.timeLeft)
  const canBomb = s.phase === 'playing' && !!s.hook.grabbedItem && s.dynamiteCount > 0
  const boosts = SHOP_ITEMS.filter((o) => o.id !== 'dynamite' && s.upgrades[o.id])
    .map((o) => o.name)
    .join(' · ')
  const hudKey = [s.money, s.target, s.level, second, s.dynamiteCount, canBomb, s.survey, boosts].join()
  if (lastHud === hudKey) return
  lastHud = hudKey
  byId('money').textContent = '$' + s.money
  byId('target').textContent = '$' + s.target
  byId('level').textContent = String(s.level).padStart(2, '0')
  byId('seconds').textContent = second + '秒'
  byId('clock').classList.toggle('urgent', second <= 10)
  byId('stock').textContent = '×' + s.dynamiteCount
  byId('bomb').toggleAttribute('disabled', !canBomb)
  byId('samples').innerHTML = ['金块', '石头', '钻石']
    .map((name, i) => `<i class="${s.survey & (1 << i) ? 'found' : ''}">${name}</i>`)
    .join('')
  byId('boosts').textContent = boosts || '集齐三种矿样领奖'
}

function action(id: string) {
  audio.unlock()
  switch (id) {
    case 'start':
      confirming = false
      startNewGame(state)
      break
    case 'sound':
      audio.toggle()
      showSound()
      break
    case 'restart':
      if (state.phase === 'playing') togglePause(state)
      confirming = true
      break
    case 'cancel':
      confirming = false
      break
    case 'pause':
      confirming = false
      togglePause(state)
      break
    case 'shop':
      enterShop(state)
      break
    case 'next':
      advanceFromShop(state)
      break
    case 'home':
      state.phase = 'title'
      break
    case 'launch':
      launchHook(state)
      break
    case 'bomb':
      useDynamite(state)
      break
  }
  refresh()
}

app.addEventListener('click', (e) => {
  const target = e.target as HTMLElement
  const button = target.closest('button')
  if (button) {
    button.blur()
    if (button.dataset.buy) buyShopItem(state, button.dataset.buy as ShopItemId)
    if (button.dataset.action) action(button.dataset.action)
    refresh()
  } else if (target === canvas) action('launch')
})
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault()
  action('bomb')
})
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
  if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return
  const key = e.code
  if (['Space', 'ArrowDown', 'KeyS'].includes(key)) action(state.phase === 'title' ? 'start' : 'launch')
  else if (['ArrowUp', 'KeyW', 'KeyE'].includes(key)) action('bomb')
  else if (['KeyP', 'Escape'].includes(key)) action(confirming ? 'cancel' : 'pause')
  else if (key === 'KeyM') action('sound')
  else return
  e.preventDefault()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.phase === 'playing') action('pause')
})
window.addEventListener('resize', () => renderer.resize())

let last = performance.now()
function frame(now: number) {
  const dt = Math.min((now - last) / 1000, 0.05)
  last = now
  tickGame(state, dt)
  for (const sound of state.sounds) audio.play(sound)
  state.sounds.length = 0
  refresh()
  renderer.draw(state, dt)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
