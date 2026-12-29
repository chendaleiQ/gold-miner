import './styles/main.css'
import { rememberScroll, showDialog } from './ui/position'
import { accountDialogs, accountMenu } from './accountMenu'
import { track } from './analytics'
import { CloudSync } from './api/cloud'
import { ApiError, AUTH_KEY, fetchLeaderboard, readAuth, submitDailyScore } from './api/client'
import { CanvasRenderer } from './render/canvasRenderer'
import { SoundEngine } from './audio/soundEngine'
import {
  advanceFromShop,
  buyShopItem,
  buyShopPerk,
  canRerollPerks,
  castUltimate,
  createInitialState,
  enterShop,
  getBeijingDayString,
  getPerkRerollCost,
  getShopRerollCost,
  ownsShopItem,
  pickPerk,
  pickRelic,
  remapWorld,
  rerollPerks,
  rerollShop,
  signContract,
  startDailyChallenge,
  startNewGame,
  tickGame,
  togglePause,
} from './engine/gameState'
import { BIOMES, LEVEL_EVENTS } from './config/biomes'
import { BOSSES, RELICS, RELIC_ORDER, isValidRelicId } from './config/bosses'
import { CONTRACTS } from './config/contracts'
import { dailyMiner } from './config/daily'
import { MINERS, ULTIMATES, isValidMinerId } from './config/miners'
import { SYNERGIES, activeSynergies, completesSynergy } from './config/synergies'
import { ACHIEVEMENTS, applyMetaDelta, isMinerUnlocked, loadMeta } from './engine/achievements'
import {
  escapeHtml,
  renderAchievementsModalHtml,
  renderMinerPickerHtml,
  renderSelectedMinerBarHtml,
  showAchievementToast,
  triggerShareCopy,
} from './metaMenu'
import {
  renderBuildDrawerHtml,
  renderPerkRerollHtml,
  renderShopPerkOfferHtml,
  renderShopRerollHtml,
  renderStatusPillsHtml,
} from './shopExtras'
import { PERKS } from './config/perks'
import { launchHook, tugMimic, useDynamite } from './engine/physics'
import { viewportWorld } from './config/world'
import {
  clearDailyResume,
  loadDailyResume,
  restoreDailyResume,
  saveDailyResume,
} from './engine/dailySave'
import {
  bossIcon, contractIcon, eventIcon, minerIcon, perkIcon, relicIcon, shopItemIcon,
  svgIcon, synergyIcon, ultimateIcon, type IconName,
} from './ui/icons'
import type { GamePhase, PerkId, ShopItemId, SlotId } from './types/game'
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
const phaseClass: Record<GamePhase, string> = {
  title: 'is-title',
  levelIntro: 'is-intro',
  playing: 'is-playing',
  paused: 'is-paused',
  levelClear: 'is-clear',
  relicPick: 'is-relic',
  perkPick: 'is-perk',
  shop: 'is-shop',
  gameOver: 'is-over',
  dailyComplete: 'is-daily-complete',
}
const closeButton = (action: string) =>
  `<button class="dialog-close" aria-label="关闭" data-action="${action}">${svgIcon('close')}</button>`

// Radix scopes the dark scales used by the UI and currentColor icons to .dark.
document.documentElement.classList.add('dark')
app.innerHTML = `
  <section id="game" data-world="${state.world.orientation}" data-biome="gold_valley" class="title is-title" aria-label="黄金矿工">
    <header id="hud">
      <div class="goal" aria-label="当前金额 / 目标金额">
        <strong id="amount"><span id="money"></span> / <span id="target"></span></strong>
        <div class="meters">
          <div class="track"><div id="progress"></div></div>
          <div id="fever" role="meter" aria-label="狂热能量" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div id="heat"></div>
          </div>
        </div>
      </div>
      <div class="hud-meta">
        <span id="level"></span>
        <strong id="clock">${svgIcon('clock')}<span id="seconds"></span></strong>
        <button class="icon-btn" data-action="pause" id="pause" aria-label="暂停游戏" title="暂停（P）">${svgIcon('pause')}</button>
        <button class="icon-btn" data-action="sound" id="sound"></button>
      </div>
    </header>
    <div id="mine-status"><span id="biome"></span><span id="combo" hidden></span></div>
    <div class="stage">
      <canvas aria-label="矿场，轻点出钩"></canvas>
      <div class="stage-hud">
        <div class="boss-bar" hidden></div>
        <div id="goal-banner" role="status" hidden>${svgIcon('check')} 已达标！继续淘金冲高分！</div>
      </div>
      <div id="tug" hidden>${svgIcon('chest')} 狂点矿场拔河！</div>
      <div id="cover">
        <nav class="title-tools">
          <button class="account-pill btn-ghost" data-action="account"></button>
          <button class="icon-btn" data-action="board" aria-label="排行榜" title="排行榜">${svgIcon('trophy')}</button>
          <button class="icon-btn" data-action="achievements" aria-label="矿工成就" title="成就">${svgIcon('crown')}</button>
        </nav>
        <div class="hero">
          <h1>黄金矿工</h1>
          <p class="record">${svgIcon('trophy')}最高纪录 <b id="record" class="num"></b></p>
          <div class="play-options">
            <div id="title-actions"></div>
            <section class="daily-card">
              <div class="daily-info">
                <strong id="daily-label">今日挑战</strong><br>
                <time id="today"></time>
                <span id="daily-miner"></span>
              </div>
              <div class="daily-actions">
                <button class="daily-start btn-secondary" data-action="daily"></button>
                <button class="icon-btn" data-action="daily-restart" aria-label="从第 1 关重开" title="从第 1 关重开" hidden>${svgIcon('restart')}</button>
              </div>
            </section>
            <div id="miners"></div>
          </div>
        </div>
      </div>
    </div>
    <div id="dock">
      <div class="dock-info">
        <div id="hint" hidden>轻点矿场出钩</div>
        <div id="survey"><div><b>勘探奖 +$250</b><span id="samples"></span></div></div>
        <span id="boosts"></span>
        <div class="synergy-strip" hidden></div>
      </div>
      <div class="dock-actions">
        <button class="btn-ultimate btn" data-action="ultimate" disabled>
          <span class="ultimate-fill"></span><span id="ultimate-label"></span>
        </button>
        <button class="btn-bomb btn" data-action="bomb" id="bomb" title="销毁回收中的物品（E）">
          ${svgIcon('dynamite')} 炸药 <b id="stock"></b>
        </button>
      </div>
    </div>
    <div id="overlay" aria-live="polite" hidden></div>
  </section>
  <dialog class="game-dialog" id="save-menu" aria-labelledby="save-title">
    <header class="dialog-head"><h2 id="save-title"></h2>${closeButton('close-saves')}</header>
    <div id="slot-list" class="dialog-body slot-list"></div>
    <footer class="dialog-foot"><div id="save-note" role="status"></div>
      <button class="account-pill btn-ghost" data-action="account"></button></footer>
  </dialog>
  <dialog class="game-dialog" id="miner-dialog" aria-labelledby="miner-title">
    <header class="dialog-head"><h2 id="miner-title">选择矿工</h2>${closeButton('close-miners')}</header>
    <div class="dialog-body"></div>
  </dialog>
  <dialog class="game-dialog" id="achievements" aria-labelledby="achievements-title">
    <header class="dialog-head"><h2 id="achievements-title">${svgIcon('crown')} 矿工成就</h2>${closeButton('close-achievements')}</header>
    <div class="dialog-body"></div>
  </dialog>
  ${accountDialogs}
  <div id="save-error" role="status" hidden>无法写入本机存档，进度可能丢失</div>`


