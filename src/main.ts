import './styles/main.css'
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
  showAchievementToast,
  triggerShareCopy,
} from './metaMenu'
import {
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
import type { LevelEvent, PerkId, ShopItemId, SlotId } from './types/game'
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
  <div><kbd>Q</kbd><span>大招</span></div>
  <div><kbd>P</kbd><span>暂停</span></div>
  <div><kbd>M</kbd><span>静音</span></div>
</div>`
app.innerHTML = `
  <section id="game" data-world="${state.world.orientation}" class="title" aria-label="黄金矿工">
    <header id="hud">
      <div class="goal" aria-label="当前金额 / 目标金额"><strong id="amount"><span id="money"></span> / <span id="target"></span></strong>
        <div class="meters">
          <div class="track"><div id="progress"></div></div>
          <div id="fever" role="meter" aria-label="狂热能量" aria-valuemin="0" aria-valuemax="100">
            <span>FEVER</span><div class="track"><div id="heat"></div></div>
          </div>
        </div>
      </div>
      <span id="level"></span>
      <strong id="clock">${icon('time')}<span id="seconds"></span></strong>
      <button class="square" data-action="pause" id="pause" aria-label="暂停游戏" title="暂停（P）">${icon('pause')}</button>
      <button class="square" data-action="sound" id="sound"></button>
      <div class="boss-bar" hidden></div>
    </header>
    <div class="stage">
      <canvas aria-label="矿场，轻点出钩"></canvas>
      <div id="mine-status"><span id="biome"></span><div class="synergy-strip" hidden></div><span id="combo" hidden></span></div>
      <div id="tug" hidden>狂点矿场拔河！</div>
      <div id="goal-banner" role="status" hidden>🎉 已达标！继续淘金冲高分！</div>
      <div id="cover">
        <nav class="title-tools">
          <button class="account-pill" data-action="account"></button>
          <button data-action="achievements">成就</button>
          <button data-action="board">🏆 排行榜</button>
        </nav>
        <div class="hero">
          <h1 data-title="黄金矿工">黄金矿工</h1>
          <p class="record">${icon('trophy')}最高纪录 <b id="record"></b></p>
          <div class="play-options">
            <div id="miners"></div>
            <div id="title-actions"></div>
            <div class="daily-options">
              <button class="daily-start" data-action="daily">
                <span id="daily-label"></span><small><time id="today"></time> · 北京时间</small>
                <small id="daily-miner"></small>
              </button>
              <button data-action="daily-restart" hidden>从第 1 关重开</button>
            </div>
          </div>
        </div>
        <footer>${guide}<p class="desktop-guide">点击矿场放钩 · 回收时右键或点击炸药</p></footer>
      </div>
    </div>
    <div id="dock">
      <div id="hint" hidden>轻点矿场出钩</div>
      <div id="survey"><div><b>勘探奖 +$250</b><span id="samples"></span></div><span id="boosts"></span></div>
      <button class="btn-ultimate" data-action="ultimate" disabled>
        <span class="ultimate-fill"></span><span id="ultimate-label"></span>
      </button>
      <button class="btn-bomb" data-action="bomb" id="bomb" title="销毁回收中的物品">💣 炸药 <b id="stock"></b></button>
    </div>
    <div id="overlay" aria-live="polite" hidden></div>
  </section>
  <dialog id="save-menu" aria-labelledby="save-title">
    <header><div class="save-heading"><h2 id="save-title"></h2>
      <button class="account-pill" data-action="account"></button></div><div id="save-note" role="status"></div></header>
    <div id="slot-list"></div>
    <div class="save-footer"><button data-action="close-saves">关闭</button></div>
  </dialog>
  <dialog id="achievements" aria-labelledby="achievements-title">
    <header class="save-heading"><h2 id="achievements-title">矿工成就</h2>
      <button data-action="close-achievements">关闭</button></header>
  </dialog>
  ${accountDialogs}
  <div id="save-error" role="status" hidden>无法写入本机存档，进度可能丢失</div>`

const canvas = document.querySelector('canvas')!
const renderer = new CanvasRenderer(canvas, state.world)
const overlay = byId('overlay')
const game = byId('game')
const menu = byId('save-menu') as HTMLDialogElement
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
const restart = restartConfirmation((armed) => {
  const button = app.querySelector(
    state.phase === 'title' ? '[data-action="daily-restart"]' : '#overlay [data-action="restart"]',
  )
  if (!button) return
  const label = state.mode === 'daily' ? '重开今日挑战' : '重新开始'
  button.textContent = armed ? '确认重开？' : state.phase === 'title' ? '从第 1 关重开' : label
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
}
let cloud = new GameCloud(state, cloudChanged)
// Construct on the title screen because CloudSync validates classic slot ownership on creation.
let dailySession: GameCloud | null = null
let accounts = accountMenu(cloud, afterLogin)
let lastHud = ''
function showSound() {
  const button = byId('sound')
  button.innerHTML = icon(audio.muted ? 'mute' : 'audio')
  button.title = (audio.muted ? '开启' : '关闭') + '声音（M）'
  button.setAttribute('aria-label', button.title)
}
showSound()

const eventIcons: Record<LevelEvent, string> = {
  none: '',
  diamond_rush: '💎',
  mole_frenzy: '🐹',
  tnt_party: '💥',
  golden_blitz: '⚡',
  treasure_bonus: '🎁',
  heavy_vein: '🪙',
  chest_vault: '🗝️',
  magnetic_storm: '🧲',
  fever_fiesta: '🔥',
  black_market: '🏷️',
}
const perkIcons: Record<PerkId, string> = {
  laser_sight: '🎯',
  combo_master: '🔥',
  magnet_claw: '🧲',
  tnt_salvage: '💥',
  turbo_winch: '⚡',
  wide_claw: '⚙️',
  time_hourglass: '⏳',
  golden_luck: '🍀',
  heavy_lifter: '💪',
  fever_extend: '☄️',
  midas_touch: '✨',
  frost_breaker: '🔨',
  bounty_hunter: '🏹',
  shop_vip: '👑',
  crit_hook: '💥',
  interest_vault: '🏦',
  gold_mastery: '🪙',
  clockwork_overdrive: '⏱️',
}

function mineLabel() {
  const { biome, levelEvent } = state
  const mine = BIOMES[biome]
  const badge =
    levelEvent === 'fever_fiesta' ? ' ×2.3' : levelEvent === 'black_market' ? ' · 商店半价' : ''
  const event =
    levelEvent === 'none' ? '' : `<b>${escapeHtml(eventIcons[levelEvent])} ${escapeHtml(LEVEL_EVENTS[levelEvent])}${badge}</b>`
  return `${escapeHtml(mine.name)} ${event}<small>${escapeHtml(mine.traitLabel)}</small>`
}

function perkTags() {
  const pills = (Object.keys(PERKS) as PerkId[])
    .filter((id) => state.perks[id])
    .map((id) => `<span>${escapeHtml(PERKS[id].name)} ×${escapeHtml(state.perks[id]!)}</span>`)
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
  try {
    if (!(await cloud.flush()).ok || result !== attempt || cloud.auth?.token !== token) return
    const { myEntry } = await fetchLeaderboard(token)
    if (result === attempt && cloud.auth?.token === token && state.phase === 'gameOver')
      attempt.rank = myEntry?.rank ?? 0
  } catch {
    // Offline results can still be shared without a rank.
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
    rank: result.rank,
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
    if (openBoard) void accounts.showBoard(true)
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
    track('daily_submit')
    if (!final || !isDailyResult()) return
    attempt.rank = Number(reply.rank)
    if (openBoard) void accounts.showBoard(true)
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
    return `<div class="contract-card"><span class="contract-signed">已签署 · 下一关：${escapeHtml(CONTRACTS[state.activeContract].name)}</span></div>`
  if (!state.offeredContract) return ''
  const contract = CONTRACTS[state.offeredContract]
  return `<div class="contract-card">
    <strong>${escapeHtml(contract.icon)} 黑市契约 · ${escapeHtml(contract.name)}</strong>
    <div class="contract-tags"><span class="contract-reward">${escapeHtml(contract.rewardTag)}</span>
      <span class="contract-risk">${escapeHtml(contract.riskTag)}</span></div>
    <button data-action="sign-contract">签署契约</button>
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
    icon: perkIcons[id],
    desc: PERKS[id].description,
    awakens: awakeningNames(id),
  }, state.money)
}