const canvas = document.querySelector('canvas')!
const renderer = new CanvasRenderer(canvas, state.world)
const stage = app.querySelector<HTMLElement>('.stage')!

// Only size the displayed canvas. The renderer owns the high-DPI backing buffers.
function syncCanvasBox() {
  const { width, height } = state.world
  const scale = Math.min(stage.clientWidth / width, stage.clientHeight / height)
  canvas.style.width = `${(width * scale).toFixed(2)}px`
  canvas.style.height = `${(height * scale).toFixed(2)}px`
}

syncCanvasBox()
new ResizeObserver(syncCanvasBox).observe(stage)

const overlay = byId('overlay')
const game = byId('game')
const menu = byId('save-menu') as HTMLDialogElement
const minerDialog = byId('miner-dialog') as HTMLDialogElement
const goal = game.querySelector<HTMLElement>('.goal')!
const achievements = byId('achievements') as HTMLDialogElement
const bossBar = game.querySelector<HTMLElement>('.boss-bar')!
const synergyStrip = game.querySelector<HTMLElement>('.synergy-strip')!
const ultimate = game.querySelector<HTMLButtonElement>('.btn-ultimate')!
let meta = loadMeta()
let selectedMiner = meta.selectedMiner
let menuMode: MenuMode = 'manage'
let pending = ''
let lastSave = 0
let lastPanel = ''
let buildDrawerOpen = false
let beforeDrawer: ReturnType<typeof rememberScroll> | undefined
const restart = restartConfirmation((armed) => {
  const button = app.querySelector(
    state.phase === 'title' ? '[data-action="daily-restart"]' : '#overlay [data-action="restart"]',
  )
  if (!button) return
  if (state.phase === 'title') {
    const label = armed ? '确认重开？' : '从第 1 关重开'
    button.setAttribute('aria-label', label)
    button.setAttribute('title', label)
    button.innerHTML = svgIcon(armed ? 'check' : 'restart')
    byId('daily-label').textContent = armed ? label : '今日挑战'
  } else {
    const label = state.mode === 'daily' ? '重开今日挑战' : '重新开始'
    button.innerHTML = svgIcon(armed ? 'check' : 'restart') + (armed ? '确认重开？' : label)
  }
  button.classList.toggle('confirm', armed)
})
class GameCloud extends CloudSync {
  // Switching to the all-time tab normally flushes classic saves first.
  override flush() {
    return state.mode === 'daily' ? Promise.resolve({ ok: false }) : super.flush()
  }
}

function cloudChanged() {
  lastPanel = ''
  pending = ''
  if (menu.open) {
    if (state.phase === 'title' && menuMode === 'checkpoint') menu.close()
    else renderSlots()
  }
  refresh()
}
function afterLogin() {
  if (isDailyResult()) void postResult(true)
  else if (state.phase === 'gameOver') void loadClassicRank()
}
let cloud = new GameCloud(state, cloudChanged, resetAttempt)
// Construct on the title screen because CloudSync validates classic slot ownership on creation.
let dailySession: GameCloud | null = null
let accounts = accountMenu(cloud, afterLogin)
let lastHud = ''
function showSound() {
  const button = byId('sound')
  button.innerHTML = svgIcon(audio.muted ? 'soundOff' : 'soundOn')
  button.title = (audio.muted ? '开启' : '关闭') + '声音（M）'
  button.setAttribute('aria-label', button.title)
}
showSound()

function renderMinerBar() {
  const miners = byId('miners')
  miners.innerHTML = renderSelectedMinerBarHtml(selectedMiner, meta)
  miners.querySelector('button')!.classList.add('btn-ghost')
}

function renderCover(date: string) {
  const store = loadSaveStore()
  if (cloud.auth) dailySession ??= new GameCloud(state, cloudChanged, resetAttempt)
  else dailySession = null
  state.activeSlotId = store.activeSlotId
  meta = loadMeta()
  selectedMiner = meta.selectedMiner
  renderMinerBar()
  const resume = loadDailyResume(date)
  const miner = dailyMiner(date)
  byId('today').setAttribute('datetime', date)
  byId('today').textContent = date + ' · 北京时间'
  byId('daily-miner').innerHTML = minerIcon(miner) + ' ' + escapeHtml(MINERS[miner].name)
  const daily = app.querySelector<HTMLButtonElement>('.daily-start')!
  daily.dataset.action = resume ? 'daily-resume' : 'daily'
  daily.textContent = resume ? `继续第 ${resume.snapshot.level} 关` : '开始挑战'
  app.querySelector<HTMLButtonElement>('[data-action="daily-restart"]')!.hidden = !resume
  const actions = byId('title-actions')
  actions.innerHTML = titleActions(store)
  const slot = preferredSlot(store)
  for (const button of actions.querySelectorAll('button')) {
    button.classList.add(button.classList.contains('primary') ? 'btn-primary' : 'btn-secondary')
    if (!slot) continue
    if (button.dataset.action === 'continue') {
      button.title = `存档 ${slot.slotId} · $${slot.score}`
      button.innerHTML = svgIcon('play') + `继续 · 第 ${slot.level} 关`
    } else if (button.dataset.action === 'start') button.textContent = '新开一局'
    else if (button.dataset.action === 'saves') button.textContent = '存档'
  }
}

function mineLabel() {
  const { biome, levelEvent } = state
  const mine = BIOMES[biome ?? 'gold_valley']
  const badge =
    levelEvent === 'fever_fiesta' ? ' ×2.3' : levelEvent === 'black_market' ? ' · 商店半价' : ''
  const event =
    levelEvent === 'none' ? '' : `<b>${eventIcon(levelEvent)} ${escapeHtml(LEVEL_EVENTS[levelEvent])}${badge}</b>`
  return `${escapeHtml(mine.name)} ${event} <small>${escapeHtml(mine.traitLabel)}</small>`
}

function perkTags() {
  const pills = (Object.keys(PERKS) as PerkId[])
    .filter((id) => state.perks[id])
    .map((id) => `<span>${perkIcon(id)} ${escapeHtml(PERKS[id].name)} ×${escapeHtml(state.perks[id]!)}</span>`)
    .join('')
  return pills ? `<div class="perk-tags" aria-label="已选强化">${pills}</div>` : ''
}

function isDailyResult() {
  return state.mode === 'daily' && (state.phase === 'dailyComplete' || state.phase === 'gameOver')
}

// Replacing this object invalidates any response from a prior attempt.
let result = { pending: false, rank: 0, error: '' }
let lastRunBlasts = 0
let lastRunChests = 0
let lastBossesDefeated = 0
let lastContractsCleared = 0
let lastLevel = 0
let lastCombo = 0
let lastRunFevers = 0

// A restored save already contributed its counters. Only credit events after this point.
function markRunCounters() {
  lastRunBlasts = state.runBlasts
  lastRunChests = state.runChests
  lastBossesDefeated = state.bossesDefeatedCount
  lastContractsCleared = state.contractsClearedCount
  lastLevel = state.level
  lastCombo = state.maxCombo
  lastRunFevers = state.runFevers
}

function resetAttempt() {
  buildDrawerOpen = false
  result = { pending: false, rank: 0, error: '' }
  lastHud = ''
  markRunCounters()
  // Restoring a cloud save can establish a new local peak, never a cumulative gain.
  lastLevel = Math.min(lastLevel, meta.bestLevel)
  lastCombo = Math.min(lastCombo, meta.bestCombo)
  lastRunFevers = Math.min(lastRunFevers, meta.bestRunFevers)
}

const notices: [string, string][] = []
function showNextUnlock() {
  const notice = notices[0]
  if (!notice) return
  showAchievementToast(game, ...notice)
  setTimeout(() => {
    notices.shift()
    showNextUnlock()
  }, 3000)
}

function syncProgress() {
  const s = state
  if (s.phase === 'title') return
  const blasts = s.runBlasts - lastRunBlasts
  const chests = s.runChests - lastRunChests
  const bossesDefeated = s.bossesDefeatedCount - lastBossesDefeated
  const contractsCleared = s.contractsClearedCount - lastContractsCleared
  const synergiesAwakened = s.newlyAwakenedSynergies.length
  if (
    !blasts &&
    !chests &&
    !bossesDefeated &&
    !contractsCleared &&
    !synergiesAwakened &&
    s.level <= lastLevel &&
    s.maxCombo <= lastCombo &&
    s.runFevers <= lastRunFevers &&
    s.runBlasts <= meta.bestRunBlasts
  ) return
  const update = applyMetaDelta({
    blasts,
    chests,
    bossesDefeated,
    contractsCleared,
    synergiesAwakened,
    level: s.level,
    combo: s.maxCombo,
    runFevers: s.runFevers,
    runBlasts: s.runBlasts,
  })
  meta = update.meta
  // Bound analytics work even if a save contains an abnormal counter jump.
  for (let i = 0; i < Math.min(bossesDefeated, 4); i++) track('boss_defeat')
  for (let i = 0; i < Math.min(contractsCleared, 4); i++) track('contract_clear')
  markRunCounters()
  // The toast helper replaces its previous message, so queue simultaneous unlocks.
  const idle = !notices.length
  for (const id of s.newlyAwakenedSynergies) notices.push(['协同觉醒', SYNERGIES[id].name])
  s.newlyAwakenedSynergies.length = 0
  for (const id of update.newlyUnlockedAchievements) notices.push(['成就解锁', ACHIEVEMENTS[id].name])
  for (const id of update.newlyUnlockedMiners) notices.push(['新矿工解锁', MINERS[id].name])
  if (idle) showNextUnlock()
}

async function loadClassicRank() {
  const attempt = result
  const token = cloud.auth?.token
  if (!token) return
  attempt.pending = true
  try {
    const { ok } = await cloud.flush()
    if (result !== attempt || cloud.auth?.token !== token || !ok) return
    const { myEntry } = await fetchLeaderboard(token)
    if (result === attempt && cloud.auth?.token === token && state.phase === 'gameOver')
      attempt.rank = myEntry?.rank ?? 0
  } catch {
    // Offline results can still be shared without a rank.
  } finally {
    attempt.pending = false
    if (!attempt.rank && cloud.auth?.token === token) attempt.error = '暂未上榜或排名不可用'
  }
}