const shopIcons: Partial<Record<ShopItemId, string>> = {
  combo_shield: '🛡️ ',
  bounty_voucher: '🎟️ ',
}

function panel() {
  const s = state
  const button = (id: string, label: string, style = 'primary') =>
    `<button class="${style}" data-action="${id}">${label}</button>`
  const share = button('share', '复制战绩口令', 'btn-share')
  if (isDailyResult()) {
    const expired = s.dailyDay !== getBeijingDayString()
    const message = expired
      ? '本场已过提交时间'
      : result.error || (result.rank ? `今日排名 · 第 ${result.rank} 名` : '')
    const label =
      expired || result.rank ? '查看今日榜' : !cloud.auth ? '登录上今日榜' : '提交并查看今日榜'
    return `<div class="daily-result">
      <time>${s.dailyDay} · 北京时间</time>
      <h2>今日挑战结算 · 抵达第 ${s.level} 关</h2>
      <div class="stats"><span>总分<b>$${s.earned}</b></span><span>已通关<b>${s.level - 1} 关</b></span><span>最高连击<b>${s.maxCombo}</b></span></div>
      ${perkTags() || '<small>本次未获得强化</small>'}
      <div role="status">${message}</div>
      <button class="primary" data-action="daily-result" ${result.pending ? 'disabled' : ''}>${result.pending ? '正在提交…' : label}</button>
      ${share}${button('daily', '再战今日挑战', 'secondary')}${button('home', '返回主页', 'secondary')}
    </div>`
  }
  switch (s.phase) {
    case 'levelIntro':
      return `<strong class="intro-mine">${mineLabel()}</strong><h2>第 ${s.level} 关 · ${s.levelName}</h2>
      <p>${s.levelEvent === 'treasure_bonus' ? '无需达标，尽情挖宝！' : `本关赚取 <b>$${s.target - s.money}</b> 即可过关`}</p>`
    case 'paused':
      return `<h2>已暂停</h2><p>集齐金块、石头和钻石，额外获得 $250</p>${guide}${perkTags()}
      ${s.mode === 'classic' ? '<button class="account-pill" data-action="account"></button>' : ''}
      <div class="sound-settings">
        <button data-action="bgm" aria-pressed="${audio.bgm}">背景音乐 <b>${audio.bgm ? '开' : '关'}</b></button>
        <button data-action="sfx" aria-pressed="${audio.sfx}">游戏音效 <b>${audio.sfx ? '开' : '关'}</b></button>
      </div>
      <div class="pause-actions">${button('pause', '继续采矿')}${s.mode === 'classic' ? button('saves', '存档管理', 'secondary') : ''}
      ${button('restart', s.mode === 'daily' ? '重开今日挑战' : '重新开始', 'secondary')}${button('home', '回到首页', 'secondary')}</div>`
    case 'levelClear':
      return `<h2>第 ${s.level} 关完成！</h2>
      <p>当前金额 <b>$${s.money}</b>　剩余 ${Math.ceil(s.timeLeft)} 秒</p>${button('shop', '继续')}`
    case 'relicPick':
      return `<header><small>🏆 击败 Boss</small><h2>挑选一件传说遗物</h2></header>
        <div class="relic-grid">${s.relicChoices.map((id) => {
          const relic = RELICS[id]
          return `<button class="relic-card" data-relic="${escapeHtml(id)}">
            <b>${escapeHtml(relic.icon)} ${escapeHtml(relic.name)} ×${(s.relics[id] ?? 0) + 1}</b>
            <small>${escapeHtml(relic.description)}</small></button>`
        }).join('')}</div>`
    case 'perkPick':
      return `<header><small>过关奖励 · 余额 $${escapeHtml(s.money)}</small><h2>${s.perkChoices.length} 选 1 矿工强化</h2></header>
        <div class="perk-list">${s.perkChoices
          .map((id) => {
            const current = s.perks[id] ?? 0
            const names = awakeningNames(id).join('、')
            return `<button class="perk-card${names ? ' will-awaken' : ''}" data-perk="${escapeHtml(id)}"><span aria-hidden="true">${escapeHtml(perkIcons[id])}</span>
            <strong>${escapeHtml(PERKS[id].name)}</strong><b>Lv.${escapeHtml(current)} → Lv.${escapeHtml(current + 1)}</b>
            <small>${escapeHtml(PERKS[id].description)}</small>
            ${names ? `<span class="awaken-tag">⚡ 即将觉醒：${escapeHtml(names)}</span>` : ''}</button>`
          })
          .join('')}</div>
        ${renderPerkRerollHtml(getPerkRerollCost(s), s.money, s.perkRerolls, canRerollPerks(s))}`
    case 'shop':
      return `<header class="shop-header"><h2>矿工商店</h2><b>余额 $${escapeHtml(s.money)}</b>
      <p>${s.levelEvent === 'black_market' ? '<strong class="sale">商店半价</strong>' : ''}炸药可囤积，天赋本局有效，其他道具仅下关有效</p>${perkTags()}
      ${renderShopRerollHtml(getShopRerollCost(s), s.money, s.shopRerolls)}</header>
      <div class="offers">${contractCard()}${shopPerkCard()}${s.offers
        .map((o) => {
          const owned = ownsShopItem(s, o.id)
          return `<button data-buy="${escapeHtml(o.id)}" ${owned || s.money < o.price ? 'disabled' : ''}>
          <strong>${escapeHtml(shopIcons[o.id] ?? '')}${escapeHtml(o.name)}${o.id === 'dynamite' ? ' ×' + escapeHtml(s.dynamiteCount) : ''}</strong>
          <b>${owned ? '已购买' : (s.money < o.price ? '不足 ' : '购买 ') + '$' + escapeHtml(o.price)}</b><span>${escapeHtml(o.description)}</span></button>`
        })
        .join(
          '',
        )}</div><div class="shop-footer">${s.mode === 'classic' ? button('saves', '存档管理', 'secondary') : ''}${button('next', '进入下一关')}</div>`
    case 'gameOver':
      return `<h2>本次采矿结束</h2>
      <p>第 ${s.level} 关 · ${s.timeLeft > 0 ? '矿物已采尽' : '时间到'}，还差 $${s.target - s.money}</p>
      <p>累计收入 <b>$${s.earned}</b>　采集 ${s.collected} 件</p>
      <p>最高纪录 <b>$${s.highScore.score}</b></p>${button('start', '再来一局')}${share}${button('board', '查看全服榜', 'secondary')}${button('home', '回到首页', 'secondary')}`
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
    s.mode === 'daily' ? result.rank : 0,
    result.error,
  ].join()
  if (lastPanel !== key) {
    restart.cancel()
    lastPanel = key
    game.className = s.phase
    byId('record').textContent = '$' + s.highScore.score
    if (s.phase === 'title') {
      const store = loadSaveStore()
      if (cloud.auth) dailySession ??= new GameCloud(state, cloudChanged)
      else dailySession = null
      s.activeSlotId = store.activeSlotId
      const resume = loadDailyResume(date)
      meta = loadMeta()
      selectedMiner = meta.selectedMiner
      byId('miners').innerHTML = renderMinerPickerHtml(selectedMiner, meta)
      byId('today').textContent = date
      byId('daily-miner').textContent = `今日矿工：${MINERS[dailyMiner(date)].name}`
      byId('daily-label').textContent = resume
        ? `继续今日挑战 · 第 ${resume.snapshot.level} 关`
        : '📅 每日挑战 · 同种子无尽冲榜'
      app.querySelector<HTMLButtonElement>('.daily-start')!.dataset.action =
        resume ? 'daily-resume' : 'daily'
      app.querySelector<HTMLButtonElement>('[data-action="daily-restart"]')!.hidden = !resume
      byId('title-actions').innerHTML = titleActions(store, icon('play'))
    }
    const mineStatus = byId('mine-status')
    mineStatus.querySelector('.status-pills-26')?.remove()
    mineStatus.insertAdjacentHTML('beforeend', renderStatusPillsHtml(s))
    const html = panel()
    overlay.hidden = !html
    byId('hud').inert = byId('dock').inert = !!html && s.phase !== 'levelIntro'
    const scroll = overlay.querySelector('.offers')?.scrollTop ?? 0
    const tagsScroll = overlay.querySelector('.perk-tags')?.scrollTop ?? 0
    overlay.innerHTML = html ? '<section class="panel">' + html + '</section>' : ''
    const offers = overlay.querySelector('.offers')
    if (offers) offers.scrollTop = scroll
    const tags = overlay.querySelector('.perk-tags')
    if (tags) tags.scrollTop = tagsScroll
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
    bossBar.innerHTML = `<strong>${def.icon} ${def.name}</strong>
      <div class="track"><div class="boss-bar-fill" style="width:${100 * boss.hp / boss.maxHp}%"></div></div>
      <span class="boss-bar-pips" aria-label="生命 ${boss.hp}/${boss.maxHp}">${'●'.repeat(boss.hp)}${'○'.repeat(boss.maxHp - boss.hp)}</span>
      <b>赏金 $${boss.bounty}</b>`
  }
  const contract = s.activeContract && CONTRACTS[s.activeContract]
  const badges = activeSynergies(s.perks).map((id) => {
    const synergy = SYNERGIES[id]
    return `<span class="synergy-badge" title="${escapeHtml(synergy.description)}">${escapeHtml(synergy.icon)} ${escapeHtml(synergy.name)}</span>`
  })
  if (contract)
    badges.unshift(`<span class="contract-signed" title="${escapeHtml(contract.description)}">📜 ${escapeHtml(contract.name)}</span>`)
  synergyStrip.hidden = !badges.length
  synergyStrip.innerHTML = badges.join('')
  const ready = charge >= 100 && !countdown
  const ability = ULTIMATES[MINERS[s.minerId].ultimate]
  ultimate.title = `${ability.name}（Q / Shift）· ${ability.description}`
  ultimate.disabled = !ready || s.phase !== 'playing'
  ultimate.classList.toggle('ready', ready)
  ultimate.querySelector<HTMLElement>('.ultimate-fill')!.style.width = charge + '%'
  byId('ultimate-label').textContent = countdown
    ? `${ability.icon} ${ability.name} ${countdown}秒`
    : ready ? '⚡ 释放大招' : `⚡ 大招 ${charge}%`
  byId('amount').classList.toggle('compact', s.target >= 100000)
  byId('money').textContent = '$' + s.money
  byId('target').textContent = '$' + s.target
  byId('progress').style.width = Math.min(100, (100 * s.money) / (s.target || 1)) + '%'
  byId('hint').hidden = !hint
  byId('level').textContent = s.mode === 'daily' ? `今日 · 第 ${s.level} 关` : `第 ${s.level} 关`
  byId('biome').innerHTML = mineLabel()
  byId('combo').hidden = s.combo < 2
  byId('combo').textContent = `🔥 ${s.combo}连击`
  byId('tug').hidden = !tug
  byId('fever').classList.toggle('active', fever)
  byId('fever').setAttribute('aria-valuenow', String(heat))
  byId('fever').querySelector('span')!.textContent = fever ? 'FEVER!' : 'FEVER'
  byId('heat').style.width = heat + '%'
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
  menu.showModal()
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
    case 'achievements':
      achievements.querySelector('.achievements-panel')?.remove()
      achievements.insertAdjacentHTML('beforeend', renderAchievementsModalHtml(meta))
      achievements.showModal()
      break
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
      if (rerollShop(state)) autoSave()
      break
    case 'buy-shop-perk':
      if (buyShopPerk(state)) autoSave()
      break
    case 'reroll-perks':
      if (rerollPerks(state)) autoSave()
      break
    case 'sign-contract':
      if (signContract(state)) autoSave()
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
      if (castUltimate(state)) autoSave()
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
  const miner = button.dataset.miner
  if (state.phase === 'title' && isValidMinerId(miner) && isMinerUnlocked(meta, miner)) {
    selectedMiner = miner
    meta = applyMetaDelta({ selectedMiner }).meta
    byId('miners').innerHTML = renderMinerPickerHtml(selectedMiner, meta)
  }
  const relic = button.dataset.relic
  if (isValidRelicId(relic) && pickRelic(state, relic)) autoSave()
  if (button.dataset.action === 'share') return shareResult(button)
  if (button.dataset.op) slotAction(button.dataset.op, Number(button.dataset.slot) as SlotId)
  if (button.dataset.perk && pickPerk(state, button.dataset.perk as PerkId)) autoSave()
  if (button.dataset.buy && buyShopItem(state, button.dataset.buy as ShopItemId)) autoSave()
  if (button.dataset.action) action(button.dataset.action)
  refresh()
})
canvas.addEventListener('contextmenu', (e) => e.preventDefault())
window.addEventListener('keydown', (e) => {
  const target = e.target
  if (e.isComposing || (target instanceof HTMLElement &&
    (target.isContentEditable || target.matches('input, textarea, select')))) return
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
  else if ((key === 'KeyQ' && !e.shiftKey) || key === 'ShiftLeft' || key === 'ShiftRight')
    action('ultimate')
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
    if (finished) track(state.phase === 'levelClear' ? 'level_clear' : 'game_over')
    if (state.mode === 'classic' && (finished || state.highScore.score > previousBest))
      cloud.submit()
    if (checkpoint && state.mode === 'classic' && state.phase === 'gameOver')
      void loadClassicRank()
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