function shareResult(button: HTMLButtonElement) {
  const s = state
  if (s.phase !== 'gameOver' && !isDailyResult()) return
  const topPerks = (Object.keys(PERKS) as PerkId[])
    .filter((id) => s.perks[id])
    .map((id) => ({ name: PERKS[id].name, count: s.perks[id]! }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
  void triggerShareCopy({
    mode: s.mode,
    day: s.dailyDay,
    level: s.level,
    score: s.earned,
    rank: s.mode === 'daily' && s.dailyDay !== getBeijingDayString() ? 0 : result.rank,
    minerName: MINERS[s.minerId].name,
    synergyNames: activeSynergies(s.perks).map((id) => SYNERGIES[id].name),
    topPerks,
    relicNames: RELIC_ORDER.filter((id) => s.relics[id]).map((id) => RELICS[id].name),
    bossesDefeated: s.bossesDefeatedCount,
  }, button)
}

async function postResult(openBoard: boolean) {
  const { dailyDay: day, earned: score, level, maxCombo } = state
  const token = cloud.auth?.token
  const final = isDailyResult()
  if (state.mode !== 'daily' || !day || (!final && state.phase !== 'levelClear')) return
  if (day !== getBeijingDayString() || result.rank) {
    if (openBoard) void accounts.showBoard(true, day)
    return
  }
  if (!token) {
    if (openBoard) accounts.handle('account')
    return
  }
  // A slow checkpoint request must never block or overwrite the final submission.
  const attempt = result
  if (final) {
    if (attempt.pending) return
    attempt.pending = true
    attempt.error = ''
    refresh()
  }
  try {
    const reply = await submitDailyScore({ day, score, level, maxCombo }, token)
    if (cloud.auth?.token !== token || result !== attempt) return
    if (reply.ok !== true) throw new Error('提交失败')
    const validDay = reply.day === day && state.dailyDay === day && day === getBeijingDayString()
    const validRank = Number.isSafeInteger(reply.rank) && reply.rank > 0
    if (!final) {
      if (validDay && validRank) track('daily_checkpoint')
      return
    }
    if (!isDailyResult()) return
    if (!validDay) {
      attempt.error = '排名日期不符，请重试'
    } else if (!validRank) {
      attempt.error = '提交失败，请重试'
    } else {
      attempt.rank = reply.rank
      track('daily_submit')
    }
    if (openBoard) void accounts.showBoard(true, day)
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) cloud.expireSession(token)
    if (!final) return
    attempt.error =
      error instanceof ApiError && error.status === 401
        ? '登录已过期，请重新登录'
        : '提交失败，请重试'
  } finally {
    if (final) {
      attempt.pending = false
      if (result === attempt && isDailyResult()) refresh()
    }
  }
}

function contractCard() {
  if (state.activeContract)
    return `<div class="contract-card"><span class="contract-signed">${contractIcon(state.activeContract)} 已签署 · 下一关：${escapeHtml(CONTRACTS[state.activeContract].name)}</span></div>`
  if (!state.offeredContract) return ''
  const contract = CONTRACTS[state.offeredContract]
  return `<div class="contract-card">
    <strong>${contractIcon(state.offeredContract)} 黑市契约 · ${escapeHtml(contract.name)}</strong>
    <div class="contract-tags"><span class="contract-reward">${escapeHtml(contract.rewardTag)}</span>
      <span class="contract-risk">${escapeHtml(contract.riskTag)}</span></div>
    <button class="btn-secondary" data-action="sign-contract">签署契约</button>
  </div>`
}

function awakeningNames(id: PerkId) {
  return completesSynergy(state.perks, id).map((key) => SYNERGIES[key].name)
}

function shopPerkCard() {
  const offer = state.shopPerkOffer
  if (!offer) return ''
  const { id } = offer
  return renderShopPerkOfferHtml({
    ...offer,
    name: PERKS[id].name,
    icon: perkIcon(id),
    desc: PERKS[id].description,
    awakens: awakeningNames(id),
  }, state.money)
}

function panelButton(action: string, label: string, icon: IconName, style = 'btn-secondary') {
  return `<button class="${style}" data-action="${action}">${svgIcon(icon)}${label}</button>`
}

function buildDrawer() {
  const s = state
  return renderBuildDrawerHtml({
    open: buildDrawerOpen,
    synergies: activeSynergies(s.perks).map(id => ({
      icon: synergyIcon(id), name: SYNERGIES[id].name, desc: SYNERGIES[id].description,
    })),
    relics: RELIC_ORDER.filter(id => s.relics[id]).map(id => ({
      icon: relicIcon(id), name: RELICS[id].name, count: s.relics[id]!,
    })),
    perks: (Object.keys(PERKS) as PerkId[]).filter(id => s.perks[id]).map(id => ({
      icon: perkIcon(id), name: PERKS[id].name, count: s.perks[id]!,
    })),
  })
}

function shopPanel() {
  const s = state
  const featured = shopPerkCard() + contractCard()
  const offers = s.offers.map(o => {
    const owned = ownsShopItem(s, o.id)
    const price = owned ? '已购买' : (s.money < o.price ? '不足 ' : '购买 ') + '$' + o.price
    return `<button data-buy="${o.id}" ${owned || s.money < o.price ? 'disabled' : ''}>
      <strong>${shopItemIcon(o.id)} ${escapeHtml(o.name)}${o.id === 'dynamite' ? ' ×' + s.dynamiteCount : ''}</strong>
      <span>${escapeHtml(o.description)}</span><b>${price}</b></button>`
  }).join('')
  return `<header class="shop-header">
      <h2>矿工商店</h2><b class="wallet num">${svgIcon('gold')} $${s.money}</b>
      <div class="shop-tools">${renderShopRerollHtml(getShopRerollCost(s), s.money, s.shopRerolls)}</div>
    </header>
    <div class="shop-body">
      ${buildDrawer()}
      ${featured ? `<div class="shop-featured" aria-label="黑市">${featured}</div>` : ''}
      <small>${s.levelEvent === 'black_market' ? '<strong class="sale">商店半价 · </strong>' : ''}炸药可囤积，天赋本局有效，其他道具仅下关有效</small>
      <div class="offers">${offers}</div>
    </div>
    <footer class="shop-footer">
      ${s.mode === 'classic' ? panelButton('saves', '存档管理', 'save') : ''}
      ${panelButton('next', '出发下一关', 'play', 'btn-primary')}
    </footer>`
}

function pausePanel() {
  const classic = state.mode === 'classic'
  const soundSwitch = (id: 'bgm' | 'sfx', label: string) =>
    `<button class="btn" data-action="${id}" aria-pressed="${audio[id]}">${label} <b>${audio[id] ? '开' : '关'}</b></button>`
  return `<header><h2>${svgIcon('pause')} 已暂停</h2></header>
    <div class="pause-body">
      ${buildDrawer()}
      <div class="sound-settings">${soundSwitch('bgm', '背景音乐')}${soundSwitch('sfx', '游戏音效')}</div>
      ${classic ? '<button class="account-pill btn-ghost" data-action="account"></button>' : ''}
    </div>
    <footer class="pause-actions">
      ${panelButton('pause', '继续采矿', 'play', 'btn-primary')}
      ${classic ? panelButton('saves', '存档管理', 'save') : ''}
      ${panelButton('restart', classic ? '重新开始' : '重开今日挑战', 'restart')}
      ${panelButton('home', '回到首页', 'home', 'btn-ghost')}
    </footer>`
}

function resultPanel() {
  const s = state
  const daily = isDailyResult()
  const expired = daily && s.dailyDay !== getBeijingDayString()
  const rank = expired ? '本场已过提交时间'
    : result.pending ? (daily ? '正在提交…' : '正在查询排名…')
    : result.error || (result.rank ? `${daily ? '今日排名' : '全服排名'} · 第 ${result.rank} 名` : '')
  const board = expired ? '查看当日榜' : result.rank ? '查看今日榜' : cloud.auth ? '提交并查看今日榜' : '登录上今日榜'
  const synergies = activeSynergies(s.perks).map(id =>
    `<span>${synergyIcon(id)} ${escapeHtml(SYNERGIES[id].name)}</span>`)
  const relics = RELIC_ORDER.filter(id => s.relics[id]).map(id =>
    `<span>${relicIcon(id)} ${escapeHtml(RELICS[id].name)} ×${s.relics[id]}</span>`)
  return `<header class="result-hero${daily ? ' daily-result' : ''}">
      <h2>${svgIcon('trophy', 'ui-icon-lg')} ${daily ? '今日挑战结算' : '本次采矿结束'}</h2>
      <strong class="result-score num">$${s.earned.toLocaleString('en-US')}</strong>
      <b>第 ${s.level} 关 · 采集 ${s.collected} 件 · 最高 ${s.maxCombo} 连击</b>
      <div class="daily-rank" role="status">${escapeHtml(rank)}</div>
    </header>
    <div class="result-body">
      ${daily ? `<time>${escapeHtml(s.dailyDay!)} · 北京时间</time>`
        : `<p>${s.timeLeft > 0 ? '矿物已采尽' : '时间到'}，还差 $${s.target - s.money} · 最高纪录 <b>$${s.highScore.score}</b></p>`}
      <div class="build-chips"><span>${minerIcon(s.minerId)} ${escapeHtml(MINERS[s.minerId].name)}</span>
        ${synergies.join('')}${relics.join('')}</div>
      ${perkTags()}
    </div>
    <footer class="result-actions">
      ${panelButton(daily ? 'daily' : 'start', daily ? '再战今日挑战' : '再来一局', 'play', 'btn-primary')}
      ${panelButton('share', '复制战绩口令', 'share', 'btn btn-share')}
      ${daily ? `<button class="btn-secondary" data-action="daily-result" ${result.pending ? 'disabled' : ''}>${svgIcon('trophy')}${board}</button>`
        : panelButton('board', '查看全服榜', 'trophy')}
      ${panelButton('home', '回到首页', 'home', 'btn-ghost')}
    </footer>`
}

function panel() {
  const s = state
  switch (s.phase) {
    case 'levelIntro':
      return `<div class="intro-crest">${s.boss ? bossIcon(s.boss.kind) : eventIcon(s.levelEvent)}</div>
        <strong class="intro-mine">${mineLabel()}</strong><h2>第 ${s.level} 关 · ${escapeHtml(s.levelName)}</h2>
        ${s.boss ? `<span class="intro-boss">${escapeHtml(BOSSES[s.boss.kind].name)} · 赏金 $${s.boss.bounty}</span>` : ''}
        <p class="intro-target">${s.levelEvent === 'treasure_bonus' ? '无需达标，尽情挖宝！' : `本关赚取 <b>$${s.target - s.money}</b> 即可过关`}</p>`
    case 'paused':
      return pausePanel()
    case 'levelClear':
      return `<div class="intro-crest">${svgIcon('trophy')}</div><h2>第 ${s.level} 关完成！</h2>
        <p>当前金额 <b>$${s.money}</b>　剩余 ${Math.ceil(s.timeLeft)} 秒</p>
        ${panelButton('shop', '继续', 'chevron', 'btn-primary')}`
    case 'relicPick':
      return `<header><small>${svgIcon('trophy')} 击败 Boss</small><h2>挑选一件传说遗物</h2></header>
        <div class="relic-grid">${s.relicChoices.map(id => {
          const relic = RELICS[id]
          return `<button class="relic-card" data-relic="${id}">
            ${relicIcon(id)}<strong>${escapeHtml(relic.name)}</strong><b>×${(s.relics[id] ?? 0) + 1}</b>
            <small>${escapeHtml(relic.description)}</small></button>`
        }).join('')}</div>`
    case 'perkPick':
      return `<header><small>过关奖励 · 余额 $${s.money}</small><h2>${s.perkChoices.length} 选 1 矿工强化</h2></header>
        <div class="perk-list">${s.perkChoices.map(id => {
          const current = s.perks[id] ?? 0
          const names = awakeningNames(id).join('、')
          return `<button class="perk-card${names ? ' will-awaken' : ''}" data-perk="${id}">
            ${perkIcon(id)}<strong>${escapeHtml(PERKS[id].name)}</strong><b>Lv.${current} → Lv.${current + 1}</b>
            <small>${escapeHtml(PERKS[id].description)}</small>
            ${names ? `<span class="awaken-tag">${svgIcon('bolt')} 即将觉醒：${escapeHtml(names)}</span>` : ''}</button>`
        }).join('')}</div>
        <footer class="perk-footer">${renderPerkRerollHtml(getPerkRerollCost(s), s.money, s.perkRerolls, canRerollPerks(s))}</footer>`
    case 'shop':
      return shopPanel()
    case 'gameOver':
    case 'dailyComplete':
      return resultPanel()
    default:
      return ''
  }
}


function refresh() {
  syncProgress()
  const s = state
  audio.updateMusic(
    s.phase === 'playing' && !document.hidden && !pageHidden && !blurred,
    s.feverRemaining > 0,
  )
  const biome = s.biome ?? 'gold_valley'
  if (game.dataset.biome !== biome) game.dataset.biome = biome
  const banner = byId('goal-banner')
  const showBanner = (s.phase === 'playing' || s.phase === 'paused') && s.goalBannerLeft > 0
  if (banner.hidden === showBanner) banner.hidden = !showBanner
  const date = s.phase === 'title' || isDailyResult() ? getBeijingDayString() : ''
  const key = [
    s.phase,
    audio.bgm,
    audio.sfx,
    s.phase === 'shop' || s.phase === 'perkPick' ? s.money : 0,
    s.shopRerolls,
    s.perkRerolls,
    s.shopPerkOffer?.id,
    s.shopPerkOffer?.bought,
    s.shopPerkOffer?.price,
    s.comboShieldCharges,
    s.bountyVoucherActive,
    s.jammerActive,
    s.activeContract,
    date,
    result.pending,
    result.rank,
    result.error,
  ].join()
  if (lastPanel !== key) {
    restart.cancel()
    lastPanel = key
    const samePhase = game.classList.contains(phaseClass[s.phase])
    if (!samePhase) {
      buildDrawerOpen = false
      beforeDrawer = undefined
    }
    game.className = s.phase + ' ' + phaseClass[s.phase]
    byId('record').textContent = '$' + s.highScore.score
    if (s.phase === 'title') renderCover(date)
    const mineStatus = byId('mine-status')
    mineStatus.querySelector('.status-pills')?.remove()
    mineStatus.insertAdjacentHTML('beforeend', renderStatusPillsHtml(s))
    const html = panel()
    overlay.hidden = !html
    byId('hud').inert = mineStatus.inert = byId('dock').inert = !!html && s.phase !== 'levelIntro'
    const body = '.shop-body, .pause-body, .result-body'
    const previous = samePhase && overlay.querySelector(body)
    const restore = previous && rememberScroll(previous)
    overlay.innerHTML = html ? '<section class="panel">' + html + '</section>' : ''
    // The shared drawer renders its toggle first. In the shop it stays above the scroll area.
    const toggle = overlay.querySelector('.build-drawer-toggle')
    if (toggle) overlay.querySelector('.shop-tools')?.append(toggle)
    for (const button of overlay.querySelectorAll('.build-drawer-toggle, .shop-reroll-btn, .perk-reroll-btn, .shop-perk-buy'))
      button.classList.add('btn-secondary')
    const nextBody = overlay.querySelector(body)
    if (nextBody && restore) restore(nextBody)
    accounts.updateLabels()
    byId('pause').toggleAttribute('disabled', s.phase !== 'playing')
  }
  const second = Math.ceil(s.timeLeft)
  const grabbed = s.phase === 'playing' && s.hook.state === 'retracting' ? s.hook.grabbedItem : null
  const canBomb = !!grabbed && s.dynamiteCount > 0
  const boosts = boostTags(s.upgrades)
  const hint = s.phase === 'playing' && s.level === 1 && !s.hasLaunched
  const tug = grabbed?.kind === 'mimic_chest'
  const fever = s.feverRemaining > 0
  const heat = Math.round(fever ? (s.feverRemaining * 100) / s.feverDuration : s.feverMeter)
  const charge = Math.floor(s.ultimateCharge)
  const countdown = Math.ceil(s.ultimateRemaining)
  const boss = s.boss
  const hudKey = [
    s.minerId,
    charge,
    countdown,
    boss?.kind,
    boss?.hp,
    boss?.maxHp,
    boss?.bounty,
    s.activeContract,
    s.mode,
    s.biome,
    s.levelEvent,
    s.combo,
    tug,
    fever,
    heat,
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
  bossBar.hidden = !boss
  if (boss) {
    const def = BOSSES[boss.kind]
    bossBar.innerHTML = `<strong>${bossIcon(boss.kind)} ${escapeHtml(def.name)}</strong>
      <div class="track"><div class="boss-bar-fill" style="width:${100 * boss.hp / boss.maxHp}%"></div></div>
      <span class="boss-bar-pips" aria-label="生命 ${boss.hp}/${boss.maxHp}">${'<i class="filled"></i>'.repeat(boss.hp)}${'<i></i>'.repeat(boss.maxHp - boss.hp)}</span>
      <b>赏金 $${boss.bounty}</b>`
  }
  const badges = activeSynergies(s.perks).map((id) => {
    const synergy = SYNERGIES[id]
    return `<span class="synergy-badge" title="${escapeHtml(synergy.description)}">${synergyIcon(id)} ${escapeHtml(synergy.name)}</span>`
  })
  if (s.activeContract) {
    const contract = CONTRACTS[s.activeContract]
    badges.unshift(`<span class="contract-signed synergy-badge" title="${escapeHtml(contract.description)}">${contractIcon(s.activeContract)} ${escapeHtml(contract.name)}</span>`)
  }
  synergyStrip.hidden = !badges.length
  synergyStrip.innerHTML = badges.join('')
  const ready = charge >= 100 && !countdown
  const ultimateId = MINERS[s.minerId].ultimate
  const ability = ULTIMATES[ultimateId]
  ultimate.title = `${ability.name}（Q / Shift）· ${ability.description}`
  ultimate.disabled = !ready || s.phase !== 'playing'
  ultimate.classList.toggle('ready', ready)
  ultimate.querySelector<HTMLElement>('.ultimate-fill')!.style.width = charge + '%'
  const label = countdown ? `${ability.name} ${countdown}秒` : ready ? '释放大招' : `大招 ${charge}%`
  byId('ultimate-label').innerHTML = ultimateIcon(ultimateId) + ' ' + escapeHtml(label)
  goal.classList.toggle('met', s.money >= s.target)
  byId('amount').classList.toggle('compact', s.target >= 100000 || s.money >= 100000)
  byId('money').textContent = '$' + s.money
  byId('target').textContent = '$' + s.target
  byId('progress').style.width = Math.min(100, (100 * s.money) / (s.target || 1)) + '%'
  byId('hint').hidden = !hint
  byId('level').textContent = `${s.mode === 'daily' ? '今日 ' : ''}Lv.${s.level}`
  byId('biome').innerHTML = mineLabel()
  byId('combo').hidden = s.combo < 2
  byId('combo').innerHTML = `${svgIcon('flame')} ${s.combo}连击`
  byId('tug').hidden = !tug
  byId('fever').classList.toggle('active', fever)
  byId('fever').setAttribute('aria-valuenow', String(heat))
  byId('heat').style.width = heat + '%'
  byId('seconds').textContent = second + '秒'
  byId('clock').classList.toggle('urgent', s.phase === 'playing' && second <= 10)
  byId('stock').textContent = '×' + s.dynamiteCount
  byId('bomb').toggleAttribute('disabled', !canBomb)
  byId('samples').innerHTML = ['金块', '石头', '钻石']
    .map((name, i) => `<i class="${s.survey & (1 << i) ? 'found' : ''}" title="${name}">${name}</i>`)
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
  if (state.mode === 'daily') {
    if (state.phase === 'title' || isDailyResult() || state.dailyDay !== getBeijingDayString())
      return true
    return saved(saveDailyResume(state))
  }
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
  showDialog(menu)
  byId('slot-list').scrollTop = 0
}

function renderSlots(note = '') {
  byId('save-note').textContent = note
  byId('slot-list').innerHTML = slotCards(loadSaveStore(), menuMode, pending)
}

function newRun(slotId: SlotId | null) {
  if (!slotId) return showSlots('overwrite')
  accounts.dismiss()
  menu.close()
  startNewGame(state, Math.random, selectedMiner)
  resetAttempt()
  state.activeSlotId = slotId
  track('game_start')
  autoSave()
}

function loadRun(id: SlotId) {
  if (state.phase !== 'title' && !autoSave()) return
  const slot = loadSaveStore().slots[id]
  if (!slot) return renderSlots('存档已不存在')
  accounts.dismiss()
  Object.assign(state, restoreStateFromSnapshot(slot, state.world, state.highScore))
  resetAttempt()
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
    renderSlots()
    byId('slot-list')
      .querySelector<HTMLButtonElement>(`[data-slot="${id}"][data-op="${op}"]`)
      ?.focus()
    return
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

function beginDaily(resume = false) {
  const day = getBeijingDayString()
  const record = resume ? loadDailyResume(day) : null
  if (resume && !record) {
    lastPanel = ''
    return
  }
  accounts.dismiss()
  if (state.phase === 'title' && dailySession) {
    // Retire outstanding classic requests and retries, which check their instance's token.
    dailySession.auth = cloud.auth
    cloud.auth = null
    cloud = dailySession
    dailySession = null
    accounts = accountMenu(cloud, afterLogin)
  }
  if (record) {
    Object.assign(state, restoreDailyResume(record, state.world))
    lastSave = performance.now()
  } else {
    clearDailyResume()
    Object.assign(state, startDailyChallenge(state.world, day))
    track('daily_start')
    autoSave()
  }
  resetAttempt()
}

function action(id: string) {
  if (id !== 'restart' && id !== 'daily-restart') restart.cancel()
  switch (id) {
    case 'open-miners':
      minerDialog.querySelector('.dialog-body')!.innerHTML = renderMinerPickerHtml(selectedMiner, meta)
      showDialog(minerDialog)
      break
    case 'close-miners':
      minerDialog.close()
      break
    case 'achievements':
      achievements.querySelector('.dialog-body')!.innerHTML = renderAchievementsModalHtml(meta)
      showDialog(achievements)
      break
    case 'toggle-build': {
      const drawer = overlay.querySelector<HTMLElement>('.build-drawer')!
      const body = drawer.parentElement!
      const restore = rememberScroll(body)
      const shop = body.matches('.shop-body')
      const resume = shop && body.scrollTop === 0 ? beforeDrawer : undefined
      buildDrawerOpen = !buildDrawerOpen
      drawer.hidden = !buildDrawerOpen
      drawer.classList.toggle('open', buildDrawerOpen)
      overlay.querySelector('.build-drawer-toggle')!.setAttribute('aria-expanded', String(buildDrawerOpen))
      if (shop && buildDrawerOpen) {
        beforeDrawer = restore
        body.scrollTop = 0
      } else {
        const restorePosition = resume ?? restore
        restorePosition(body)
        beforeDrawer = undefined
      }
      break
    }
    case 'close-achievements':
      achievements.close()
      break
    case 'account':
    case 'close-account':
    case 'logout':
    case 'board':
    case 'daily-board':
    case 'close-board':
      accounts.handle(id)
      break
    case 'daily':
      beginDaily()
      break
    case 'daily-resume':
      beginDaily(true)
      break
    case 'daily-restart':
      if (restart.confirm()) beginDaily()
      break
    case 'daily-result':
      void postResult(true)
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
      if (state.phase === 'paused' && restart.confirm()) {
        if (state.mode === 'daily') beginDaily()
        else newRun(state.activeSlotId ?? findFirstEmptySlot())
      }
      break
    case 'pause':
      togglePause(state)
      if (state.phase === 'paused') autoSave()
      break
    case 'shop':
      enterShop(state)
      autoSave()
      break
    case 'reroll-shop':
      if (rerollShop(state)) {
        track('shop_reroll')
        autoSave()
      }
      break
    case 'buy-shop-perk':
      if (buyShopPerk(state)) {
        track('shop_perk_buy')
        autoSave()
      }
      break
    case 'reroll-perks':
      if (rerollPerks(state)) {
        track('perk_reroll')
        autoSave()
      }
      break
    case 'sign-contract':
      if (signContract(state)) {
        track('contract_sign')
        autoSave()
      }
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
      // Fall through to the same account handoff after an explicit discard.
    case 'discard': {
      const daily = state.mode === 'daily'
      accounts.dismiss()
      state.dailyRunId = null
      state.mode = 'classic'
      state.dailyDay = null
      state.phase = 'title'
      if (daily) {
        try {
          if (readAuth()) void cloud.refresh()
          else cloud.finishDailyLogin()
        } catch {
          saved(false)
        }
      }
      break
    }
    case 'launch':
      if (!tugMimic(state)) launchHook(state)
      else if (state.mode === 'daily') autoSave()
      break
    case 'ultimate':
      if (castUltimate(state)) {
        track('ultimate_cast')
        autoSave()
      }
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
  const target = e.target as Element
  if (target instanceof HTMLDialogElement && target.matches('.game-dialog')) {
    const bounds = target.getBoundingClientRect()
    if (
      e.clientX < bounds.left || e.clientX > bounds.right ||
      e.clientY < bounds.top || e.clientY > bounds.bottom
    )
      target.close()
    return
  }
  const button = target.closest('button')
  if (!button) {
    if (state.phase === 'title' && target.closest('.miner-bar')) action('open-miners')
    return
  }
  e.stopPropagation()
  if (button.disabled) return
  if (button.closest('#hud, #dock')) button.blur()
  else if (button.dataset.action && document.activeElement !== button)
    button.focus({ preventScroll: true })
  const miner = button.dataset.miner
  if (state.phase === 'title' && isValidMinerId(miner) && isMinerUnlocked(meta, miner)) {
    if (miner !== selectedMiner) track('miner_select')
    selectedMiner = miner
    meta = applyMetaDelta({ selectedMiner }).meta
    minerDialog.close()
    renderMinerBar()
  }
  const relic = button.dataset.relic
  if (isValidRelicId(relic) && pickRelic(state, relic)) {
    track('relic_pick')
    autoSave()
  }
  if (button.dataset.action === 'share') return shareResult(button)
  if (button.dataset.op) slotAction(button.dataset.op, Number(button.dataset.slot) as SlotId)
  if (button.dataset.perk && pickPerk(state, button.dataset.perk as PerkId)) {
    track('perk_pick')
    autoSave()
  }
  if (button.dataset.buy && buyShopItem(state, button.dataset.buy as ShopItemId)) autoSave()
  if (button.dataset.action) action(button.dataset.action)
  refresh()
})
canvas.addEventListener('contextmenu', (e) => e.preventDefault())
function shortcutBlocked(e: KeyboardEvent) {
  const target = e.target
  return e.isComposing || e.metaKey || e.ctrlKey || e.altKey ||
    document.querySelector('dialog[open]') !== null ||
    (target instanceof HTMLElement &&
      (target.isContentEditable || target.matches('input, textarea, select')))
}

// Wait for release so using Shift as a modifier never spends the ultimate.
const heldKeys = new Set<string>()
let soloShift: string | null = null
window.addEventListener('keyup', (e) => {
  heldKeys.delete(e.code)
  const cast = soloShift === e.code
  soloShift = null
  if (cast && state.phase === 'playing' && !shortcutBlocked(e)) action('ultimate')
})
window.addEventListener('keydown', (e) => {
  if (e.code !== soloShift) soloShift = null
  if (e.repeat) return
  heldKeys.add(e.code)
  if (shortcutBlocked(e)) return
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
    if (heldKeys.size === 1 && state.phase === 'playing') soloShift = e.code
    return
  }
  if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return
  audio.unlock()
  const key = e.code
  if (['Space', 'ArrowDown', 'KeyS'].includes(key))
    action(
      state.phase === 'title' ? (preferredSlot(loadSaveStore()) ? 'continue' : 'start') : 'launch',
    )
  else if (['ArrowUp', 'KeyW', 'KeyE'].includes(key)) action('bomb')
  else if (key === 'KeyQ' && !e.shiftKey) action('ultimate')
  else if (['KeyP', 'Escape'].includes(key)) action('pause')
  else if (key === 'KeyM') action('sound')
  else return
  e.preventDefault()
})
let blurred = false
let pageHidden = false
function autoPause() {
  heldKeys.clear()
  soloShift = null
  restart.cancel()
  audio.updateMusic(false)
  if (state.phase === 'playing' || state.phase === 'levelIntro') action('pause')
  else if (state.phase !== 'title') autoSave()
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) autoPause()
})
window.addEventListener('beforeunload', () => autoSave())
window.addEventListener('online', () => {
  if (state.mode === 'classic') void cloud.refresh()
})
window.addEventListener('storage', (event) => {
  if ((event.key === AUTH_KEY || event.key === null) && readAuth()?.token !== cloud.auth?.token) {
    // Do not let an old tab save its in-memory run under a newly selected account.
    accounts.dismiss()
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
  syncCanvasBox()
})

function feedback(event: 'grab' | 'boom' | 'mimicTug') {
  try {
    navigator.vibrate?.(event === 'boom' ? 32 : 12)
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
    if (checkpoint && state.mode === 'daily' && (state.phase === 'levelClear' || isDailyResult())) {
      if (isDailyResult()) {
        if (state.dailyDay && state.dailyRunId)
          clearDailyResume({ day: state.dailyDay, runId: state.dailyRunId })
        track('daily_complete')
      }
      void postResult(false)
    }
    if (checkpoint && state.phase === 'levelClear')
      track(state.mode === 'daily' ? 'daily_level_clear' : 'level_clear')
    if (state.mode === 'classic' && (finished || state.highScore.score > previousBest))
      cloud.submit()
    if (checkpoint && state.mode === 'classic' && state.phase === 'gameOver') {
      track('game_over')
      void loadClassicRank()
    }
    const grabbed = state.mode === 'daily' && state.sounds.includes('grab')
    if (checkpoint || grabbed || (state.phase === 'playing' && now - lastSave >= 2000))
      autoSave(!!finished)
  }
  for (const sound of state.sounds) {
    audio.play(sound)
    if (sound === 'grab' || sound === 'boom' || sound === 'mimicTug') feedback(sound)
  }
  state.sounds.length = 0
  refresh()
  renderer.draw(state, dt)
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)

void cloud.refresh()
