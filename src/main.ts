import {
  chooseCpuPitch,
  createCatcherFielder,
  createOutfielders,
  createPitcherFielder,
  evaluateCatcherCatch,
  evaluateCpuSwing,
  resetOutfielders,
  updateOutfielders,
  type CpuSwingPlan,
  type FielderInterceptionTarget,
  type OutfielderActor,
} from './ai/cpu';
import { sfx } from './audio/sfx';
import {
  createTranslator,
  formatInningHalf,
  getActiveLocale,
  getPitchShortLabel,
  loadLocalePref,
  localizeGradeOrTiming,
  localizeServerCallout,
  saveLocalePref,
  type DictKey,
  type Locale,
  type LocalePref,
} from './i18n/index';
import {
  OnlineClient,
  loadSession,
  saveSession,
  type ClientPageActivity,
  type LiveRoomInfo,
  type OnlineMode,
  type OnlineSide,
  type PitchLaunchMsg,
  type PitchResultMsg,
  type ServerMessage,
  type TurnState,
} from './net/client';
import {
  simulateBattedCap,
  simToField,
  type BattedCapResult,
  type FieldV3,
} from './physics/batted';
import { buildFullDefense, evaluateSwingResolution, simulateOutfieldGroundBlock, type CatchInfo } from './physics/contact';
import {
  PITCH_IDS,
  PITCH_SPECS,
  solvePitchTrajectory,
  type PitchId,
  type PitchTrajectoryResult,
} from './physics/pitches';
import { GameCamera } from './render/camera';
import { simNormalToField } from './render/cap3d';
import { buildFenceDepthItems, drawGymBackground, type PassLineState } from './render/gymScene';
import {
  drawStrikeZoneAndOverlay,
  HIT_PLANE_Z,
  type AbsReplayState,
  type AtBatPitchEntry,
  type OnZoneFeedbackState,
} from './render/overlay';
import {
  RIBBON_SPRING_STOPS,
  SPRING_BEST_CENTER,
  SPRING_BEST_START,
  SPRING_OVER_START,
  springMaxScatterM,
  type SpeedRibbonCurve,
  type SpeedRibbonData,
} from './render/speedRibbon';
import {
  drawWorldEntities,
  getFlyCatchHandPos,
  loadSprites,
  type BatterAnim,
  type SpriteBank,
  type TeamColor,
} from './render/sprites';
import {
  FENCE_DIST,
  FENCE_HEIGHT,
  isFair,
  isInfield,
  isOutfield,
  PASS_LINE_Z,
  PLATE_WIDTH,
} from './rules/field';
import { evaluateUmpirePitchCall, judgeBattedCap, judgePitch } from './rules/judge';
import {
  applyAbsChallenge,
  applyBattedOutcome,
  applyDerbySwingResult,
  applyIntentionalWalk,
  applyPitchClockViolation,
  applyPitchResult,
  canIntentionalWalk,
  captureAbsPreSnapshot,
  createMatch,
  getCurrentBatter,
  getFieldingTeam,
  getPitchClockSeconds,
  getSlotHandedness,
  recordChallengeableCall,
  type AbsOutcomeKind,
  type GameMode,
  type MatchState,
  type PlayerSlot,
} from './rules/match';
import './styles.css';
import {
  createCatcherReturnState,
  drawCatcherReturnThrow,
  startCatcherReturn,
  stepCatcherReturn,
} from './render/catcherReturn';
import { renderBoxScore } from './ui/boxScore';
import { EmoteController, fitNameLabel } from './ui/emotes';
import type { SwingFeedbackPayload } from './ui/swingFeedback';
import { TransitionDirector, type TransitionSpeed } from './ui/transitions';

declare const __BUILD__: string;
const CLIENT_BUILD_VERSION = typeof __BUILD__ !== 'undefined' ? __BUILD__ : '';

// --- DOM Elements ---
const appViewport = document.getElementById('app') as HTMLElement;
const pixelCanvas = document.getElementById('pixel-canvas') as HTMLCanvasElement;
const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
const pixelCtx = pixelCanvas.getContext('2d')!;
const overlayCtx = overlayCanvas.getContext('2d')!;

const titleScreen = document.getElementById('title-screen') as HTMLElement;
const lobbyHub = document.getElementById('lobby-hub') as HTMLElement;
const queuePanel = document.getElementById('queue-panel') as HTMLElement;
const queueStatusText = document.getElementById('queue-status-text') as HTMLElement;

const hudTopRegion = document.getElementById('hud-top-region') as HTMLElement;
const scoreboardEl = document.getElementById('scoreboard') as HTMLElement;
const sbNormalRow = document.getElementById('sb-normal-row') as HTMLElement;
const sbDerbyRow = document.getElementById('sb-derby-row') as HTMLElement;
const sbDerbyText = document.getElementById('sb-derby-text') as HTMLElement;
const sbPitcherEl = document.getElementById('sb-pitcher') as HTMLElement;
const sbPitchClockEl = document.getElementById('sb-pitch-clock') as HTMLElement;

const updateBanner = document.getElementById('update-banner') as HTMLElement;
const btnUpdateRefresh = document.getElementById('btn-update-refresh') as HTMLButtonElement;
const btnUpdateDismiss = document.getElementById('btn-update-dismiss') as HTMLButtonElement;
const preUpdateBanner = document.getElementById('pre-update-banner') as HTMLElement;
const preUpdateText = document.getElementById('pre-update-text') as HTMLElement;

const matchOfferToast = document.getElementById('match-offer-toast') as HTMLElement;
const motTimerEl = document.getElementById('mot-timer') as HTMLElement;
const motBodyEl = document.getElementById('mot-body') as HTMLElement;
const motBarFillEl = document.getElementById('mot-bar-fill') as HTMLElement;
const btnOfferAccept = document.getElementById('btn-offer-accept') as HTMLButtonElement;
const btnOfferDecline = document.getElementById('btn-offer-decline') as HTMLButtonElement;

const pitcherDock = document.getElementById('pitcher-dock') as HTMLElement;
const chatHubEl = document.getElementById('chat-hub') as HTMLElement;
const zoneTopHud = document.getElementById('zone-top-hud') as HTMLElement;
const btnAbsChallenge = document.getElementById('btn-abs-challenge') as HTMLButtonElement;
const absTimerFillEl = document.getElementById('abs-timer-fill') as HTMLElement;

const btnMenu = document.getElementById('btn-menu') as HTMLButtonElement;
const btnMenuBack = document.getElementById('btn-menu-back') as HTMLButtonElement;
const btnMenuTitle = document.getElementById('btn-menu-title') as HTMLButtonElement;
const btnResign = document.getElementById('btn-resign') as HTMLButtonElement;
const btnSound = document.getElementById('btn-sound') as HTMLButtonElement;
const btnRules = document.getElementById('btn-rules') as HTMLButtonElement;
const btnSettings = document.getElementById('btn-settings') as HTMLButtonElement;
const btnNickChip = document.getElementById('btn-nick-chip') as HTMLButtonElement;
const nickChipLabel = document.getElementById('nick-chip-label') as HTMLElement;
const topOnlinePill = document.getElementById('top-online-pill') as HTMLElement;
const topOnlineText = document.getElementById('top-online-text') as HTMLElement;
let lastOnlineCount = 0;
const sbTelemetryEl = document.getElementById('sb-telemetry') as HTMLElement;
const sbSpecNumEl = document.getElementById('sb-spec-num') as HTMLElement;

const awayNameEl = document.getElementById('away-name') as HTMLElement;
const homeNameEl = document.getElementById('home-name') as HTMLElement;
const awayScoreEl = document.getElementById('away-score') as HTMLElement;
const homeScoreEl = document.getElementById('home-score') as HTMLElement;
const sbInningEl = document.getElementById('sb-inning') as HTMLElement;
const sbBatterEl = document.getElementById('sb-batter') as HTMLElement;

const pitchSelectedNameEl = document.getElementById('pitch-selected-name') as HTMLElement;
const springMeterEl = document.getElementById('spring-meter') as HTMLElement;
const springTitleEl = document.getElementById('spring-title') as HTMLElement;
const springChamberEl = document.getElementById('spring-chamber') as HTMLElement;
const springReadoutEl = document.getElementById('spring-readout') as HTMLElement;
const springCompressFillEl = document.getElementById('spring-compress-fill') as unknown as SVGRectElement;
const springCoilPathEl = document.getElementById('spring-coil-path') as unknown as SVGPathElement;
const springPlungerEl = document.getElementById('spring-plunger') as unknown as SVGRectElement;
const springPeakTrailEl = document.getElementById('spring-peak-trail') as HTMLElement;
const springNeedleEl = document.getElementById('spring-needle') as HTMLElement;

const btnThrow = document.getElementById('btn-throw') as HTMLButtonElement;
const btnIbb = document.getElementById('btn-ibb') as HTMLButtonElement;
const pitchButtonsWrap = document.getElementById('pitch-buttons') as HTMLElement;
const menuBatRow = document.getElementById('menu-bat-row') as HTMLElement;
const btnSwingType = document.getElementById('btn-swing-type') as HTMLButtonElement;

const btnHubPlay = document.getElementById('btn-hub-play') as HTMLButtonElement;
const btnHubFriend = document.getElementById('btn-hub-friend') as HTMLButtonElement;
const btnHubCpu = document.getElementById('btn-hub-cpu') as HTMLButtonElement;
const btnHubWatch = document.getElementById('btn-hub-watch') as HTMLButtonElement;
const btnQueueCancel = document.getElementById('btn-queue-cancel') as HTMLButtonElement;
const btnQueueCpu = document.getElementById('btn-queue-cpu') as HTMLButtonElement;

const menuDialog = document.getElementById('menu-dialog') as HTMLDialogElement;
const menuOnlineTimerEl = document.getElementById('menu-online-timer') as HTMLElement;
const onlineModeDialog = document.getElementById('online-mode-dialog') as HTMLDialogElement;
const cpuDialog = document.getElementById('cpu-dialog') as HTMLDialogElement;
const friendDialog = document.getElementById('friend-dialog') as HTMLDialogElement;
const watchDialog = document.getElementById('watch-dialog') as HTMLDialogElement;
const rulesDialog = document.getElementById('rules-dialog') as HTMLDialogElement;
const settingsDialog = document.getElementById('settings-dialog') as HTMLDialogElement;
const resultDialog = document.getElementById('result-dialog') as HTMLDialogElement;
const resultBody = document.getElementById('result-body') as HTMLElement;
const reconnectDialog = document.getElementById('reconnect-dialog') as HTMLDialogElement;
const reconnectDescEl = document.getElementById('reconnect-desc') as HTMLElement;
const reconnectCountdownEl = document.getElementById('reconnect-countdown') as HTMLElement;

const friendStatusMsg = document.getElementById('friend-status-msg') as HTMLElement;
const friendCreateOptions = document.getElementById('friend-create-options') as HTMLElement;
const friendModeSwitch = document.getElementById('friend-mode-switch') as HTMLElement;
const btnRoomCreate = document.getElementById('btn-room-create') as HTMLButtonElement;
const btnRoomCreateBack = document.getElementById('btn-room-create-back') as HTMLButtonElement;
const btnRoomCreateConfirm = document.getElementById('btn-room-create-confirm') as HTMLButtonElement;
const roomCreatedBox = document.getElementById('room-created-box') as HTMLElement;
const roomCodeDisplay = document.getElementById('room-code-display') as HTMLElement;
const btnCopyCode = document.getElementById('btn-copy-code') as HTMLButtonElement;
const btnCopyLink = document.getElementById('btn-copy-link') as HTMLButtonElement;
const roomCodeInput = document.getElementById('room-code-input') as HTMLInputElement;
const btnRoomJoin = document.getElementById('btn-room-join') as HTMLButtonElement;

const watchListEl = document.getElementById('watch-list') as HTMLElement;
const btnWatchRefresh = document.getElementById('btn-watch-refresh') as HTMLButtonElement;

const onlineNameInput = document.getElementById('online-name') as HTMLInputElement;
const setLanguage = document.getElementById('set-language') as HTMLSelectElement;
const setTouchSwing = document.getElementById('set-touch-swing') as HTMLSelectElement;
const setCursorOffset = document.getElementById('set-cursor-offset') as HTMLSelectElement;
const setTransitionSpeed = document.getElementById('set-transition-speed') as HTMLSelectElement;
const setFx = document.getElementById('set-fx') as HTMLInputElement;
const setDifficulty = document.getElementById('set-difficulty') as HTMLSelectElement;
const setGuideRing = document.getElementById('set-guide-ring') as HTMLInputElement;
const setBreakPreview = document.getElementById('set-break-preview') as HTMLInputElement;
const setSound = document.getElementById('set-sound') as HTMLInputElement;
const setEmoteSfx = document.getElementById('set-emote-sfx') as HTMLInputElement;
const btnMuteEmotes = document.getElementById('btn-mute-emotes') as HTMLButtonElement;
const btnStandbyToggle = document.getElementById('btn-standby-toggle') as HTMLButtonElement;
const friendMercyRule = document.getElementById('friend-mercy-rule') as HTMLInputElement;

const catcherReturn = createCatcherReturnState();
let onZoneFeedback: OnZoneFeedbackState | null = null;
let pendingBattedFeedback: SwingFeedbackPayload | null = null;
let pendingMissFeedback: SwingFeedbackPayload | null = null;
let lastPitchCode = '4SFB';
let lastPitchSpeedKmh = 70;
let lastPitchBreakCm = 0;
let launchedPitchUid = 0;
let currentAtBatPitches: AtBatPitchEntry[] = [];

type PresentationStep =
  | { kind: 'wait_camera_rest'; maxSec: number; elapsedSec: number }
  | { kind: 'wait_abs' }
  | { kind: 'wait_opp_abs' }
  | { kind: 'wait_abs_replay' }
  | { kind: 'brief_pause'; remainingSec: number }
  | {
      kind: 'show_feedback';
      payload: SwingFeedbackPayload;
      durationSec: number;
      sfxTone?: 'strike' | 'ball' | 'out' | 'foul';
      started?: boolean;
    }
  | { kind: 'big_hit'; title: string; sub: string; isWalkOff: boolean; started?: boolean }
  | { kind: 'strikeout'; batterName: string; started?: boolean }
  | { kind: 'wild_play'; badge: string; title: string; sub: string; started?: boolean }
  | { kind: 'walk'; badge: string; title: string; sub: string; started?: boolean }
  | { kind: 'overturned_continue'; badge: string; title: string; sub: string; started?: boolean }
  | { kind: 'inning_change'; inning: number; half: 'top' | 'bottom'; awayRuns: number; homeRuns: number; isTieBreaker?: boolean; started?: boolean }
  | { kind: 'game_set'; title: string; scoreLine: string; isColdGame: boolean; started?: boolean }
  | { kind: 'game_over' }
  | { kind: 'next_batter'; orderNum: number; batterName: string };

let presentationQueue: PresentationStep[] = [];

function getFeedbackDurationSec(): number {
  return transitionDirector.config.speed === 'compact' ? 1.2 : 2.0;
}

function showOnZoneFeedback(
  payload: SwingFeedbackPayload,
  durationSec = getFeedbackDurationSec(),
  absMasked = false,
): void {
  const brkVal = typeof payload.breakCm === 'number' ? payload.breakCm : lastPitchBreakCm;
  const brkSuffix = brkVal > 0 ? ` · ${t('brkShort')} ${brkVal}cm` : '';
  const pitchTxt = `${getPitchShortLabel(locale, payload.pitchCode)} ${Math.round(payload.speedKmh)} km/h${brkSuffix}`;
  const locCall = localizeServerCallout(locale, payload.callLabel, payload.resultDetail ?? '');
  const callTxt = locCall.title !== payload.callLabel ? locCall.title : localizeGradeOrTiming(locale, payload.callLabel);
  const timingTxt = payload.timingLabel
    ? localizeGradeOrTiming(locale, payload.timingLabel)
    : payload.contact
      ? t('gradeGood')
      : t('gradeMiss');
  lastCallLabel = locCall.subtitle ? `${callTxt} ${locCall.subtitle}` : callTxt;
  const prevHistory = currentAtBatPitches.filter((p) => p.uid !== launchedPitchUid);
  if (!currentAtBatPitches.some((p) => p.uid === launchedPitchUid)) {
    currentAtBatPitches.push({
      uid: launchedPitchUid,
      plateX: payload.plateX,
      plateY: payload.plateY,
    });
  }
  onZoneFeedback = {
    kind: payload.kind,
    elapsedSec: 0,
    durationSec,
    batterHandedness,
    pitchLabel: pitchTxt,
    plateX: payload.plateX,
    plateY: payload.plateY,
    callLabel: callTxt,
    callColor: payload.callColor,
    resultDetail: locCall.subtitle || undefined,
    atBatHistory: prevHistory,
    dtTiming: payload.dtTiming,
    timingLabel: timingTxt,
    timingColor: payload.timingColor,
    batX: payload.batX,
    batY: payload.batY,
    powerSwing: payload.powerSwing,
    contact: payload.contact,
    contactGrade: payload.contactGrade ? localizeGradeOrTiming(locale, payload.contactGrade) : undefined,
    exitSpeedKmh: payload.exitSpeedKmh,
    launchAngleDeg: payload.launchAngleDeg,
    absMasked,
    absMaskLabel: absMasked ? t('sfAbsMasked') : undefined,
    pciTitle: t('sfPciTitle'),
    pitchLocTitle: t('sfPitchLocTitle'),
    timingTitle: t('sfTimingTitle'),
    contactPrefix: t('sfContact'),
    evPrefix: t('evShort'),
    laPrefix: t('laShort'),
  };
  updateHudAndDocks();
}

function clearPresentationQueue(): void {
  presentationQueue = [];
  onZoneFeedback = null;
  pendingBattedFeedback = null;
  pendingMissFeedback = null;
}

function stepPresentationQueue(rawDt: number): void {
  let changed = false;
  while (presentationQueue.length > 0) {
    const head = presentationQueue[0];
    if (head.kind === 'wait_camera_rest') {
      head.elapsedSec += rawDt;
      if (cam.isNearRest() || head.elapsedSec >= head.maxSec) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'wait_abs') {
      if (absPromptTimer <= 0 && !(absReplay && absReplay.active)) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'wait_opp_abs') {
      if (oppAbsWaitTimer <= 0 && !(absReplay && absReplay.active)) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'wait_abs_replay') {
      if (!(absReplay && absReplay.active)) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'brief_pause') {
      head.remainingSec -= rawDt;
      if (head.remainingSec <= 0) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'show_feedback') {
      if (!head.started) {
        head.started = true;
        if (head.sfxTone) {
          sfx.playUmpireTone(head.sfxTone);
        }
        if (onZoneFeedback && onZoneFeedback.absMasked) {
          // Scheme B (原地翻牌感): Unmask the exact same side card in-place with a reveal pop!
          onZoneFeedback.absMasked = false;
          onZoneFeedback.absRevealElapsed = 0;
          onZoneFeedback.elapsedSec = 0;
          onZoneFeedback.durationSec = head.durationSec;
        } else {
          showOnZoneFeedback(head.payload, head.durationSec, false);
        }
        changed = true;
      }
      if (onZoneFeedback === null) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'big_hit') {
      if (!head.started) {
        head.started = true;
        transitionDirector.playBigHit(head.title, head.sub, head.isWalkOff);
        changed = true;
      }
      if (!transitionDirector.isActive()) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'strikeout') {
      if (!head.started) {
        head.started = true;
        transitionDirector.playStrikeout(head.batterName);
        changed = true;
      }
      if (!transitionDirector.isActive()) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'wild_play') {
      if (!head.started) {
        head.started = true;
        transitionDirector.playWildPlay(head.badge, head.title, head.sub);
        changed = true;
      }
      if (!transitionDirector.isActive()) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'walk') {
      if (!head.started) {
        head.started = true;
        transitionDirector.playWalk(head.badge, head.title, head.sub);
        changed = true;
      }
      if (!transitionDirector.isActive()) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'overturned_continue') {
      if (!head.started) {
        head.started = true;
        transitionDirector.playOverturnedContinue(head.badge, head.title, head.sub);
        changed = true;
      }
      if (!transitionDirector.isActive()) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'inning_change') {
      if (!head.started) {
        head.started = true;
        sfx.playInningChange();
        transitionDirector.playInningChange(
          head.inning,
          head.half,
          head.awayRuns,
          head.homeRuns,
          Boolean(head.isTieBreaker),
        );
        changed = true;
      }
      if (!transitionDirector.isActive()) {
        presentationQueue.shift();
        visualInning = head.inning;
        visualHalf = head.half;
        syncVisualBatterHandedness();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'game_set') {
      if (!head.started) {
        head.started = true;
        transitionDirector.playGameSet(head.title, head.scoreLine, head.isColdGame);
        changed = true;
      }
      if (!transitionDirector.isActive()) {
        presentationQueue.shift();
        changed = true;
        continue;
      }
      break;
    }
    if (head.kind === 'game_over') {
      presentationQueue.shift();
      showGameOverModal();
      changed = true;
      break;
    }
    if (head.kind === 'next_batter') {
      presentationQueue.shift();
      emoteCtrl.showBroadcast(t('transAtBat'), `#${head.orderNum} ${head.batterName}`, '#f4c41c', 2200);
      changed = true;
      continue;
    }
  }
  if (
    presentationQueue.length === 0 &&
    !transitionDirector.isActive() &&
    !isActivePlayMotion() &&
    (visualHalf !== match.half || visualInning !== match.inning)
  ) {
    visualInning = match.inning;
    visualHalf = match.half;
    syncVisualBatterHandedness();
    changed = true;
  }
  if (changed) {
    updateHudAndDocks();
  }
}

// --- i18n, Touch Batting & v2 Presentation Preferences ---
type TouchSwingMode = 'drag_release' | 'instant_tap';
type CursorOffsetLevel = 'low' | 'mid' | 'high';
const TOUCH_SWING_KEY = 'capbaseball_touch_swing_v1';
const CURSOR_OFFSET_KEY = 'capbaseball_cursor_offset_v1';
const TRANS_SPEED_KEY = 'capbaseball_trans_speed_v1';
const FX_ENABLED_KEY = 'capbaseball_fx_v1';
const EMOTE_SFX_KEY = 'capbaseball_emote_sfx_v1';

let localePref: LocalePref = loadLocalePref();
let locale: Locale = getActiveLocale(localePref);
let t = createTranslator(locale);
let touchSwingMode: TouchSwingMode = (() => {
  try {
    const v = localStorage.getItem(TOUCH_SWING_KEY);
    if (v === 'drag_release' || v === 'instant_tap') return v;
  } catch {
    // ignore storage errors
  }
  return 'drag_release';
})();
let cursorOffsetLevel: CursorOffsetLevel = (() => {
  try {
    const v = localStorage.getItem(CURSOR_OFFSET_KEY);
    if (v === 'low' || v === 'mid' || v === 'high') return v;
  } catch {
    // ignore
  }
  return 'mid';
})();
const initialTransSpeed: TransitionSpeed = (() => {
  try {
    return localStorage.getItem(TRANS_SPEED_KEY) === 'compact' ? 'compact' : 'normal';
  } catch {
    return 'normal';
  }
})();
const initialFxEnabled: boolean = (() => {
  try {
    return localStorage.getItem(FX_ENABLED_KEY) !== '0';
  } catch {
    return true;
  }
})();
const initialEmoteSfx: boolean = (() => {
  try {
    return localStorage.getItem(EMOTE_SFX_KEY) !== '0';
  } catch {
    return true;
  }
})();

const transitionDirector = new TransitionDirector(
  {
    layer: document.getElementById('v2-transition-layer') as HTMLElement,
    badge: document.getElementById('v2-trans-badge') as HTMLElement,
    title: document.getElementById('v2-trans-title') as HTMLElement,
    sub: document.getElementById('v2-trans-sub') as HTMLElement,
    art: document.getElementById('v2-trans-art') as HTMLElement,
  },
  { speed: initialTransSpeed, fxEnabled: initialFxEnabled },
);

const emoteCtrl = new EmoteController(
  {
    dock: document.getElementById('chat-hub') as HTMLElement,
    toggleBtn: document.getElementById('btn-chat-toggle') as HTMLButtonElement,
    tray: document.getElementById('chat-tray') as HTMLElement,
    bubble: document.getElementById('chat-bubble') as HTMLElement,
  },
  (id) => {
    if (isOnline || spectating) {
      onlineClient.sendEmote(id);
    }
  },
  () => sfx.playUmpireTone('ball'),
);
emoteCtrl.sfxEnabled = initialEmoteSfx;

// Wire 4-tab Settings navigation
const settingsTabButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-set-tab]'));
const settingsPanes = Array.from(document.querySelectorAll<HTMLElement>('[data-set-pane]'));
function selectSettingsTab(target: string): void {
  for (const b of settingsTabButtons) {
    const active = b.dataset.setTab === target;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', String(active));
  }
  for (const p of settingsPanes) {
    p.hidden = p.dataset.setPane !== target;
  }
}
for (const tabBtn of settingsTabButtons) {
  tabBtn.addEventListener('click', () => {
    if (tabBtn.dataset.setTab) selectSettingsTab(tabBtn.dataset.setTab);
  });
}

function getLocalizedPitchName(pitchId: PitchId): string {
  const map: Record<PitchId, DictKey> = {
    straight: 'pitchStraight',
    cutter: 'pitchCutter',
    fork: 'pitchFork',
    changeup: 'pitchChangeup',
    knuckle: 'pitchKnuckle',
    shuuto: 'pitchShuuto',
  };
  return t(map[pitchId]);
}

function applyLocaleToDom(): void {
  document.documentElement.lang = locale;
  setLanguage.value = localePref;
  setTouchSwing.value = touchSwingMode;
  setCursorOffset.value = cursorOffsetLevel;
  setTransitionSpeed.value = transitionDirector.config.speed;
  setFx.checked = transitionDirector.config.fxEnabled;
  setEmoteSfx.checked = emoteCtrl.sfxEnabled;
  for (const el of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset.i18n as DictKey | undefined;
    if (key) el.textContent = t(key);
  }
  for (const el of document.querySelectorAll<HTMLInputElement>('[data-i18n-placeholder]')) {
    const key = el.dataset.i18nPlaceholder as DictKey | undefined;
    if (key) el.placeholder = t(key);
  }
  btnSwingType.textContent = powerSwing ? t('btnPower') : t('btnNormal');
  btnSound.textContent = sfx.isMuted() ? t('btnMute') : t('btnSfx');
  btnMuteEmotes.textContent = emoteCtrl.mutedOpponent ? t('btnUnmuteEmotes') : t('btnMuteEmotes');
  topOnlineText.textContent = onlineClient.connected
    ? `${t('livePrefix')} ${lastOnlineCount}`
    : t('netOfflineMode');
  updateStandbyToggleBtn();
  updateNickGreeting();
  pitchSelectedNameEl.textContent = getLocalizedPitchName(selectedPitch);
  updateModeSwitchUi();
  if (phase === 'idle') {
    btnThrow.textContent = isPlayCallActive() ? t('btnWait') : t('btnHoldToPitch');
  }
  transitionDirector.setLabels({
    playBall: t('transPlayBall'),
    changeSides: t('transChangeSides'),
    tieBreakerBadge: t('transTieBreaker'),
    out: t('transOut'),
    strikeOut: t('callStrikeOut'),
    walkOffBadge: t('transWalkOff'),
    bigFlyBadge: t('transBigFly'),
    coldGameBadge: t('labelColdGame'),
    finalBadge: t('transFinal'),
    atBatPrefix: t('transAtBat'),
    formatInning: (half, inn) => formatInningHalf(locale, half, inn),
  });
  emoteCtrl.setLabels(
    {
      nice: t('emoteNice'),
      gg: t('emoteGg'),
      hr: t('emoteHr'),
      fire: t('emoteFire'),
      clap: t('emoteClap'),
      sweat: t('emoteSweat'),
      k: t('emoteK'),
      wow: t('emoteWow'),
    },
    {
      title: t('chatHubTitle'),
      broadcastTag: t('chatBroadcastTag'),
      systemTag: t('chatSystemTag'),
      cooldownHint: t('chatCooldownHint'),
      offlineNote: t('chatOfflineNote'),
      emptyLog: t('chatEmptyLog'),
    },
  );
  renderSpringMeterUi();
  updateHudAndDocks();
}

// --- Lineups (1/3/5 = #99 NastYboY LF/C/RF LHB; 2/4 = #18 Skywalker P/DH RHB) ---
const AWAY_LINEUP: PlayerSlot[] = [
  { id: 'away-1', name: 'NastYboY #99', position: 'LF', number: 99, handedness: 'left', avatar: 'nastyboy' },
  { id: 'away-2', name: 'Skywalker #18', position: 'P', number: 18, handedness: 'right', avatar: 'skywalker' },
  { id: 'away-3', name: 'NastYboY #99', position: 'C', number: 99, handedness: 'left', avatar: 'nastyboy' },
  { id: 'away-4', name: 'Skywalker #18', position: 'DH', number: 18, handedness: 'right', avatar: 'skywalker' },
  { id: 'away-5', name: 'NastYboY #99', position: 'RF', number: 99, handedness: 'left', avatar: 'nastyboy' },
];

const HOME_LINEUP: PlayerSlot[] = [
  { id: 'home-1', name: 'NastYboY #99', position: 'LF', number: 99, handedness: 'left', avatar: 'nastyboy' },
  { id: 'home-2', name: 'Skywalker #18', position: 'P', number: 18, handedness: 'right', avatar: 'skywalker' },
  { id: 'home-3', name: 'NastYboY #99', position: 'C', number: 99, handedness: 'left', avatar: 'nastyboy' },
  { id: 'home-4', name: 'Skywalker #18', position: 'DH', number: 18, handedness: 'right', avatar: 'skywalker' },
  { id: 'home-5', name: 'NastYboY #99', position: 'RF', number: 99, handedness: 'left', avatar: 'nastyboy' },
];

// --- Game State ---
type PlayPhase =
  | 'idle'
  | 'pitch_meter'
  | 'windup'
  | 'pitch_flight'
  | 'awaiting_result'
  | 'batted_flight'
  | 'result';
type Role = 'pitcher' | 'batter' | 'spectate';

const onlineClient = new OnlineClient();
let isOnline = false;
let spectating = false;
let onlineModeChoice: OnlineMode = 'quick3';
let selectedFriendMode: OnlineMode = 'quick3';
let onlineSide: OnlineSide | null = null;
let cpuPlayerSide: OnlineSide = 'home';
let onlineRoomCode: string | null = null;
let onlineSpectatorCount = 0;
let onlinePitchSeq = 1;
let onlineTurnState: TurnState = 'awaiting_pitch';
/** Why the losing side dropped, from match_over (server-classified); null when unknown. */
let disconnectCause: string | null = null;

function disconnectWinText(): string {
  const base = t('labelDisconnectWin');
  const cause =
    disconnectCause === 'network_lost'
      ? t('discCauseNetwork')
      : disconnectCause === 'page_left'
        ? t('discCausePageLeft')
        : disconnectCause === 'client_closed'
          ? t('discCauseClosed')
          : disconnectCause === 'dead_pong'
            ? t('discCauseDeadPong')
            : disconnectCause && disconnectCause !== 'unknown'
              ? t('discCauseOther')
              : '';
  return cause ? `${base}（${cause}）` : base;
}
let onlineWaitingQueue = false;
let queueElapsedSec = 0;
let visualInning = 1;
let visualHalf: 'top' | 'bottom' = 'top';
let lastReportedActivity: ClientPageActivity | null = null;
let lastReportedHidden = false;

function syncClientActivity(force = false): void {
  if (!onlineClient.connected) return;
  let act: ClientPageActivity = 'title';
  if (!onTitleScreen && !isOnline) {
    if (match.mode === 'practice_bat') act = 'practice_bat';
    else if (match.mode === 'practice_pitch') act = 'practice_pitch';
    else act = 'cpu_match';
  }
  const hidden = document.visibilityState === 'hidden';
  if (!force && act === lastReportedActivity && hidden === lastReportedHidden) return;
  lastReportedActivity = act;
  lastReportedHidden = hidden;
  onlineClient.reportActivity(act, hidden);
}
let serverUpdateAtMs: number | null = null;
let lastPreUpdateRenderedSec = -999;

interface ClientMatchOffer {
  offerId: string;
  opponentName: string;
  mode: OnlineMode;
  timeoutSec: number;
  visible: boolean;
  shownAtMs: number;
  expiresAtMs: number;
}
let pendingMatchOffer: ClientMatchOffer | null = null;
let lastOfferRenderedSec = -1;
/** Session-wide opt-out: players in CPU/practice are auto-registered in online standby until they explicitly decline, time out, or toggle OFF in Menu. */
let standbyOptedOut = false;
let standbyPriorityMode = false;
let standbyEntryNoticeShown = false;

function updateStandbyToggleBtn(): void {
  const on = !standbyOptedOut;
  btnStandbyToggle.setAttribute('aria-pressed', on ? 'true' : 'false');
  btnStandbyToggle.textContent = on ? t('btnStandbyOn') : t('btnStandbyOff');
}

function syncStandbyRegistration(showGentleNotice = false): void {
  updateStandbyToggleBtn();
  if (isOnline || spectating || onTitleScreen) return;
  if (standbyOptedOut) {
    if (pendingMatchOffer) {
      const id = pendingMatchOffer.offerId;
      hideMatchOfferToast();
      if (onlineClient.connected) onlineClient.replyMatchOffer(id, false);
    }
    if (onlineClient.connected) onlineClient.leaveStandby();
    return;
  }
  if (onlineClient.connected) {
    if (!onlineClient.isServerBusy && !onlineClient.isUnstable) {
      onlineClient.joinStandby(onlineModeChoice, standbyPriorityMode);
      if (showGentleNotice && !standbyEntryNoticeShown) {
        standbyEntryNoticeShown = true;
        emoteCtrl.showSystem(t('standbyAutoTitle'), t('standbyAutoSub'), '#38bdf8', 3200);
      }
    }
  } else {
    void onlineClient.connect(getOnlinePlayerName(), 4500).catch(() => {});
  }
}

function hideMatchOfferToast(): void {
  pendingMatchOffer = null;
  lastOfferRenderedSec = -1;
  matchOfferToast.hidden = true;
}

function setServerUpdateCountdown(updateAtMs: number | null | undefined, countdownSec?: number): void {
  if (typeof updateAtMs === 'number' && updateAtMs > 0) {
    serverUpdateAtMs = updateAtMs;
  } else if (typeof countdownSec === 'number' && countdownSec >= 0) {
    serverUpdateAtMs = Date.now() + countdownSec * 1000;
  } else {
    return;
  }
  lastPreUpdateRenderedSec = -999;
  updatePreUpdateBannerUi();
}

function updatePreUpdateBannerUi(): void {
  if (serverUpdateAtMs === null) {
    preUpdateBanner.hidden = true;
    return;
  }
  const remSec = Math.max(0, Math.ceil((serverUpdateAtMs - Date.now()) / 1000));
  if (remSec === lastPreUpdateRenderedSec && !preUpdateBanner.hidden) return;
  lastPreUpdateRenderedSec = remSec;
  preUpdateBanner.hidden = false;
  if (remSec > 0) {
    const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
    const ss = String(remSec % 60).padStart(2, '0');
    preUpdateText.textContent = `${t('preUpdatePrefix')} ${mm}:${ss} ${t('preUpdateSuffix')}`;
  } else {
    preUpdateText.textContent = t('preUpdateNow');
  }
}
let pendingOnlineResult: PitchResultMsg | null = null;
let queuedOnlinePitchResult: PitchResultMsg | null = null;
let onlineNoSwingSentForSeq = 0;

let match: MatchState = createMatch('quick3', {
  awayName: '中正黑',
  homeName: '中正黃',
  awayLineup: AWAY_LINEUP,
  homeLineup: HOME_LINEUP,
});
let onTitleScreen = true;
let phase: PlayPhase = 'idle';
let difficulty = 3;
let showGuideRing = true;
let showBreakPreview = true;
let strikeZoneAlpha = 1;

let selectedPitch: PitchId = 'straight';
let speedKmh = PITCH_SPECS.straight.defaultSpeedKmh;
let pitchTarget = { x: 0, y: 0.72 };
let breakDeltaField: { dx: number; dy: number } | null = null;
let previewRibbon: SpeedRibbonData<FieldV3> | null = null;
let previewDirty = false;
let lastPreviewAtMs = 0;
let lastPreviewTargetX = 999;
let lastPreviewTargetY = 999;
let lastPreviewPitchId: PitchId | null = null;

let batCursor = { x: 0, y: 0.72 };
let batterHandedness: 'left' | 'right' = 'left';
let teamBatterHandedness: Record<'away' | 'home', 'left' | 'right'> = { away: 'left', home: 'left' };
let lastAutoLineupKey = '';
let powerSwing = false;

function isActivePlayMotion(): boolean {
  return (
    phase === 'windup' ||
    phase === 'pitch_flight' ||
    phase === 'batted_flight' ||
    phase === 'result' ||
    catcherReturn.active ||
    stoppedRetrieve.active ||
    catchCamHold.active ||
    Boolean(pendingOnlineResult) ||
    Boolean(queuedOnlinePitchResult) ||
    Boolean(absReplay?.active) ||
    wildCapRoll.active
  );
}

function syncVisualBatterHandedness(): void {
  // Handedness is strictly tied to the player in the lineup:
  // #99 NastYboY = left-handed (LHB), #18 Skywalker = right-handed (RHB).
  const awaySlot = match.away.lineup[match.away.batterIndex % match.away.lineup.length];
  const homeSlot = match.home.lineup[match.home.batterIndex % match.home.lineup.length];
  if (awaySlot) teamBatterHandedness.away = getSlotHandedness(awaySlot);
  if (homeSlot) teamBatterHandedness.home = getSlotHandedness(homeSlot);

  const activeVisualSide: 'away' | 'home' = visualHalf === 'top' ? 'away' : 'home';
  batterHandedness = teamBatterHandedness[activeVisualSide];

  if (isOnline && !spectating && onlineSide) {
    const myHand = teamBatterHandedness[onlineSide];
    const key = `${onlineSide}:${(onlineSide === 'away' ? match.away : match.home).batterIndex}:${myHand}`;
    if (key !== lastAutoLineupKey) {
      lastAutoLineupKey = key;
      onlineClient.setBatterSide(myHand === 'right' ? 'R' : 'L');
    }
  } else {
    const team = activeVisualSide === 'away' ? match.away : match.home;
    lastAutoLineupKey = `${activeVisualSide}:${team.batterIndex % team.lineup.length}`;
  }
}

interface FieldingFxInstance {
  pos: FieldV3;
  kind: 'catch_pop' | 'dive_dust';
  elapsedSec: number;
  durationSec: number;
}
let fieldingFxList: FieldingFxInstance[] = [];

function spawnFieldingFx(pos: FieldV3, kind: 'catch_pop' | 'dive_dust'): void {
  fieldingFxList.push({
    pos: [pos[0], pos[1], pos[2]],
    kind,
    elapsedSec: 0,
    durationSec: kind === 'catch_pop' ? 0.56 : 0.64,
  });
}

let wildCamHoldTimer = 0;
let batterVisualAlpha = 1.0;
let cpuAtBatBallEmoteSent = false;

const catchCamHold = {
  active: false,
  pos: [0, 0.4, -9.0] as FieldV3,
  timer: 0,
};

const stoppedRetrieve = {
  active: false,
  pickedUp: false,
  target: [0, 0, 0] as FieldV3,
  elapsedSec: 0,
};

const wildCapRoll = {
  active: false,
  elapsedSec: 0,
  durationSec: 1.48,
  pos: [0, 0.2, 0.4] as [number, number, number],
  vel: [1.35, -0.95, 2.75] as [number, number, number],
  bounces: 0,
  crossedPassLine: false,
  crossX: 0,
};

function startWildCapVisuals(plateX: number, plateY: number, isUncaughtThird: boolean, isPassedBall: boolean): void {
  catcherReturn.active = false;
  const sideDir = Math.abs(plateX) > 0.08 ? Math.sign(plateX) : (isPassedBall ? -1 : 1);
  const holdSec = isUncaughtThird ? 1.60 : 1.48;
  // Trigger exclusive Catcher (#99 NastYboY) wild-pitch / passed-ball dive behind home plate!
  catcherFielder.pos[0] = Math.max(-1.4, Math.min(1.4, plateX * 0.35));
  catcherFielder.pos[1] = 0;
  catcherFielder.pos[2] = 0.95;
  catcherFielder.anim = 'catch_wp';
  catcherFielder.animTime = 0;
  catcherFielder.diveTimer = holdSec;
  // Rear-view center kneel-block sprite: keep flipX false so back number #99 never mirrors backwards
  catcherFielder.flipX = false;

  // Smoothly pull camera backward & higher behind PASS_LINE_Z so Home Plate, Catcher dive, and pass line crossing are framed!
  wildCamHoldTimer = holdSec;
  cam.setFollowTarget(null);
  cam.setWildPitchTarget([catcherFielder.pos[0] + sideDir * 0.45, Math.max(0.25, plateY * 0.5), 1.65]);
  spawnFieldingFx([catcherFielder.pos[0], 0.02, catcherFielder.pos[2]], 'dive_dust');

  const useCurrentCap = capVisible && capPos[2] <= 1.35;
  wildCapRoll.active = true;
  wildCapRoll.elapsedSec = 0;
  wildCapRoll.durationSec = holdSec;
  wildCapRoll.bounces = 0;
  wildCapRoll.crossedPassLine = false;
  wildCapRoll.crossX = 0;
  wildCapRoll.pos = useCurrentCap
    ? [capPos[0], Math.max(0.08, capPos[1]), Math.max(0.45, capPos[2])]
    : [catcherFielder.pos[0] + sideDir * 0.25, Math.max(0.16, Math.min(0.65, plateY)), 1.05];
  wildCapRoll.vel = [
    sideDir * (1.15 + Math.min(0.55, Math.abs(plateX))),
    plateY < 0.22 ? 1.45 : -0.95,
    isUncaughtThird ? 3.85 : 3.55,
  ];
  capVisible = true;
}

function enqueueWildPlayBanner(
  kind: 'uncaught_3rd' | 'wild_pitch' | 'passed_ball',
  batterName: string,
  customSub?: string,
  pauseSec = 0.9, // let the catcher's block / miss play before the card (ABS replays pass 0)
): void {
  if (match.isGameOver) return;
  if (pauseSec > 0) presentationQueue.push({ kind: 'brief_pause', remainingSec: pauseSec });
  if (kind === 'uncaught_3rd') {
    presentationQueue.push({
      kind: 'wild_play',
      badge: t('transWildPlay'),
      title: t('callUncaught3rd'),
      sub: customSub ?? `${batterName} · ${t('callDropped3rd')}`,
    });
  } else if (kind === 'passed_ball') {
    presentationQueue.push({
      kind: 'wild_play',
      badge: t('transWildPlay'),
      title: t('callPassedBall'),
      sub: customSub ?? t('callPassedBallSub'),
    });
  } else {
    presentationQueue.push({
      kind: 'wild_play',
      badge: t('transWildPlay'),
      title: t('callWildPitch'),
      sub: customSub ?? t('callWildPitchSub'),
    });
  }
}

function enqueueGameOverPresentation(walkOffSub?: string): void {
  if (match.mercyTriggered) {
    const winTeam = match.winner === 'away' ? match.away.name : match.home.name;
    presentationQueue.push({
      kind: 'game_set',
      title: winTeam,
      scoreLine: `${match.away.totalRuns} — ${match.home.totalRuns}`,
      isColdGame: true,
    });
  } else if (walkOffSub) {
    presentationQueue.push({
      kind: 'big_hit',
      title: t('callWalkOff'),
      sub: walkOffSub,
      isWalkOff: true,
    });
  }
  presentationQueue.push({ kind: 'game_over' });
}

function enqueuePostAbsOutcome(opts: {
  overturned: boolean;
  outcome: AbsOutcomeKind;
  wildKind: 'wild_pitch' | 'passed_ball' | null;
  prevBatterIdx: number;
  prevBatterName: string;
}): void {
  const { overturned, outcome, wildKind, prevBatterIdx, prevBatterName } = opts;
  let walkOffSub: string | undefined;

  if (outcome === 'UNCAUGHT_THIRD_STRIKE') {
    if (match.isGameOver && !match.mercyTriggered) {
      walkOffSub = `${prevBatterName} · ${t('callUncaught3rd')}`;
    } else {
      enqueueWildPlayBanner('uncaught_3rd', prevBatterName, undefined, 0);
    }
  } else if (outcome === 'STRIKEOUT') {
    if (!match.isGameOver) {
      presentationQueue.push({ kind: 'strikeout', batterName: prevBatterName });
    }
  } else if (outcome === 'WALK') {
    if (match.isGameOver && !match.mercyTriggered) {
      walkOffSub = wildKind ? t('callAbsWalkWildSub') : `${prevBatterName} · ${t('callWalk')}`;
    } else if (!match.isGameOver) {
      presentationQueue.push({
        kind: 'walk',
        badge: t('transWalkBadge'),
        title: t('callWalk'),
        sub: wildKind ? t('callAbsWalkWildSub') : `${prevBatterName} · ${t('callBaseOnBalls')}`,
      });
    }
  } else if (outcome === 'PASSED_BALL') {
    if (match.isGameOver && !match.mercyTriggered) {
      walkOffSub = overturned ? t('callAbsPassedBallSub') : t('callPassedBall');
    } else {
      enqueueWildPlayBanner('passed_ball', prevBatterName, overturned ? t('callAbsPassedBallSub') : undefined, 0);
    }
  } else if (outcome === 'WILD_PITCH') {
    if (match.isGameOver && !match.mercyTriggered) {
      walkOffSub = overturned ? t('callAbsWildPitchSub') : t('callWildPitch');
    } else {
      enqueueWildPlayBanner('wild_pitch', prevBatterName, overturned ? t('callAbsWildPitchSub') : undefined, 0);
    }
  } else if (outcome === 'OUT_OVERTURNED' && !match.isGameOver) {
    presentationQueue.push({
      kind: 'overturned_continue',
      badge: t('transOverturnBadge'),
      title: t('callOverturnedContinueTitle'),
      sub: t('callOverturnedContinueSub'),
    });
  }

  const inningChanged = match.inning !== visualInning || match.half !== visualHalf;
  if (inningChanged && !match.isGameOver) {
    presentationQueue.push({
      kind: 'inning_change',
      inning: match.inning,
      half: match.half,
      awayRuns: match.away.totalRuns,
      homeRuns: match.home.totalRuns,
      isTieBreaker: isTieBreakerInning(match),
    });
  } else if (match.isGameOver) {
    enqueueGameOverPresentation(walkOffSub);
  } else {
    const curBatting = match.half === 'top' ? match.away : match.home;
    if (curBatting.batterIndex !== prevBatterIdx) {
      const nextB = getCurrentBatter(match);
      presentationQueue.push({ kind: 'next_batter', orderNum: curBatting.batterIndex + 1, batterName: nextB.name });
    }
  }
}

type SpringZone = 'SOFT' | 'BEST' | 'OVER';
type SpringStage = 'idle' | 'charging' | 'rebounding' | 'locked';

const springMeter = {
  stage: 'idle' as SpringStage,
  charge: 0,       // 0..1 compression while holding
  overOsc: 0,      // oscillation phase when held at max compression
  pos: 0,          // 0..1 current needle position along SOFT -> BEST -> OVER
  peak: 0,         // 0..1 apex position reached after releasing the spring
  reboundTime: 0,
  reboundDur: 0.4,
  lockTimer: 0,
  bestIndicateTime: -1,
};
let pitcherFrame = 0;
let windupTime = 0;
let pitchFlightTime = 0;
let activePitch: PitchTrajectoryResult | null = null;
let cpuSwingPlan: CpuSwingPlan | null = null;
let cpuAutoPitchTimer = 0;

const SWING_LOAD_SEC = 0.035;
const SWING_EARLY_SEC = 0.030;
const SWING_LEAD_SEC = SWING_LOAD_SEC + SWING_EARLY_SEC; // 65ms crisp swing buildup

let batterAnim: BatterAnim = 'ready';
let batterAnimTime = 0;
let batterSwungThisPitch = false;
let swingChecked = false;
let swingLockedBatPos = { x: 0, y: 0.72 };
let swingTargetContactTimeSec = 0;

let activeBatted: BattedCapResult | null = null;
let activeCatchInfo: CatchInfo | null = null;
let bobbledTriggered = false;
let preCatchTriggered = false;
let battedFlightTime = 0;
let battedCaughtInAir = false;
let battedBouncesPlayed = 0;
let battedFencePlayed = false;
let battedHrBurstPlayed = false;

interface BounceRing {
  pos: FieldV3;
  ageSec: number;
  maxAgeSec: number;
  infield: boolean;
}
let bounceRings: BounceRing[] = [];

let touchRing: { pos: FieldV3; handled: boolean; ageSec: number; maxAgeSec: number } | null = null;

/** Same verdict the match will apply: only an out counts as red. */
function battedIsOut(): boolean {
  return activeBatted !== null && judgeBattedCap(activeBatted, { caughtInAir: Boolean(activeCatchInfo?.caught) }) === 'OUT';
}

function startTouchRing(pos: FieldV3): void {
  touchRing = { pos: [pos[0], 0.015, pos[2]], handled: battedIsOut(), ageSec: 0, maxAgeSec: 0.8 };
}

let ringLanded = false;
let ringOutfield = false;
let ringEndAtMs = 0;
let ringLastPos: FieldV3 = [0, 0, 0];

/** Ring under the ball from its first floor touch until fielding ends: red = handled (caught/blocked/picked up), green = not handled. */
function getFieldingRing(): { pos: FieldV3; handled: boolean } | null {
  const inFlight = phase === 'batted_flight' && capVisible && activeBatted !== null && !battedCaughtInAir;
  if (!inFlight && !stoppedRetrieve.active) {
    ringLanded = false;
    ringOutfield = false;
    ringEndAtMs = 0;
    return null;
  }
  if (!ringLanded) {
    const touched = battedBouncesPlayed > 0 || (activeBatted?.firstLandingPos != null && battedFlightTime > 0.25);
    if (stoppedRetrieve.active || (inFlight && touched && capPos[1] <= 0.12)) ringLanded = true;
    else return null;
  }
  const picked = stoppedRetrieve.pickedUp;
  if (picked && ringEndAtMs === 0) ringEndAtMs = performance.now() + 600;
  if (ringEndAtMs !== 0 && performance.now() > ringEndAtMs) return null;
  if (!picked) ringLastPos = stoppedRetrieve.active ? stoppedRetrieve.target : capPos;
  // Rule 5.07 A1: touching fair outfield floor makes it a hit, so the ring turns green for good.
  if (capPos[1] <= 0.12 && isOutfield(ringLastPos[0], ringLastPos[2])) ringOutfield = true;
  const handled = battedIsOut() && !ringOutfield;
  return { pos: [ringLastPos[0], 0.015, ringLastPos[2]], handled };
}
let fenceImpact: { pos: FieldV3; ageSec: number; maxAgeSec: number } | null = null;
let hrBurst: { pos: FieldV3; ageSec: number; maxAgeSec: number } | null = null;
let fenceFlashAngle: number | undefined = undefined;
let fenceFlashAlpha = 0;
let totalBounceEvents = 0;
let totalFenceHits = 0;
let totalHrBursts = 0;

let absPromptTimer = 0;
let absPromptMaxTimer = 2.5;
let oppAbsWaitTimer = 0;
let absReplay: AbsReplayState | null = null;
const ONLINE_MENU_TIMEOUT_SEC = 20;
let onlineMenuTimerSec = 0;
let onlinePausedSides: OnlineSide[] = [];
let onlinePauseRemainingSec = 0;
let onlineOpponentDisconnected = false;
let lastSentOnlineMenuPaused = false;
let pitchClockSec = 15;
let pitchClockLastWhole = 15;
let detectedServerVersion: string | null = null;
let updateBannerDismissed = false;

function isOnlineMenuTimerActive(): boolean {
  return isOnline && !spectating && !onTitleScreen && !match.isGameOver;
}

function isOnlineMatchFrozen(): boolean {
  return isOnline && (onlinePausedSides.length > 0 || onlineOpponentDisconnected);
}

function syncOnlineMenuPauseState(): void {
  const shouldPause =
    isOnlineMenuTimerActive() && (menuDialog.open || rulesDialog.open || settingsDialog.open);
  if (shouldPause !== lastSentOnlineMenuPaused) {
    lastSentOnlineMenuPaused = shouldPause;
    if (onlineClient.connected) {
      onlineClient.sendMenuPause(shouldPause);
    }
  }
}

function resetOnlineFreezeState(): void {
  onlinePausedSides = [];
  onlinePauseRemainingSec = 0;
  onlineOpponentDisconnected = false;
  lastSentOnlineMenuPaused = false;
  oppAbsWaitTimer = 0;
}

function updateOnlineMenuTimerUi(): void {
  const show = isOnlineMenuTimerActive() && menuDialog.open && onlineMenuTimerSec > 0;
  menuOnlineTimerEl.hidden = !show;
  if (!show) return;
  const whole = Math.max(1, Math.ceil(onlineMenuTimerSec));
  menuOnlineTimerEl.textContent = `${t('onlineMenuTimerPrefix')} ${whole}${t('onlineMenuTimerSuffix')}`;
  menuOnlineTimerEl.dataset.urgent = String(whole <= 5);
}

const IS_DEV_MODE = Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);

function handleServerVersion(serverVer: string | null | undefined): void {
  if (!serverVer || !CLIENT_BUILD_VERSION) return;
  if (IS_DEV_MODE) return;
  if (serverVer !== CLIENT_BUILD_VERSION) {
    if (detectedServerVersion && serverVer !== detectedServerVersion) {
      updateBannerDismissed = false;
    }
    detectedServerVersion = serverVer;
    serverUpdateAtMs = null;
    preUpdateBanner.hidden = true;
    if (!updateBannerDismissed) {
      updateBanner.hidden = false;
    }
  }
}

async function pollHealthVersion(): Promise<void> {
  if (IS_DEV_MODE || !CLIENT_BUILD_VERSION) return;
  if (document.visibilityState === 'hidden') return;
  try {
    const url = new URL('./health', window.location.href);
    url.searchParams.set('_t', String(Date.now()));
    const res = await fetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) return;
    const data = (await res.json()) as { version?: string | null; draining?: boolean; updateAtMs?: number | null };
    handleServerVersion(data.version);
    if (data.draining && typeof data.updateAtMs === 'number' && data.updateAtMs > 0) {
      setServerUpdateCountdown(data.updateAtMs);
    }
  } catch {
    // ignore transient offline errors
  }
}

function isTieBreakerInning(m: MatchState): boolean {
  return m.mode === 'tiebreak' || m.inning > m.regulationInnings;
}

function getOnlineModeLabel(mode: OnlineMode): string {
  return t(mode === 'tiebreak' ? 'modeTagTiebreak' : 'modeTagQuick3');
}

function updateModeSwitchUi(): void {
  for (const btn of friendModeSwitch.querySelectorAll<HTMLButtonElement>('[data-friend-mode]')) {
    const active = btn.dataset.friendMode === selectedFriendMode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function resetFriendCreateUi(): void {
  btnRoomCreate.hidden = false;
  friendCreateOptions.hidden = true;
  roomCreatedBox.hidden = true;
}

function formatQueueStatusText(secs: number): string {
  return `${t('queueFinding')} (${getOnlineModeLabel(onlineModeChoice)}) 0:${String(secs).padStart(2, '0')}...`;
}

function isPitchClockEnabled(): boolean {
  if (onTitleScreen || match.isGameOver) return false;
  if (isOnline || spectating) return true;
  return (
    match.mode === 'quick3' ||
    match.mode === 'tiebreak' ||
    match.mode === 'official6' ||
    match.mode === 'hotseat2p'
  );
}

function updatePitchClockUi(running: boolean): void {
  const enabled = isPitchClockEnabled();
  sbPitchClockEl.hidden = !enabled;
  if (!enabled) return;
  const whole = Math.max(0, Math.ceil(pitchClockSec));
  sbPitchClockEl.textContent = String(whole);
  const urgent = running && whole <= 5;
  sbPitchClockEl.dataset.urgent = String(urgent);
  sbPitchClockEl.classList.toggle('urgent', urgent);
  sbPitchClockEl.dataset.paused = String(!running);
}

function resetPitchClock(): void {
  pitchClockSec = getPitchClockSeconds(match);
  pitchClockLastWhole = Math.ceil(pitchClockSec);
  updatePitchClockUi(false);
}

btnUpdateRefresh.addEventListener('click', () => {
  window.location.reload();
});
btnUpdateDismiss.addEventListener('click', () => {
  updateBannerDismissed = true;
  updateBanner.hidden = true;
});

let capPos: FieldV3 = [0, 1.18, -8.87];
let capNormalField: FieldV3 = [0, 1, 0];
let capTrail: FieldV3[] = [];
let capVisible = false;

let hitFx: { active: boolean; pos: FieldV3; kind: 'hit' | 'hr_burst'; elapsedSec: number } | null = null;
let resultDelayTimer = 0;
let lastCallLabel = 'READY';
let lastPitchTelemetry = 'READY';
let pendingPitchTelemetry = '';

const outfielders = createOutfielders();
const pitcherFielder = createPitcherFielder();
const catcherFielder = createCatcherFielder();
const allFielders: OutfielderActor[] = [...outfielders, pitcherFielder, catcherFielder];

function findFielderActor(info: CatchInfo | null): OutfielderActor | undefined {
  if (!info) return undefined;
  if (info.fielderId) {
    return allFielders.find((f) => f.id === info.fielderId);
  }
  if (typeof info.fielderIndex === 'number') {
    return allFielders[info.fielderIndex];
  }
  return undefined;
}
const cam = new GameCamera();
let sprites: SpriteBank = {
  ready: false,
  pitcherYellow: null,
  pitcherBlack: null,
  pitcherFieldYellow: null,
  pitcherFieldBlack: null,
  pitcherFieldAtlas: null,
  pitcherMeta: { frames: 60, fps: 24, w: 113, h: 113, baseline_y: 112, release_frame: 30, idle_frame: 0 },
  fielderYellow: null,
  fielderBlack: null,
  fielderAtlas: null,
  batterRealHome: null,
  batterRealAway: null,
  batterRealMeta: {
    frames: 10,
    w: 148,
    h: 114,
    baseline_y: 112,
    anchor_x: 62,
    natural_handedness: 'left',
    anims: {
      ready: [0, 1, 2, 1],
      load: [3],
      swing_early: [4],
      swing_contact: [4, 5],
      follow_through: [6, 7, 8, 9],
    },
  },
  batter18Home: null,
  batter18Away: null,
  batter18Meta: {
    frames: 10,
    w: 148,
    h: 114,
    baseline_y: 112,
    anchor_x: 86,
    natural_handedness: 'right',
    anims: {
      ready: [0, 1, 2, 1],
      load: [3],
      swing_early: [4],
      swing_contact: [4, 5],
      follow_through: [6, 7, 8, 9],
    },
  },
  fxHitImg: null,
  fxHitAtlas: null,
  fxFieldingImg: null,
  fxFieldingAtlas: null,
};

const keysPressed = new Set<string>();

// --- Helpers ---
function getCurrentRole(): Role {
  if (onTitleScreen || spectating) return 'spectate';
  // Roles follow the DISPLAYED half-inning so pitcher/batter controls, strike-zone previews and docks
  // only swap after the inning-change transition finishes (visualHalf catches up to match.half).
  if (isOnline && onlineSide) {
    const pitchingSide: OnlineSide = visualHalf === 'top' ? 'home' : 'away';
    return onlineSide === pitchingSide ? 'pitcher' : 'batter';
  }
  if (match.mode === 'practice_pitch') return 'pitcher';
  if (match.mode === 'practice_bat') return 'batter';
  if (match.mode === 'hotseat2p') {
    return phase === 'windup' || phase === 'pitch_flight' ? 'batter' : 'pitcher';
  }
  const pitchingSide: OnlineSide = visualHalf === 'top' ? 'home' : 'away';
  return cpuPlayerSide === pitchingSide ? 'pitcher' : 'batter';
}

function getPitchingTeamColor(): TeamColor {
  return visualHalf === 'top' ? 'yellow' : 'black';
}

function getBattingTeamColor(): TeamColor {
  return visualHalf === 'top' ? 'black' : 'yellow';
}

function evaluateSpring(
  rawValue: number,
  pitchId: PitchId,
): { zone: SpringZone; speedKmh: number; maxScatterM: number } {
  const v = Math.max(0, Math.min(1, rawValue));
  const spec = PITCH_SPECS[pitchId];
  const [minS, maxS] = spec.speedRangeKmh;
  const defS = spec.defaultSpeedKmh;
  const maxScatterM = springMaxScatterM(v);

  if (v <= SPRING_BEST_START) {
    const t = v / SPRING_BEST_START;
    return {
      zone: 'SOFT',
      speedKmh: Math.round(minS + (defS - minS) * t),
      maxScatterM,
    };
  }
  if (v <= SPRING_OVER_START) {
    const t = (v - SPRING_BEST_START) / (SPRING_OVER_START - SPRING_BEST_START);
    return {
      zone: 'BEST',
      speedKmh: Math.round(defS + (maxS - defS) * t),
      maxScatterM,
    };
  }
  const t = (v - SPRING_OVER_START) / (1 - SPRING_OVER_START);
  return {
    zone: 'OVER',
    speedKmh: Math.round(maxS + 3 * t),
    maxScatterM,
  };
}

function buildSpringCoilPath(startX: number, endX: number, coils = 10): string {
  const span = Math.max(5, endX - startX);
  const stepX = span / (coils * 2);
  let d = `M ${startX.toFixed(1)} 14`;
  for (let i = 1; i < coils * 2; i++) {
    const x = startX + stepX * i;
    const y = i % 2 === 1 ? 5 : 23;
    d += ` L ${x.toFixed(1)} ${y}`;
  }
  d += ` L ${endX.toFixed(1)} 14`;
  return d;
}

function renderSpringMeterUi(): void {
  const stage = springMeter.stage;
  springMeterEl.dataset.stage = stage;

  const restPlungerX = 32;
  let plungerX = restPlungerX;
  let coilColor = '#ffffff';
  let plungerColor = '#ffffff';
  let fillWidth = 0;
  let fillColor = 'rgba(7, 11, 20, 0.32)';
  let coils = 8;

  if (stage === 'idle') {
    springMeterEl.dataset.zone = 'IDLE';
    springTitleEl.textContent = t('springTitle');
    const [minS, maxS] = PITCH_SPECS[selectedPitch].speedRangeKmh;
    springReadoutEl.textContent = `${minS}–${maxS} km/h`;
    springNeedleEl.style.left = '16.0%';
    springPeakTrailEl.style.left = '16%';
    springPeakTrailEl.style.width = '0%';
  } else if (stage === 'charging') {
    const c = Math.max(0, Math.min(1, springMeter.charge));
    // Compress plunger tightly leftward (32 -> 9) inside the 0..16% spring pocket behind u = 0
    plungerX = restPlungerX - c * 23;
    fillWidth = Math.max(0, plungerX - 4);
    const estPeak = Math.max(0, Math.min(1, Math.pow(c, 0.95)));
    coilColor = estPeak > SPRING_OVER_START ? '#fda4af' : estPeak > SPRING_BEST_START ? '#ffe066' : '#e0f2fe';
    plungerColor = estPeak > SPRING_OVER_START ? '#fda4af' : estPeak > SPRING_BEST_START ? '#ffe066' : '#ffffff';
    fillColor = 'rgba(7, 11, 20, 0.48)';
    springMeterEl.dataset.zone = estPeak > SPRING_OVER_START ? 'OVER' : 'IDLE';
    springTitleEl.textContent = t('springCharging');
    springReadoutEl.textContent = `${Math.round(c * 100)}%`;
    springNeedleEl.style.left = `${(plungerX / 2).toFixed(1)}%`;
    springPeakTrailEl.style.left = '16%';
    springPeakTrailEl.style.width = '0%';
  } else {
    // Rebounding or Locked at Apex: plunger launches from u=0 (x=32, 16%) across the full SOFT - BEST - OVER spectrum!
    const p = Math.max(0, Math.min(1, springMeter.pos));
    const evalRes = evaluateSpring(p, selectedPitch);
    springMeterEl.dataset.zone = evalRes.zone;
    plungerX = restPlungerX + p * (194 - restPlungerX);
    coils = Math.max(8, Math.round(8 + p * 7));
    fillWidth = Math.max(0, plungerX - 4);
    fillColor = 'rgba(7, 11, 20, 0.22)';

    if (stage === 'rebounding') {
      springTitleEl.textContent = t('springRebounding');
      springReadoutEl.textContent = `${evalRes.speedKmh} km/h`;
    } else {
      const zoneLbl =
        evalRes.zone === 'BEST'
          ? t('springBest')
          : evalRes.zone === 'OVER'
            ? t('springOver')
            : t('springNormal');
      springTitleEl.textContent = zoneLbl;
      springReadoutEl.textContent = `${evalRes.speedKmh} km/h`;
    }

    coilColor = evalRes.zone === 'BEST' ? '#ffe066' : evalRes.zone === 'OVER' ? '#fecdd3' : '#ffffff';
    plungerColor = evalRes.zone === 'BEST' ? '#ffe066' : evalRes.zone === 'OVER' ? '#fda4af' : '#ffffff';
    const needlePct = 16 + p * 84;
    springNeedleEl.style.left = `${needlePct.toFixed(1)}%`;
    springPeakTrailEl.style.left = '16%';
    springPeakTrailEl.style.width = `${(p * 84).toFixed(1)}%`;
  }

  springPlungerEl.setAttribute('x', plungerX.toFixed(1));
  springCoilPathEl.setAttribute('d', buildSpringCoilPath(4, plungerX, coils));
  springCoilPathEl.setAttribute('stroke', coilColor);
  springPlungerEl.setAttribute('fill', plungerColor);
  springCompressFillEl.setAttribute('width', fillWidth.toFixed(1));
  springCompressFillEl.setAttribute('fill', fillColor);
}

function updateBreakPreview(): void {
  previewDirty = false;
  lastPreviewAtMs = performance.now();
  lastPreviewTargetX = pitchTarget.x;
  lastPreviewTargetY = pitchTarget.y;
  lastPreviewPitchId = selectedPitch;

  const bestSpeed = evaluateSpring(SPRING_BEST_CENTER, selectedPitch).speedKmh;
  const bestRes = solvePitchTrajectory(selectedPitch, bestSpeed, pitchTarget.x, pitchTarget.y, {
    previewMode: true,
    seed: 1,
  });

  // Always couple aim crosshair tightly to the BEST pitch's legal envelope endpoint
  const hitEndField = simToField(bestRes.hitPlanePos);
  if (Math.hypot(hitEndField[0] - pitchTarget.x, hitEndField[1] - pitchTarget.y) > 0.02) {
    pitchTarget = { x: hitEndField[0], y: hitEndField[1] };
    lastPreviewTargetX = pitchTarget.x;
    lastPreviewTargetY = pitchTarget.y;
  }

  if (!showBreakPreview) {
    breakDeltaField = null;
    previewRibbon = null;
    return;
  }

  breakDeltaField = { dx: bestRes.breakDelta[1], dy: bestRes.breakDelta[2] };

  // Build 6-curve warm-started speed-sweep ribbon aligned with NORMAL -> BEST -> OVER spring stops
  const sampleCount = 14;
  const sampleCurve = (res: PitchTrajectoryResult, u: number, spd: number): SpeedRibbonCurve<FieldV3> => {
    const maxT = Math.max(0.05, res.hitPlaneTimeSec);
    const pts: FieldV3[] = new Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      const t = (i / (sampleCount - 1)) * maxT;
      const f = res.sampleAt(t);
      pts[i] = simToField([f.y[0], f.y[1], f.y[2]]);
    }
    return {
      u,
      speedKmh: spd,
      points: pts,
      landing: simToField(res.hitPlanePos),
    };
  };

  // Solve from highest speed down to lowest speed so Newton warm-starting converges in 1-2 iterations!
  const curvesRev: SpeedRibbonCurve<FieldV3>[] = [];
  let prevAz = bestRes.launchAzimuthDeg;
  let prevEl = bestRes.launchElevationDeg;
  for (let i = RIBBON_SPRING_STOPS.length - 1; i >= 0; i--) {
    const u = RIBBON_SPRING_STOPS[i];
    const spd = evaluateSpring(u, selectedPitch).speedKmh;
    const res =
      Math.abs(u - SPRING_BEST_CENTER) < 1e-4
        ? bestRes
        : solvePitchTrajectory(selectedPitch, spd, pitchTarget.x, pitchTarget.y, {
            previewMode: true,
            initialAzDeg: prevAz,
            initialElDeg: prevEl,
            seed: 1,
          });
    prevAz = res.launchAzimuthDeg;
    prevEl = res.launchElevationDeg;
    curvesRev.push(sampleCurve(res, u, spd));
  }
  curvesRev.reverse();
  previewRibbon = { curves: curvesRev };
}

function selectPitch(id: PitchId): void {
  selectedPitch = id;
  const spec = PITCH_SPECS[id];
  const [minS, maxS] = spec.speedRangeKmh;
  speedKmh = Math.max(minS, Math.min(maxS, spec.defaultSpeedKmh));
  pitchSelectedNameEl.textContent = getLocalizedPitchName(id);

  for (const btn of pitchButtonsWrap.querySelectorAll<HTMLButtonElement>('.pitch-btn')) {
    btn.classList.toggle('active', btn.dataset.pitch === id);
  }
  renderSpringMeterUi();
  updateBreakPreview();
}

function isGamePaused(): boolean {
  return (
    !isOnline &&
    !onTitleScreen &&
    (menuDialog.open || rulesDialog.open || settingsDialog.open || Boolean(pendingMatchOffer?.visible))
  );
}

function isPlayCallActive(): boolean {
  return (
    presentationQueue.length > 0 ||
    onZoneFeedback !== null ||
    isAbsChallengeAvailable() ||
    oppAbsWaitTimer > 0 ||
    isOnlineMatchFrozen() ||
    Boolean(absReplay && absReplay.active) ||
    transitionDirector.isActive()
  );
}

function startAbsPromptWindow(): void {
  const ttl = 2.2;
  absPromptMaxTimer = ttl;
  absPromptTimer = ttl;
  btnAbsChallenge.style.opacity = '1';
}

function isAbsChallengeEligibleForPlayer(): boolean {
  if (onTitleScreen || spectating) return false;
  if (!match.lastChallenge || match.lastChallenge.challenged) return false;
  const side = match.lastChallenge.eligibleSide;
  if (match.absChallenges[side] <= 0) return false;
  if (isOnline) {
    return onlineSide === side && (onlineTurnState === 'awaiting_pitch' || onlineTurnState === 'game_over');
  }
  if (match.mode === 'hotseat2p') return true;
  if (match.mode === 'practice_bat') return side === cpuPlayerSide;
  if (match.mode === 'practice_pitch') return side === cpuPlayerSide;
  return side === cpuPlayerSide;
}

function isAbsChallengeAvailable(): boolean {
  return absPromptTimer > 0 && isAbsChallengeEligibleForPlayer();
}

function triggerAbsChallenge(): void {
  if (!isAbsChallengeAvailable() || !match.lastChallenge) return;
  const lc = match.lastChallenge;
  absPromptTimer = 0;
  clearPresentationQueue();
  btnAbsChallenge.hidden = true;

  if (isOnline) {
    onlineClient.sendAbsChallenge(lc.pitchSeq);
    return;
  }

  transitionDirector.clear();
  const prevInning = match.inning;
  const prevHalf = match.half;
  const prevBatterIdx = (match.half === 'top' ? match.away : match.home).batterIndex;
  const prevBatterName = getCurrentBatter(match).name;

  const res = applyAbsChallenge(match, lc.eligibleSide);
  if (!res.ok) return;

  const isOfflinePlayerPitchingToCpu =
    !isOnline && !spectating && match.mode !== 'hotseat2p' && getCurrentRole() === 'pitcher';
  if (
    isOfflinePlayerPitchingToCpu &&
    res.overturned &&
    res.trueCall === 'ball' &&
    (match.balls >= 3 || res.outcome === 'WALK') &&
    !cpuAtBatBallEmoteSent
  ) {
    cpuAtBatBallEmoteSent = true;
    emoteCtrl.showCustomOpponentEmote('114514', prevBatterName);
  }
  const curBattingAfterAbs = match.half === 'top' ? match.away : match.home;
  if (
    match.inning !== prevInning ||
    match.half !== prevHalf ||
    curBattingAfterAbs.batterIndex !== prevBatterIdx
  ) {
    cpuAtBatBallEmoteSent = false;
  }

  absReplay = {
    active: true,
    plateX: res.plateX,
    plateY: res.plateY,
    trueCall: res.trueCall,
    umpireCall: res.umpireCall,
    overturned: res.overturned,
    marginCm: res.marginCm,
    elapsedSec: 0,
    durationSec: 2.2,
  };
  sfx.playUmpireTone(res.overturned ? 'ball' : 'strike');

  // Queue post-ABS transitions cleanly after Hawk-Eye replay completes.
  presentationQueue.push({ kind: 'wait_abs_replay' });
  enqueuePostAbsOutcome({
    overturned: res.overturned,
    outcome: res.outcome,
    wildKind: res.wildKind,
    prevBatterIdx,
    prevBatterName,
  });
  updateHudAndDocks();
}

function formatScorebugTeamName(raw: string): string {
  // Scoreboard already displays team color via the left Black/Yellow stripe;
  // strip redundant "中正黑 "/"中正黃 " prefix when an online player name is present so long names never crowd the score.
  const stripped = raw.replace(/^中正[黑黃]\s+/, '').trim();
  return stripped || raw;
}

interface FrozenHudSnapshot {
  awayRuns: number;
  homeRuns: number;
  bases: boolean[];
  balls: number;
  strikes: number;
  outs: number;
  batterName: string;
  pitcherName: string;
}

/** Last scoreboard state rendered while the live match was still on the displayed half-inning. */
let lastLiveHud: FrozenHudSnapshot | null = null;

/**
 * True while the live match has already advanced to the next half-inning (3rd out) or while
 * a 2.2s ABS Hawk-Eye replay is revealing the verdict. Scoreboard stays frozen to prevent spoilers.
 */
function isHudFrozen(): boolean {
  if (onTitleScreen || match.derby.active) return false;
  if (absReplay && absReplay.active) return true;
  return match.inning !== visualInning || match.half !== visualHalf;
}

function updateHudAndDocks(): void {
  appViewport.classList.toggle('in-game', !onTitleScreen);
  const awayDisp = formatScorebugTeamName(match.away.name);
  const homeDisp = formatScorebugTeamName(match.home.name);
  if (awayNameEl.textContent !== awayDisp) {
    awayNameEl.textContent = awayDisp;
    fitNameLabel(awayNameEl, awayDisp, 7, 10);
  }
  if (homeNameEl.textContent !== homeDisp) {
    homeNameEl.textContent = homeDisp;
    fitNameLabel(homeNameEl, homeDisp, 7, 10);
  }
  sbInningEl.textContent = `${visualHalf === 'top' ? '▲' : '▼'}${visualInning}`;

  const batter = getCurrentBatter(match);
  const fielding = getFieldingTeam(match);
  const pitcherSlot = fielding.lineup.find((p) => p.position === 'P') ?? fielding.lineup[0];
  const liveHud: FrozenHudSnapshot = {
    awayRuns: match.away.totalRuns,
    homeRuns: match.home.totalRuns,
    bases: match.bases.map((b) => b !== null),
    balls: match.balls,
    strikes: match.strikes,
    outs: match.outs,
    batterName: batter.name,
    pitcherName: pitcherSlot?.name ?? '--',
  };
  let hud = liveHud;
  if (absReplay && absReplay.active && lastLiveHud) {
    // Hold exact pre-ABS scoreboard (runs, bases, balls, strikes, outs) during 2.2s Hawk-Eye replay!
    hud = lastLiveHud;
  } else if (isHudFrozen() && lastLiveHud) {
    // Hold the finishing half-inning on screen (3rd out lit) until the inning-change sweep completes
    hud = { ...lastLiveHud, outs: 3 };
  } else {
    lastLiveHud = liveHud;
  }
  awayScoreEl.textContent = String(hud.awayRuns);
  homeScoreEl.textContent = String(hud.homeRuns);
  sbBatterEl.textContent = hud.batterName;
  sbPitcherEl.textContent = hud.pitcherName;

  // Online / Friend / Spectate scoreboard shows live spectator count (eye icon + ": N")
  const showSpecCount = isOnline && !onTitleScreen;
  sbTelemetryEl.hidden = !showSpecCount;
  if (showSpecCount) {
    sbSpecNumEl.textContent = `: ${onlineSpectatorCount}`;
  }

  if (match.derby.active) {
    sbNormalRow.hidden = true;
    sbDerbyRow.hidden = false;
    const left = match.derby.half === 'away' ? match.derby.awayPitchesLeft : match.derby.homePitchesLeft;
    sbDerbyText.textContent = `${left} ${t('derbyLeft')} · ${match.away.name} ${match.derby.awayHR} - ${match.derby.homeHR} ${match.home.name}`;
  } else {
    sbNormalRow.hidden = false;
    sbDerbyRow.hidden = true;
  }

  for (let i = 0; i < 3; i++) {
    document.getElementById(`base-${i + 1}`)?.classList.toggle('on', hud.bases[i]);
  }
  for (let i = 1; i <= 3; i++) {
    document.getElementById(`b${i}`)?.classList.toggle('on', hud.balls >= i);
  }
  for (let i = 1; i <= 2; i++) {
    document.getElementById(`s${i}`)?.classList.toggle('on', hud.strikes >= i);
    document.getElementById(`o${i}`)?.classList.toggle('on', hud.outs >= i);
  }
  const awayAbsLeft = match.absChallenges.away;
  const homeAbsLeft = match.absChallenges.home;
  for (let i = 1; i <= 2; i++) {
    document.getElementById(`abs-away-${i}`)?.classList.toggle('on', awayAbsLeft >= i);
    document.getElementById(`abs-home-${i}`)?.classList.toggle('on', homeAbsLeft >= i);
  }

  const role = getCurrentRole();
  if (isOnline && !spectating && !onTitleScreen && role === 'batter') {
    if (!isActivePlayMotion()) syncVisualBatterHandedness();
  }
  const canPitchUi =
    !onTitleScreen &&
    !spectating &&
    !match.isGameOver &&
    role === 'pitcher' &&
    (phase === 'idle' || phase === 'pitch_meter') &&
    (!isOnline || onlineTurnState === 'awaiting_pitch');
  const canBatUi =
    !onTitleScreen &&
    !spectating &&
    !match.isGameOver &&
    role === 'batter' &&
    (phase === 'idle' || phase === 'windup' || phase === 'pitch_flight');
  pitcherDock.hidden = !canPitchUi;
  menuBatRow.hidden = !canBatUi;
  const playCallBlocking = isPlayCallActive();
  btnThrow.disabled = playCallBlocking && phase === 'idle';
  if (phase === 'idle') {
    if (onlineOpponentDisconnected) {
      btnThrow.textContent = t('callOpponentOffline');
    } else if (onlinePausedSides.length > 0) {
      const rem = Math.max(1, Math.ceil(onlinePauseRemainingSec));
      btnThrow.textContent = `${t('callOpponentPaused')} (${rem}s)`;
    } else {
      btnThrow.textContent = playCallBlocking ? t('btnWait') : t('btnHoldToPitch');
    }
  }
  btnIbb.disabled = !canIntentionalWalk(match) || phase !== 'idle' || playCallBlocking;
  const inActiveOnlineMatch = isOnline && !spectating && !onTitleScreen && !match.isGameOver;
  btnResign.hidden = !inActiveOnlineMatch;
  btnMenuBack.hidden = onTitleScreen;
  btnMenuTitle.hidden = onTitleScreen || inActiveOnlineMatch;
  btnMenu.hidden = false;
  btnAbsChallenge.hidden = !isAbsChallengeAvailable();
  updateSafeCameraFraming(false);
}

let cachedPortraitDockHeight = 168;

function updateSafeCameraFraming(immediate: boolean): void {
  const vw = Math.max(1, window.innerWidth);
  const vh = Math.max(1, window.innerHeight);
  const hudRect = hudTopRegion.getBoundingClientRect();
  if (vh > vw && !onTitleScreen) {
    const topSafe = Math.max(84, hudRect.bottom + 8);
    const isPitchingRole = getCurrentRole() === 'pitcher' && !spectating;
    if (!pitcherDock.hidden && pitcherDock.offsetHeight > 0) {
      cachedPortraitDockHeight = pitcherDock.offsetHeight;
    }
    const bottomReserve = isPitchingRole ? cachedPortraitDockHeight + 16 : 16;
    const bottomSafe = Math.max(topSafe + 170, vh - bottomReserve);
    // Keep camera horizon (just below STRIKE_ZONE_HI) in the upper-middle of the unobstructed safe band
    // so Play Call / ABS stay below the Top HUD and Strike Zone bottom stays well above Pitcher Dock.
    const ratio = isPitchingRole
      ? (topSafe + (bottomSafe - topSafe) * 0.34) / vh
      : Math.min(0.5, (topSafe + (bottomSafe - topSafe) * 0.44) / vh);
    cam.setTargetCenterYRatio(ratio, immediate);
    // Pin ABS cleanly in screen-space below Top HUD (decoupled from 3D camera motion)
    zoneTopHud.style.top = `${Math.round(hudRect.bottom + 10)}px`;
    // Keep Messenger Chat Ball cleanly above Pitcher Dock on portrait phones, bottom-right otherwise
    chatHubEl.style.bottom = !pitcherDock.hidden
      ? `calc(${cachedPortraitDockHeight + 14}px + env(safe-area-inset-bottom, 0px))`
      : '';
  } else {
    cam.setTargetCenterYRatio(0.5, immediate);
    chatHubEl.style.bottom = '';
    // Pin Play Call + ABS in upper-center screen-space above the home-plate strike zone (decoupled from 3D camera)
    const pinnedTop = vh < 500
      ? Math.max(8, Math.round(vh * 0.04))
      : Math.max(Math.round(hudRect.bottom + 8), Math.round(vh * 0.21));
    zoneTopHud.style.top = `${pinnedTop}px`;
  }
}

function startMode(mode: GameMode, suppressStandbyNotice = false): void {
  sfx.unlock();
  isOnline = false;
  spectating = false;
  onlineSide = null;
  onlineRoomCode = null;
  onlineSpectatorCount = 0;
  onlineTurnState = 'awaiting_pitch';
  pendingOnlineResult = null;
  queuedOnlinePitchResult = null;
  saveSession(null);

  // Randomize first/second batting (away=先攻 vs home=後攻) for CPU 3-inning & practice modes
  cpuPlayerSide = Math.random() < 0.5 ? 'away' : 'home';
  const cpuHumanName = getOnlinePlayerName();
  match = createMatch(mode, {
    awayName: cpuPlayerSide === 'away' ? `中正黑 ${cpuHumanName}` : '中正黑 CPU',
    homeName: cpuPlayerSide === 'home' ? `中正黃 ${cpuHumanName}` : '中正黃 CPU',
    awayLineup: AWAY_LINEUP,
    homeLineup: HOME_LINEUP,
  });
  if (mode === 'practice_bat') {
    match.half = cpuPlayerSide === 'away' ? 'top' : 'bottom';
  } else if (mode === 'practice_pitch') {
    match.half = cpuPlayerSide === 'home' ? 'top' : 'bottom';
  }
  visualInning = match.inning;
  visualHalf = match.half;
  lastAutoLineupKey = '';
  teamBatterHandedness = { away: 'left', home: 'left' };
  syncVisualBatterHandedness();
  wildCapRoll.active = false;
  wildCapRoll.crossedPassLine = false;
  wildCapRoll.crossX = 0;
  wildCamHoldTimer = 0;
  cpuAtBatBallEmoteSent = false;
  stoppedRetrieve.active = false;
  stoppedRetrieve.pickedUp = false;
  stoppedRetrieve.elapsedSec = 0;
  catchCamHold.active = false;
  catchCamHold.timer = 0;
  fieldingFxList = [];
  onTitleScreen = false;
  titleScreen.hidden = true;
  scoreboardEl.hidden = false;
  if (onlineModeDialog.open) onlineModeDialog.close();
  if (cpuDialog.open) cpuDialog.close();

  phase = 'idle';
  pitcherFrame = 0;
  batterAnim = 'ready';
  batterAnimTime = 0;
  batCursor = { x: 0, y: 0.72 };
  capVisible = false;
  capTrail = [];
  hitFx = null;
  currentAtBatPitches = [];
  clearPresentationQueue();
  catcherReturn.active = false;
  transitionDirector.clear();
  emoteCtrl.clearHistory();
  emoteCtrl.setOnlineSendEnabled(false);
  emoteCtrl.setVisible(true);
  btnMuteEmotes.hidden = true;
  btnStandbyToggle.hidden = false;
  updateStandbyToggleBtn();
  absPromptTimer = 0;
  absReplay = null;
  bounceRings = [];
  touchRing = null;
  fenceImpact = null;
  hrBurst = null;
  fenceFlashAlpha = 0;
  resetSpringMeter();
  pendingPitchTelemetry = '';
  lastPitchTelemetry = t('telReady');
  cam.resetImmediate();
  resetOutfielders(allFielders);
  selectPitch('straight');
  resetPitchClock();
  updateHudAndDocks();
  updateSafeCameraFraming(true);

  if (mode !== 'practice_bat' && mode !== 'practice_pitch') {
    transitionDirector.playMatchStart(match.away.name, match.home.name);
  }
  syncClientActivity();
  syncStandbyRegistration(!suppressStandbyNotice);
  if (getCurrentRole() === 'batter') {
    cpuAutoPitchTimer = 0.75;
  }
}

function returnToTitle(): void {
  hideMatchOfferToast();
  standbyPriorityMode = false;
  btnStandbyToggle.hidden = true;
  if (onlineClient.connected) {
    onlineClient.leaveStandby();
  }
  const wasSpectating = spectating;
  const wasOnlineMatch = isOnline && !spectating;
  if (wasSpectating) {
    onlineClient.unwatchRoom();
  }
  if (wasOnlineMatch) {
    onlineClient.disconnect();
  }
  isOnline = false;
  spectating = false;
  onlineSide = null;
  onlineRoomCode = null;
  onlineSpectatorCount = 0;
  onlineWaitingQueue = false;
  visualInning = 1;
  visualHalf = 'top';
  lobbyHub.hidden = false;
  queuePanel.hidden = true;
  pendingOnlineResult = null;
  onTitleScreen = true;
  phase = 'idle';
  titleScreen.hidden = false;
  scoreboardEl.hidden = true;
  pitcherDock.hidden = true;
  menuBatRow.hidden = true;
  clearPresentationQueue();
  catcherReturn.active = false;
  transitionDirector.clear();
  emoteCtrl.setOnlineSendEnabled(false);
  emoteCtrl.setVisible(false);
  btnMuteEmotes.hidden = true;
  btnAbsChallenge.hidden = true;
  resetSpringMeter();
  resetOnlineFreezeState();
  absPromptTimer = 0;
  absReplay = null;
  capVisible = false;
  wildCapRoll.active = false;
  wildCapRoll.crossedPassLine = false;
  wildCapRoll.crossX = 0;
  wildCamHoldTimer = 0;
  cpuAtBatBallEmoteSent = false;
  stoppedRetrieve.active = false;
  stoppedRetrieve.pickedUp = false;
  stoppedRetrieve.elapsedSec = 0;
  cam.resetImmediate();
  updateHudAndDocks();
  updateSafeCameraFraming(true);
  if (wasOnlineMatch) {
    // Re-establish silent title-screen WS connection so the online counter stays live instead of showing "Offline"
    void onlineClient
      .connect(getOnlinePlayerName())
      .then(() => {
        syncClientActivity();
      })
      .catch(() => {});
  } else {
    syncClientActivity();
  }
}

function launchPitch(
  pitchId: PitchId,
  spdKmh: number,
  targetX: number,
  targetY: number,
  errorX = 0,
  errorY = 0,
  seed?: number,
): void {
  const spec = PITCH_SPECS[pitchId];
  lastPitchCode = spec.code;
  lastPitchSpeedKmh = spdKmh;
  // Reset at-bat pitch history whenever a new plate appearance begins (0-0 count)
  if ((match.balls === 0 && match.strikes === 0) || match.derby.active) {
    currentAtBatPitches = [];
    cpuAtBatBallEmoteSent = false;
  }
  launchedPitchUid += 1;
  clearPresentationQueue();
  transitionDirector.clear();
  catcherReturn.active = false;
  wildCapRoll.active = false;
  wildCapRoll.crossedPassLine = false;
  wildCapRoll.crossX = 0;
  wildCamHoldTimer = 0;
  stoppedRetrieve.active = false;
  stoppedRetrieve.pickedUp = false;
  stoppedRetrieve.elapsedSec = 0;
  catchCamHold.active = false;
  catchCamHold.timer = 0;
  cam.setWildPitchTarget(null);
  activePitch = solvePitchTrajectory(pitchId, spdKmh, targetX, targetY, {
    errorY: errorX,
    errorZ: errorY,
    outputHz: 120,
    seed,
  });

  if (isOnline || spectating) {
    cpuSwingPlan = null;
  } else if (match.mode !== 'hotseat2p' && getCurrentRole() === 'batter') {
    cpuSwingPlan = null;
  } else if (match.mode === 'practice_pitch' || (match.mode !== 'hotseat2p' && getCurrentRole() === 'pitcher')) {
    cpuSwingPlan = evaluateCpuSwing(activePitch, difficulty);
  } else {
    cpuSwingPlan = null;
  }

  const breakCm = Math.round(Math.hypot(activePitch.breakDelta[1], activePitch.breakDelta[2]) * 100);
  lastPitchBreakCm = breakCm;
  // Hold pitch telemetry until the cap reaches the plate/contact (no mid-flight spoiler!)
  pendingPitchTelemetry = `${getPitchShortLabel(locale, spec.code)} ${Math.round(spdKmh)} km/h · ${t('brkShort')} ${breakCm}cm`;
  lastPitchTelemetry = t('telInFlight');

  queuedOnlinePitchResult = null;
  phase = 'windup';
  windupTime = 0;
  pitchFlightTime = 0;
  pitcherFrame = 8;
  batterAnim = 'ready';
  batterAnimTime = 0;
  batterSwungThisPitch = false;
  swingChecked = false;
  onlineNoSwingSentForSeq = 0;
  capVisible = false;
  capTrail = [];
  const f0 = activePitch.sampleAt(0);
  capPos = simToField([f0.y[0], f0.y[1], f0.y[2]]);
  capNormalField = simNormalToField(f0.normalWorld);
  resetSpringMeter();
  resetOnlineFreezeState();
  absPromptTimer = 0;
  absReplay = null;
  updateHudAndDocks();
}

function resetSpringMeter(): void {
  springMeter.stage = 'idle';
  springMeter.charge = 0;
  springMeter.overOsc = 0;
  springMeter.pos = 0;
  springMeter.peak = 0;
  springMeter.reboundTime = 0;
  springMeter.lockTimer = 0;
  springMeter.bestIndicateTime = -1;
  btnThrow.textContent = t('btnHoldToPitch');
  btnThrow.classList.remove('charging');
  renderSpringMeterUi();
}

function startSpringCharge(): void {
  if (spectating || onTitleScreen || match.isGameOver || isGamePaused()) return;
  if (getCurrentRole() !== 'pitcher') return;
  if (isOnline && onlineTurnState !== 'awaiting_pitch') return;
  if (isPlayCallActive()) return;
  if (phase !== 'idle' || springMeter.stage !== 'idle') return;
  sfx.unlock();
  springMeter.stage = 'charging';
  springMeter.charge = 0.04;
  springMeter.overOsc = 0;
  springMeter.pos = 0;
  springMeter.peak = 0;
  springMeter.reboundTime = 0;
  springMeter.lockTimer = 0;
  phase = 'pitch_meter';
  btnThrow.textContent = t('btnRelease');
  btnThrow.classList.add('charging');
  renderSpringMeterUi();
}

function cancelSpringCharge(): void {
  if (springMeter.stage !== 'charging') return;
  if (phase === 'pitch_meter') phase = 'idle';
  resetSpringMeter();
}

// --- CPU / practice / hotseat manual pause during a live pitch ---
// Menu / Rules / Settings freeze the game instantly. If that pause interrupted a windup or a cap
// already in flight, resuming would ambush the batter, so the pitch is cleanly voided instead
// (no ball / strike recorded) and the at-bat restarts from idle.
let pauseWasActive = false;
let pauseInterruptedPitch = false;

function cancelInterruptedPitch(): void {
  phase = 'idle';
  activePitch = null;
  cpuSwingPlan = null;
  queuedOnlinePitchResult = null;
  pendingMissFeedback = null;
  capVisible = false;
  capTrail = [];
  pitcherFrame = 0;
  windupTime = 0;
  pitchFlightTime = 0;
  batterAnim = 'ready';
  batterAnimTime = 0;
  batterSwungThisPitch = false;
  swingChecked = false;
  pendingPitchTelemetry = '';
  lastPitchTelemetry = t('telReady');
  cpuAutoPitchTimer = 0.85;
  resetSpringMeter();
  resetPitchClock();
  emoteCtrl.showSystem(t('callPitchReset'), t('callPitchResetDetail'), '#38bdf8', 2200);
  updateHudAndDocks();
}

function syncManualPauseInterrupt(): void {
  const paused = isGamePaused();
  if (paused && !pauseWasActive) {
    pauseInterruptedPitch = phase === 'windup' || phase === 'pitch_flight';
    cancelSpringCharge();
  } else if (!paused && pauseWasActive) {
    if (pauseInterruptedPitch && (phase === 'windup' || phase === 'pitch_flight')) {
      cancelInterruptedPitch();
    }
    pauseInterruptedPitch = false;
  }
  pauseWasActive = paused;
}

function sampleUniformDisk2D(maxRadiusM: number): { errX: number; errY: number } {
  if (maxRadiusM < 0.0005) return { errX: 0, errY: 0 };
  const angle = Math.random() * Math.PI * 2;
  // sqrt(U) guarantees exact area-uniform random distribution inside the entire ellipse
  const r = Math.sqrt(Math.random()) * maxRadiusM;
  return {
    errX: Math.cos(angle) * r,
    errY: Math.sin(angle) * r * 0.85,
  };
}

function commitSpringPitch(peakVal: number): void {
  if (spectating || onTitleScreen || match.isGameOver || isGamePaused()) return;
  if (isOnline && onlineTurnState !== 'awaiting_pitch') return;
  if (isPlayCallActive()) return;
  if (phase !== 'idle' && phase !== 'pitch_meter') return;

  const evalRes = evaluateSpring(peakVal, selectedPitch);
  speedKmh = evalRes.speedKmh;

  const { errX, errY } = sampleUniformDisk2D(evalRes.maxScatterM);

  if (isOnline) {
    resetSpringMeter();
    phase = 'awaiting_result';
    lastPitchTelemetry = t('btnThrowing');
    onlineClient.submitPitch({
      pitchSeq: onlinePitchSeq,
      pitchId: selectedPitch,
      speedKmh,
      targetX: pitchTarget.x,
      targetY: pitchTarget.y,
      errorX: errX,
      errorY: errY,
      springZone: evalRes.zone,
      u: Math.max(0, Math.min(1, peakVal)),
    });
    updateHudAndDocks();
  } else {
    launchPitch(selectedPitch, speedKmh, pitchTarget.x, pitchTarget.y, errX, errY);
  }
}

function releaseSpringThrow(overridePeak?: number): void {
  if (spectating || onTitleScreen || match.isGameOver) return;
  if (isOnline && onlineTurnState !== 'awaiting_pitch') return;
  if (overridePeak !== undefined) {
    commitSpringPitch(overridePeak);
    return;
  }
  if (springMeter.stage !== 'charging') return;

  // Release compressed spring: launch needle forward across full reachable [0.00 .. 1.00] SOFT - BEST - OVER spectrum!
  const c = Math.max(0, Math.min(1, springMeter.charge));
  springMeter.peak = Math.max(0, Math.min(1, Math.pow(c, 0.95)));
  springMeter.pos = 0;
  springMeter.reboundTime = 0;
  springMeter.reboundDur = 0.22 + 0.28 * springMeter.peak;
  springMeter.lockTimer = 0.36;
  springMeter.bestIndicateTime = -1;
  springMeter.stage = 'rebounding';
  btnThrow.textContent = t('btnLaunching');
  btnThrow.classList.remove('charging');
  renderSpringMeterUi();
}

function triggerSwing(): void {
  if (spectating || batterSwungThisPitch || match.isGameOver) return;
  if (phase !== 'windup' && phase !== 'pitch_flight') return;
  sfx.unlock();
  batterSwungThisPitch = true;
  batterAnim = 'load';
  batterAnimTime = 0;
  // Lock aim and exact press-to-contact arrival timestamp immediately (Scheme A)
  swingLockedBatPos = { x: batCursor.x, y: batCursor.y };
  const windupRemainSec =
    phase === 'windup' ? Math.max(0, (sprites.pitcherMeta.release_frame - pitcherFrame) / 28) : 0;
  swingTargetContactTimeSec = (phase === 'pitch_flight' ? pitchFlightTime : -windupRemainSec) + SWING_LEAD_SEC;
}

function resolveContact(
  dtTiming: number,
  batX = swingLockedBatPos.x,
  batY = swingLockedBatPos.y,
): boolean {
  if (!activePitch) return false;
  const resolution = evaluateSwingResolution({
    trajectory: activePitch,
    flightTimeSec: activePitch.hitPlaneTimeSec + dtTiming,
    batX,
    batY,
    swingMode: powerSwing ? 'power' : 'normal',
    batterSide: batterHandedness === 'right' ? 'R' : 'L',
    seed: Math.floor(Math.random() * 10000) + 1,
    outfielders,
  });

  // For swings, plot the ball dot at hitPlanePos (z = -0.22m) so side feedback matches
  // the exact collision plane evaluated against the 2D bat barrel PCI!
  const hitFieldNow = resolution.hitField;
  if (!resolution.contact) {
    pendingMissFeedback = {
      kind: 'swing',
      pitchCode: lastPitchCode,
      speedKmh: lastPitchSpeedKmh,
      plateX: hitFieldNow[0],
      plateY: hitFieldNow[1],
      callLabel: 'STRIKE',
      callColor: '#f4c41c',
      dtTiming,
      timingLabel: resolution.label || 'MISS',
      timingColor: resolution.color || '#f43f5e',
      batX,
      batY,
      powerSwing,
      contact: false,
    };
    return false;
  }

  if (pendingPitchTelemetry) {
    lastPitchTelemetry = pendingPitchTelemetry;
    pendingPitchTelemetry = '';
  }

  activeBatted = resolution.battedResult;
  activeCatchInfo = resolution.catchInfo;
  bobbledTriggered = false;
  preCatchTriggered = false;
  catchCamHold.active = false;
  catchCamHold.timer = 0;
  const grade = resolution.outcome === 'FOUL' ? resolution.label : resolution.quality.toUpperCase();
  const ev = Math.round(resolution.exitSpeedKmh);
  const [bvx, bvy, bvz] = resolution.battedParams.velocity;
  const la =
    typeof resolution.launchAngleDeg === 'number'
      ? resolution.launchAngleDeg
      : Math.round((Math.atan2(bvy, Math.hypot(bvx, bvz)) * 180) / Math.PI);
  // Defer showing dual feedback card until the batted play finishes & camera pulls back to home plate!
  pendingBattedFeedback = {
    kind: 'swing',
    pitchCode: lastPitchCode,
    speedKmh: lastPitchSpeedKmh,
    plateX: hitFieldNow[0],
    plateY: hitFieldNow[1],
    callLabel: resolution.outcome,
    callColor: resolution.color,
    dtTiming,
    timingLabel: resolution.label,
    timingColor: resolution.color,
    batX,
    batY,
    powerSwing,
    contact: true,
    contactGrade: grade,
    exitSpeedKmh: ev,
    launchAngleDeg: la,
  };

  if (activeBatted.overFence) {
    transitionDirector.triggerHitStop(0.048);
    transitionDirector.triggerSlowMo(0.62, 0.44);
  } else if (resolution.rawQuality > 0.72) {
    transitionDirector.triggerHitStop(0.04);
  }

  sfx.playBatCrack(
    activeBatted.overFence
      ? 'hr'
      : resolution.rawQuality > 0.75
        ? 'perfect'
        : resolution.rawQuality > 0.4
          ? 'good'
          : 'weak',
  );
  cam.addShake(activeBatted.overFence ? 0.08 : 0.035, 0.22);
  hitFx = {
    active: true,
    pos: [resolution.hitField[0], resolution.hitField[1], HIT_PLANE_Z],
    kind: activeBatted.overFence ? 'hr_burst' : 'hit',
    elapsedSec: 0,
  };

  phase = 'batted_flight';
  battedFlightTime = 0;
  battedCaughtInAir = false;
  battedBouncesPlayed = 0;
  battedFencePlayed = false;
  battedHrBurstPlayed = false;
  stoppedRetrieve.active = false;
  stoppedRetrieve.pickedUp = false;
  stoppedRetrieve.elapsedSec = 0;
  bounceRings = [];
  touchRing = null;
  fenceImpact = null;
  hrBurst = null;
  fenceFlashAlpha = 0;
  capTrail = [];
  updateHudAndDocks();
  return true;
}

function finishPitchWithoutContact(): void {
  if (!activePitch) return;
  if (pendingPitchTelemetry) {
    lastPitchTelemetry = pendingPitchTelemetry;
    pendingPitchTelemetry = '';
  }
  const plateField = simToField(activePitch.plateCrossPos);
  const catchSeed = Math.floor(Math.random() * 0xffffffff) >>> 0;
  const effectiveReachesPassLine = activePitch.reachesPassLine || plateField[1] < 0.14;
  const catchRes = evaluateCatcherCatch(plateField[0], plateField[1], effectiveReachesPassLine, {
    pitchId: activePitch.pitchId,
    speedKmh: lastPitchSpeedKmh,
    breakCm: lastPitchBreakCm,
    seed: catchSeed,
  });
  const caughtByCatcher = catchRes.caught;

  const prevInning = match.inning;
  const prevHalf = match.half;
  const prevBatterIdx = (match.half === 'top' ? match.away : match.home).batterIndex;
  const prevBatterName = getCurrentBatter(match).name;
  let struckOut = false;
  let walkedOnBall4 = false;
  let wildPlayKind: 'uncaught_3rd' | 'wild_pitch' | 'passed_ball' | null = null;

  if (!batterSwungThisPitch) {
    const preSnap = captureAbsPreSnapshot(match);
    const seed = Math.floor(Math.random() * 0xffffffff) >>> 0;
    const umpireEval = evaluateUmpirePitchCall(plateField[0], plateField[1], seed);
    const res = judgePitch({
      plateX: plateField[0],
      plateY: plateField[1],
      swung: false,
      contacted: false,
      caughtByCatcher,
      reachesPassLine: effectiveReachesPassLine,
      currentStrikes: match.strikes,
      runnersOnBase: match.bases.some((b) => b !== null),
      forceCall: umpireEval.umpireCall,
    });

    applyPitchResult(match, {
      plateX: plateField[0],
      plateY: plateField[1],
      swung: false,
      contacted: false,
      caughtByCatcher,
      reachesPassLine: effectiveReachesPassLine,
      forceCall: umpireEval.umpireCall,
    });

    recordChallengeableCall(match, {
      pitchSeq: match.stats.totalPitches,
      plateX: plateField[0],
      plateY: plateField[1],
      trueCall: umpireEval.trueCall,
      umpireCall: umpireEval.umpireCall,
      marginM: umpireEval.marginM,
      preSnapshot: preSnap,
      caughtByCatcher,
      reachesPassLine: effectiveReachesPassLine,
      catchKind: catchRes.kind,
    });

    let callLbl = res.isStrike ? 'STRIKE' : 'BALL';
    let callCol = res.isStrike ? '#f4c41c' : '#4ade80';
    let callDetail = '';

    const isBB = !res.isStrike && match.balls === 0 && match.lastEvent.includes('walks');
    walkedOnBall4 = isBB;

    const isOfflinePlayerPitchingToCpu =
      !isOnline && !spectating && match.mode !== 'hotseat2p' && getCurrentRole() === 'pitcher';
    if (isOfflinePlayerPitchingToCpu && res.isBall && (match.balls >= 3 || isBB) && !cpuAtBatBallEmoteSent) {
      cpuAtBatBallEmoteSent = true;
      emoteCtrl.showCustomOpponentEmote('114514', prevBatterName);
    }

    if (res.call === 'UNCAUGHT_THIRD_STRIKE') {
      callLbl = 'UNCAUGHT 3RD';
      callCol = '#f97316';
      callDetail = 'DROPPED 3RD · BATTER TO 1B';
      wildPlayKind = 'uncaught_3rd';
      startWildCapVisuals(plateField[0], plateField[1], true, catchRes.kind === 'passed_ball');
      sfx.playUmpireTone('out');
    } else if (res.isWildPitch) {
      const isPb = catchRes.kind === 'passed_ball';
      callLbl = isBB
        ? (isPb ? 'WALK + PASSED BALL' : 'WALK + WILD PITCH')
        : (isPb ? 'PASSED BALL' : 'WILD PITCH');
      callCol = '#f97316';
      callDetail = isBB
        ? (isPb ? 'PASSED BALL · WALK + RUNNERS ADVANCE' : 'WILD PITCH · WALK + RUNNERS ADVANCE')
        : (isPb ? 'PASSED BALL · RUNNERS ADVANCE' : 'WILD PITCH · RUNNERS ADVANCE');
      wildPlayKind = isPb ? 'passed_ball' : 'wild_pitch';
      startWildCapVisuals(plateField[0], plateField[1], false, isPb);
      sfx.playUmpireTone('ball');
    } else if (res.isStrike) {
      const isK = match.strikes === 0 && match.lastEvent.includes('strikes out');
      struckOut = isK;
      if (isK) {
        callLbl = 'STRIKE OUT!';
        callCol = '#f43f5e';
        callDetail = 'CALLED STRIKE THREE';
      }
      sfx.playUmpireTone(isK ? 'out' : 'strike');
    } else {
      if (isBB) {
        callLbl = 'WALK (BB)';
        callDetail = 'BASE ON BALLS';
      }
      sfx.playUmpireTone('ball');
    }

    if (caughtByCatcher) {
      startCatcherReturn(catcherReturn, getPitchingTeamColor(), transitionDirector.config.speed === 'compact');
    }

    const takePayload: SwingFeedbackPayload = {
      kind: 'take',
      pitchCode: lastPitchCode,
      speedKmh: lastPitchSpeedKmh,
      plateX: plateField[0],
      plateY: plateField[1],
      callLabel: callLbl,
      callColor: callCol,
      resultDetail: callDetail || undefined,
    };

    if (isAbsChallengeEligibleForPlayer()) {
      // Scheme B (原地翻牌感): Immediately show side card with 3x3 masked as "? ABS 可挑戰", reveal dot in-place when timer ends!
      showOnZoneFeedback(takePayload, getFeedbackDurationSec(), true);
      startAbsPromptWindow();
      presentationQueue.push({ kind: 'wait_abs' });
      presentationQueue.push({ kind: 'show_feedback', payload: takePayload, durationSec: getFeedbackDurationSec() });
      if (wildPlayKind) enqueueWildPlayBanner(wildPlayKind, prevBatterName);
    } else {
      if (wildPlayKind) enqueueWildPlayBanner(wildPlayKind, prevBatterName);
      presentationQueue.push({ kind: 'show_feedback', payload: takePayload, durationSec: getFeedbackDurationSec() });
    }
  } else {
    match.lastChallenge = null;
    const res = judgePitch({
      plateX: plateField[0],
      plateY: plateField[1],
      swung: true,
      contacted: false,
      caughtByCatcher,
      reachesPassLine: effectiveReachesPassLine,
      currentStrikes: match.strikes,
      runnersOnBase: match.bases.some((b) => b !== null),
    });

    applyPitchResult(match, {
      plateX: plateField[0],
      plateY: plateField[1],
      swung: true,
      contacted: false,
      caughtByCatcher,
      reachesPassLine: effectiveReachesPassLine,
    });

    if (caughtByCatcher) {
      startCatcherReturn(catcherReturn, getPitchingTeamColor(), transitionDirector.config.speed === 'compact');
    }

    let missLbl = 'SWINGING STRIKE';
    let missCol = '#f4c41c';
    let missDetail = '';

    if (res.call === 'UNCAUGHT_THIRD_STRIKE') {
      missLbl = 'UNCAUGHT 3RD';
      missCol = '#f97316';
      missDetail = 'DROPPED 3RD · BATTER TO 1B';
      wildPlayKind = 'uncaught_3rd';
      startWildCapVisuals(plateField[0], plateField[1], true, catchRes.kind === 'passed_ball');
      sfx.playUmpireTone('out');
    } else if (res.isWildPitch) {
      const isPb = catchRes.kind === 'passed_ball';
      missLbl = isPb ? 'PASSED BALL' : 'WILD PITCH';
      missCol = '#f97316';
      missDetail = isPb ? 'PASSED BALL · RUNNERS ADVANCE' : 'WILD PITCH · RUNNERS ADVANCE';
      wildPlayKind = isPb ? 'passed_ball' : 'wild_pitch';
      startWildCapVisuals(plateField[0], plateField[1], false, isPb);
      sfx.playUmpireTone('ball');
    } else {
      const isK = match.strikes === 0 && match.lastEvent.includes('strikes out');
      struckOut = isK;
      if (isK) {
        missLbl = 'STRIKE OUT!';
        missCol = '#f43f5e';
      }
      sfx.playUmpireTone(isK ? 'out' : 'strike');
    }

    const hitFieldFallback = simToField(activePitch.hitPlanePos);
    const missPayload: SwingFeedbackPayload = {
      ...(pendingMissFeedback ?? {
        kind: 'swing',
        pitchCode: lastPitchCode,
        speedKmh: lastPitchSpeedKmh,
        plateX: hitFieldFallback[0],
        plateY: hitFieldFallback[1],
        dtTiming: swingTargetContactTimeSec - activePitch.hitPlaneTimeSec,
        timingLabel: 'MISS',
        timingColor: '#f43f5e',
        batX: swingLockedBatPos.x,
        batY: swingLockedBatPos.y,
        powerSwing,
        contact: false,
      }),
      callLabel: missLbl,
      callColor: missCol,
      resultDetail: missDetail || undefined,
    };
    pendingMissFeedback = null;
    if (wildPlayKind) enqueueWildPlayBanner(wildPlayKind, prevBatterName);
    presentationQueue.push({ kind: 'show_feedback', payload: missPayload, durationSec: getFeedbackDurationSec() });
  }

  const inningChanged = match.inning !== prevInning || match.half !== prevHalf;
  if (inningChanged) {
    cpuAtBatBallEmoteSent = false;
  } else {
    const curBattingCheck = match.half === 'top' ? match.away : match.home;
    if (curBattingCheck.batterIndex !== prevBatterIdx) {
      cpuAtBatBallEmoteSent = false;
    }
  }
  if (struckOut && !match.isGameOver) {
    presentationQueue.push({ kind: 'strikeout', batterName: prevBatterName });
  }
  if (inningChanged && !match.isGameOver) {
    presentationQueue.push({
      kind: 'inning_change',
      inning: match.inning,
      half: match.half,
      awayRuns: match.away.totalRuns,
      homeRuns: match.home.totalRuns,
      isTieBreaker: isTieBreakerInning(match),
    });
  } else if (match.isGameOver) {
    let walkOffSub: string | undefined;
    if (!match.mercyTriggered && !struckOut) {
      if (wildPlayKind === 'uncaught_3rd') walkOffSub = `${prevBatterName} · ${t('callUncaught3rd')}`;
      else if (wildPlayKind && walkedOnBall4) walkOffSub = t('callAbsWalkWildSub');
      else if (wildPlayKind === 'passed_ball') walkOffSub = t('callPassedBall');
      else if (wildPlayKind === 'wild_pitch') walkOffSub = t('callWildPitch');
      else if (walkedOnBall4) walkOffSub = `${prevBatterName} · ${t('callWalk')}`;
    }
    enqueueGameOverPresentation(walkOffSub);
  } else {
    const curBatting = match.half === 'top' ? match.away : match.home;
    if (curBatting.batterIndex !== prevBatterIdx) {
      const nextB = getCurrentBatter(match);
      presentationQueue.push({ kind: 'next_batter', orderNum: curBatting.batterIndex + 1, batterName: nextB.name });
    }
  }

  enterResultPause();
}

function finishBattedPlay(): void {
  if (!activeBatted) return;

  const activateStoppedRetrieveIfNeeded = (isHrOutcome: boolean): void => {
    const finalTgt = activeBatted!.overFence
      ? (activeBatted!.firstLandingPos ?? activeBatted!.stoppedPos)
      : activeBatted!.stoppedPos;
    const overFenceTarget = isFair(finalTgt[0], finalTgt[2]) && Math.hypot(finalTgt[0], finalTgt[2]) > FENCE_DIST;
    if (!battedCaughtInAir && !activeCatchInfo?.blocked && !isHrOutcome && !overFenceTarget && !stoppedRetrieve.pickedUp) {
      stoppedRetrieve.active = true;
      stoppedRetrieve.pickedUp = false;
      stoppedRetrieve.target = [finalTgt[0], Math.max(0.02, finalTgt[1]), finalTgt[2]];
      stoppedRetrieve.elapsedSec = battedFlightTime;
      capPos = [...stoppedRetrieve.target];
      capVisible = true;
    }
  };

  if ((isOnline || spectating) && pendingOnlineResult) {
    const msg = pendingOnlineResult;
    pendingOnlineResult = null;
    const prevBatterIdx = (match.half === 'top' ? match.away : match.home).batterIndex;
    match = msg.match;
    onlinePitchSeq = msg.nextPitchSeq;
    onlineTurnState = match.isGameOver ? 'game_over' : 'awaiting_pitch';
    const outcome = msg.resolution && msg.resolution.contact ? msg.resolution.outcome : 'OUT';
    const locCall = localizeServerCallout(locale, msg.callout.title, msg.callout.subtitle);
    if (pendingBattedFeedback) {
      pendingBattedFeedback.callLabel = msg.callout.title;
      pendingBattedFeedback.callColor = msg.callout.color;
      pendingBattedFeedback.resultDetail = msg.callout.subtitle || undefined;
    }
    let verdictSfx: 'strike' | 'ball' | 'out' | 'foul' | undefined;
    if (outcome === 'HR') {
      sfx.playHomeRunFanfare();
      presentationQueue.push({
        kind: 'big_hit',
        title: t('callHr'),
        sub: locCall.subtitle,
        isWalkOff: Boolean(match.isGameOver && !match.mercyTriggered),
      });
    } else if (outcome === 'OUT') {
      verdictSfx = 'out';
    } else if (outcome === 'FOUL') {
      verdictSfx = 'foul';
    } else {
      verdictSfx = 'ball';
      if (match.isGameOver && !match.mercyTriggered) {
        presentationQueue.push({ kind: 'big_hit', title: t('callWalkOff'), sub: locCall.title, isWalkOff: true });
      }
    }

    // Wait for camera pullback to home plate BEFORE showing the side dual feedback card + verdict tone in lockstep!
    presentationQueue.push({ kind: 'wait_camera_rest', maxSec: 1.85, elapsedSec: 0 });
    if (pendingBattedFeedback) {
      presentationQueue.push({
        kind: 'show_feedback',
        payload: pendingBattedFeedback,
        durationSec: getFeedbackDurationSec(),
        sfxTone: verdictSfx,
      });
      pendingBattedFeedback = null;
    } else if (verdictSfx) {
      sfx.playUmpireTone(verdictSfx);
    }

    if (msg.inningChanged && !match.isGameOver) {
      presentationQueue.push({
        kind: 'inning_change',
        inning: match.inning,
        half: match.half,
        awayRuns: match.away.totalRuns,
        homeRuns: match.home.totalRuns,
        isTieBreaker: isTieBreakerInning(match),
      });
    } else if (match.isGameOver) {
      enqueueGameOverPresentation();
    } else if (outcome !== 'FOUL') {
      const curBatting = match.half === 'top' ? match.away : match.home;
      if (curBatting.batterIndex !== prevBatterIdx) {
        const nextB = getCurrentBatter(match);
        presentationQueue.push({ kind: 'next_batter', orderNum: curBatting.batterIndex + 1, batterName: nextB.name });
      }
    }
    activateStoppedRetrieveIfNeeded(outcome === 'HR');
    enterResultPause();
    return;
  }

  const prevInning = match.inning;
  const prevHalf = match.half;
  const prevBatterIdx = (match.half === 'top' ? match.away : match.home).batterIndex;

  let outcome: ReturnType<typeof judgeBattedCap>;
  if (match.derby.active) {
    outcome = judgeBattedCap(activeBatted, { caughtInAir: battedCaughtInAir });
    applyDerbySwingResult(match, outcome === 'HR');
  } else {
    outcome = applyBattedOutcome(match, activeBatted, { caughtInAir: battedCaughtInAir });
  }

  const isBobbleHit = Boolean(activeCatchInfo?.bobbled && (outcome === '1B' || outcome === '2B' || outcome === '3B'));
  const isBlockedSingle = Boolean(activeCatchInfo?.blocked && outcome === '1B');

  let outTitle = 'OUT!';
  let outColor = '#f43f5e';
  let outDetail = '';
  let verdictSfx: 'strike' | 'ball' | 'out' | 'foul' | undefined;

  if (outcome === 'HR') {
    outTitle = 'HOME RUN!';
    outColor = '#d946ef';
    outDetail = `${activeBatted.maxDistanceM.toFixed(1)}m`;
    sfx.playHomeRunFanfare();
    presentationQueue.push({
      kind: 'big_hit',
      title: t('callHr'),
      sub: outDetail,
      isWalkOff: Boolean(match.isGameOver && !match.mercyTriggered),
    });
  } else if (outcome === '3B') {
    outTitle = 'TRIPLE!';
    outColor = '#38bdf8';
    outDetail = isBobbleHit ? 'FIELDER BOBBLE · SAFE!' : 'OFF WALL · 3B';
    verdictSfx = 'ball';
  } else if (outcome === '2B') {
    outTitle = 'DOUBLE!';
    outColor = '#38bdf8';
    outDetail = isBobbleHit ? 'FIELDER BOBBLE · SAFE!' : 'OFF WALL · 2B';
    verdictSfx = 'ball';
  } else if (outcome === '1B') {
    outTitle = 'SINGLE!';
    outColor = '#38bdf8';
    outDetail = isBobbleHit ? 'FIELDER BOBBLE · SAFE!' : isBlockedSingle ? 'OF CUTOFF · HELD TO 1B' : '';
    verdictSfx = 'ball';
  } else if (outcome === 'FOUL') {
    outTitle = 'FOUL';
    outColor = '#fb923c';
    verdictSfx = 'foul';
  } else {
    outTitle = 'OUT!';
    outColor = '#f43f5e';
    const catchPt = activeCatchInfo?.catchPos ?? activeCatchInfo?.pos ?? null;
    const isFoulFlyCatch = Boolean(battedCaughtInAir && catchPt && !isFair(catchPt[0], catchPt[2]));
    outDetail = isFoulFlyCatch ? 'FOUL OUT' : battedCaughtInAir ? 'OUTFIELD CATCH!' : 'INFIELD OUT!';
    verdictSfx = 'out';
  }

  if (pendingBattedFeedback) {
    pendingBattedFeedback.callLabel = outTitle;
    pendingBattedFeedback.callColor = outColor;
    pendingBattedFeedback.resultDetail = outDetail || undefined;
  }

  if (match.isGameOver && outcome !== 'HR' && outcome !== 'OUT' && outcome !== 'FOUL' && !match.mercyTriggered) {
    presentationQueue.push({
      kind: 'big_hit',
      title: t('callWalkOff'),
      sub: `${match.home.totalRuns} — ${match.away.totalRuns}`,
      isWalkOff: true,
    });
  }

  // Wait until camera pulls back & settles at home plate BEFORE popping the dual feedback card + verdict tone in lockstep!
  presentationQueue.push({ kind: 'wait_camera_rest', maxSec: 1.85, elapsedSec: 0 });
  if (pendingBattedFeedback) {
    presentationQueue.push({
      kind: 'show_feedback',
      payload: pendingBattedFeedback,
      durationSec: getFeedbackDurationSec(),
      sfxTone: verdictSfx,
    });
    pendingBattedFeedback = null;
  } else if (verdictSfx) {
    sfx.playUmpireTone(verdictSfx);
  }

  const inningChanged = match.inning !== prevInning || match.half !== prevHalf;
  if (inningChanged) {
    cpuAtBatBallEmoteSent = false;
  } else if (outcome !== 'FOUL') {
    const curBattingCheck = match.half === 'top' ? match.away : match.home;
    if (curBattingCheck.batterIndex !== prevBatterIdx) {
      cpuAtBatBallEmoteSent = false;
    }
  }
  if (inningChanged && !match.isGameOver) {
    presentationQueue.push({
      kind: 'inning_change',
      inning: match.inning,
      half: match.half,
      awayRuns: match.away.totalRuns,
      homeRuns: match.home.totalRuns,
      isTieBreaker: isTieBreakerInning(match),
    });
  } else if (match.isGameOver) {
    enqueueGameOverPresentation();
  } else if (outcome !== 'FOUL') {
    const curBatting = match.half === 'top' ? match.away : match.home;
    if (curBatting.batterIndex !== prevBatterIdx) {
      const nextB = getCurrentBatter(match);
      presentationQueue.push({ kind: 'next_batter', orderNum: curBatting.batterIndex + 1, batterName: nextB.name });
    }
  }

  activateStoppedRetrieveIfNeeded(outcome === 'HR');
  enterResultPause();
}

function showGameOverModal(): void {
  const winLabel =
    match.winner === 'home'
      ? `${match.home.name} ${t('winsSuffix')}`
      : match.winner === 'away'
        ? `${match.away.name} ${t('winsSuffix')}`
        : t('tieGame');

  const endReasonText =
    match.endReason === 'disconnect'
      ? disconnectWinText()
      : match.endReason === 'resign'
        ? t('labelResignWin')
        : match.endReason === 'pitch_clock'
          ? t('labelPitchClockWin')
          : '';
  const scoreSub = `${match.away.name} ${match.away.totalRuns} — ${match.home.totalRuns} ${match.home.name}`;

  transitionDirector.playGameSet(
    winLabel,
    endReasonText ? `${endReasonText} · ${scoreSub}` : scoreSub,
    Boolean(match.mercyTriggered),
  );

  // Safe DOM construction (zero innerHTML XSS exposure)
  resultBody.replaceChildren();
  const wrap = document.createElement('div');
  wrap.className = 'result-summary';

  const winnerEl = document.createElement('div');
  winnerEl.className = 'result-winner';
  winnerEl.textContent = winLabel;
  wrap.appendChild(winnerEl);

  const boxHost = document.createElement('div');
  boxHost.className = 'result-boxscore-host';
  renderBoxScore(boxHost, match, {
    team: t('bsTeam'),
    r: t('bsR'),
    h: t('bsH'),
    k: t('bsK'),
    bb: t('bsBb'),
    pitches: t('bsPitches'),
    hr: t('bsHr'),
    diff10: t('bsDiff10'),
    coldGameLabel: t('labelColdGame'),
    disconnectWinLabel: disconnectWinText(),
    disconnectTag: t('labelDisconnectTag'),
    resignWinLabel: t('labelResignWin'),
    resignTag: t('labelResignTag'),
    pitchClockWinLabel: t('labelPitchClockWin'),
    mvpLabel: t('labelMatchMvp'),
  });
  wrap.appendChild(boxHost);

  resultBody.appendChild(wrap);
  if (!resultDialog.open) resultDialog.showModal();
}

function enterResultPause(): void {
  phase = 'result';
  const catchExtra = catchCamHold.active ? catchCamHold.timer + 0.55 : 0;
  const wildExtra = wildCamHoldTimer > 0 ? wildCamHoldTimer + 0.35 : 0;
  const retrieveExtra = stoppedRetrieve.active && !stoppedRetrieve.pickedUp ? 1.85 : 0;
  resultDelayTimer = Math.max(1.05, catchExtra, wildExtra, retrieveExtra);
  if (catchCamHold.active) {
    cam.setFollowTarget(catchCamHold.pos);
  } else if (wildCamHoldTimer <= 0) {
    cam.setFollowTarget(null);
  }
  if (match.isGameOver && isOnline) {
    saveSession(null);
  }
  updateHudAndDocks();

  if (match.isGameOver && !presentationQueue.some((s) => s.kind === 'game_over')) {
    showGameOverModal();
  }
}

// --- Canvas Resize ---
function resizeCanvases(): void {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const isPort = h > w;
  const aspect = w / Math.max(1, h);

  let bufW: number;
  let bufH: number;
  if (isPort) {
    bufW = 270;
    bufH = Math.max(320, Math.round(270 / aspect));
  } else {
    bufH = 270;
    bufW = Math.max(360, Math.round(270 * aspect));
  }

  let resized = false;
  if (pixelCanvas.width !== bufW || pixelCanvas.height !== bufH) {
    pixelCanvas.width = bufW;
    pixelCanvas.height = bufH;
    resized = true;
  }
  pixelCtx.imageSmoothingEnabled = false;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const ovW = Math.round(w * dpr);
  const ovH = Math.round(h * dpr);
  if (overlayCanvas.width !== ovW || overlayCanvas.height !== ovH) {
    overlayCanvas.width = ovW;
    overlayCanvas.height = ovH;
    resized = true;
  }
  if (resized) {
    updateSafeCameraFraming(true);
  }
}

// --- Pointer & Keyboard Controls ---
function getBatTouchOffsetPx(): number {
  const rect = overlayCanvas.getBoundingClientRect();
  const ratio = cursorOffsetLevel === 'low' ? 0.11 : cursorOffsetLevel === 'high' ? 0.21 : 0.16;
  const minPx = cursorOffsetLevel === 'low' ? 54 : cursorOffsetLevel === 'high' ? 96 : 76;
  const maxPx = cursorOffsetLevel === 'low' ? 92 : cursorOffsetLevel === 'high' ? 154 : 124;
  return Math.max(minPx, Math.min(maxPx, Math.round(rect.height * ratio)));
}

function projectClientToHitPlane(clientX: number, clientY: number, yOffsetPx = 0): readonly [number, number, number] | null {
  const rect = overlayCanvas.getBoundingClientRect();
  const sx = ((clientX - rect.left) / Math.max(1, rect.width)) * cam.width;
  const sy = ((clientY - yOffsetPx - rect.top) / Math.max(1, rect.height)) * cam.height;
  return cam.screenToPlaneZ(sx, sy, HIT_PLANE_Z);
}

let pitchDragOffset = { x: 0, y: 0 };

function updateAimFromClient(clientX: number, clientY: number, yOffsetPx = 0): void {
  const hit = projectClientToHitPlane(clientX, clientY, yOffsetPx);
  if (!hit) return;

  const role = getCurrentRole();
  const maxX = PLATE_WIDTH * 1.45;

  if (role === 'pitcher' && (phase === 'idle' || phase === 'pitch_meter')) {
    const x = Math.max(-maxX, Math.min(maxX, hit[0] + pitchDragOffset.x));
    const y = Math.max(0.18, Math.min(1.38, hit[1] + pitchDragOffset.y));
    pitchTarget = { x, y };
    previewDirty = true;
  } else if (role === 'batter') {
    const x = Math.max(-maxX, Math.min(maxX, hit[0]));
    const y = Math.max(0.18, Math.min(1.38, hit[1]));
    batCursor = { x, y };
  }
}

let pointerDownOnCanvas = false;
let activeBatTouchId: number | null = null;
let batTouchStartX = 0;
let batTouchStartY = 0;
let batTouchLastX = 0;
let batTouchLastY = 0;
let batTouchUseOffset = false;
let batTouchOffsetPx = 96;
let batTouchHoldTimer: number | null = null;

function clearBatTouchHoldTimer(): void {
  if (batTouchHoldTimer !== null) {
    window.clearTimeout(batTouchHoldTimer);
    batTouchHoldTimer = null;
  }
}

overlayCanvas.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  pointerDownOnCanvas = true;
  if (getCurrentRole() === 'batter') {
    if (e.pointerType === 'mouse' || touchSwingMode === 'instant_tap') {
      updateAimFromClient(e.clientX, e.clientY, 0);
      if (phase === 'windup' || phase === 'pitch_flight') {
        triggerSwing();
      }
    } else {
      // Unified below-cursor drag & release + direct point tap:
      // - Touching below the strike zone (y < 0.42m) immediately places the cursor above the fingertip.
      // - Dragging (>= 6px) OR holding (>= 130ms) anywhere (including inside the strike zone) locks full upward offset so finger never blocks the cap.
      // - Quick tapping inside the strike zone (< 6px and < 130ms) swings directly at the tapped spot (zero offset).
      clearBatTouchHoldTimer();
      activeBatTouchId = e.pointerId;
      batTouchStartX = e.clientX;
      batTouchStartY = e.clientY;
      batTouchLastX = e.clientX;
      batTouchLastY = e.clientY;
      batTouchOffsetPx = getBatTouchOffsetPx();
      const rawHit = projectClientToHitPlane(e.clientX, e.clientY, 0);
      const startedBelow = rawHit !== null && rawHit[1] < 0.42;
      batTouchUseOffset = startedBelow;
      updateAimFromClient(e.clientX, e.clientY, batTouchUseOffset ? batTouchOffsetPx : 0);

      if (!batTouchUseOffset) {
        const pointerId = e.pointerId;
        batTouchHoldTimer = window.setTimeout(() => {
          batTouchHoldTimer = null;
          if (activeBatTouchId === pointerId && !batTouchUseOffset) {
            batTouchUseOffset = true;
            updateAimFromClient(batTouchLastX, batTouchLastY, batTouchOffsetPx);
          }
        }, 130);
      }
    }
  } else {
    // Allow grabbing either the slow (blue) or fast (red) control reticle smoothly without jumping
    pitchDragOffset = { x: 0, y: 0 };
    if (getCurrentRole() === 'pitcher' && showBreakPreview && previewRibbon && previewRibbon.curves.length >= 2) {
      const rawHit = projectClientToHitPlane(e.clientX, e.clientY, 0);
      if (rawHit) {
        const slow = previewRibbon.curves[0].landing;
        const fast = previewRibbon.curves[previewRibbon.curves.length - 1].landing;
        const sep = Math.hypot(fast[0] - slow[0], fast[1] - slow[1]);
        if (sep > 0.03) {
          const dSlow = Math.hypot(rawHit[0] - slow[0], rawHit[1] - slow[1]);
          const dFast = Math.hypot(rawHit[0] - fast[0], rawHit[1] - fast[1]);
          if (dSlow < 0.14 && dSlow < dFast) {
            pitchDragOffset = { x: pitchTarget.x - slow[0], y: pitchTarget.y - slow[1] };
          }
        }
      }
    }
    updateAimFromClient(e.clientX, e.clientY, 0);
  }
});
window.addEventListener('pointermove', (e) => {
  if (activeBatTouchId !== null && e.pointerId === activeBatTouchId) {
    batTouchLastX = e.clientX;
    batTouchLastY = e.clientY;
    if (!batTouchUseOffset) {
      const dist = Math.hypot(e.clientX - batTouchStartX, e.clientY - batTouchStartY);
      if (dist >= 6) {
        clearBatTouchHoldTimer();
        batTouchUseOffset = true;
      }
    }
    updateAimFromClient(e.clientX, e.clientY, batTouchUseOffset ? batTouchOffsetPx : 0);
  } else if (pointerDownOnCanvas || (getCurrentRole() === 'batter' && e.pointerType === 'mouse')) {
    updateAimFromClient(e.clientX, e.clientY, 0);
  }
});
window.addEventListener('pointerup', (e) => {
  if (activeBatTouchId !== null && e.pointerId === activeBatTouchId) {
    clearBatTouchHoldTimer();
    updateAimFromClient(e.clientX, e.clientY, batTouchUseOffset ? batTouchOffsetPx : 0);
    activeBatTouchId = null;
    batTouchUseOffset = false;
    if (getCurrentRole() === 'batter' && (phase === 'windup' || phase === 'pitch_flight')) {
      triggerSwing();
    }
  }
  pointerDownOnCanvas = false;
  pitchDragOffset = { x: 0, y: 0 };
});
window.addEventListener('pointercancel', (e) => {
  if (activeBatTouchId !== null && e.pointerId === activeBatTouchId) {
    clearBatTouchHoldTimer();
    activeBatTouchId = null;
    batTouchUseOffset = false;
  }
  pointerDownOnCanvas = false;
  pitchDragOffset = { x: 0, y: 0 };
});

function navigateBack(): boolean {
  for (const dlg of [resultDialog, settingsDialog, rulesDialog, watchDialog, friendDialog, cpuDialog, onlineModeDialog, menuDialog]) {
    if (dlg.open) {
      dlg.close();
      return true;
    }
  }
  if (onTitleScreen && onlineWaitingQueue) {
    onlineWaitingQueue = false;
    queueElapsedSec = 0;
    lobbyHub.hidden = false;
    queuePanel.hidden = true;
    if (onlineClient.connected) onlineClient.unqueue();
    updateHudAndDocks();
    return true;
  }
  if (!onTitleScreen) {
    menuDialog.showModal();
    return true;
  }
  return false;
}

window.addEventListener('keydown', (e) => {
  const targetTag = (e.target as HTMLElement | null)?.tagName ?? '';
  const inFormField = targetTag === 'INPUT' || targetTag === 'TEXTAREA' || targetTag === 'SELECT';

  if (e.code === 'Escape' || (e.code === 'Backspace' && !inFormField)) {
    if (navigateBack()) {
      e.preventDefault();
      return;
    }
  }

  if (
    inFormField ||
    menuDialog.open ||
    onlineModeDialog.open ||
    cpuDialog.open ||
    friendDialog.open ||
    watchDialog.open ||
    rulesDialog.open ||
    settingsDialog.open ||
    resultDialog.open
  ) {
    return;
  }
  keysPressed.add(e.code);

  if (e.code === 'Space') {
    e.preventDefault();
    if (e.repeat) return;
    const role = getCurrentRole();
    if (role === 'pitcher') {
      startSpringCharge();
    } else if (role === 'batter') {
      triggerSwing();
    }
  } else if (e.code === 'KeyC') {
    triggerAbsChallenge();
  } else if (e.code >= 'Digit1' && e.code <= 'Digit6' && getCurrentRole() === 'pitcher') {
    const idx = Number(e.code.replace('Digit', '')) - 1;
    if (PITCH_IDS[idx]) selectPitch(PITCH_IDS[idx]);
  }
});
window.addEventListener('keyup', (e) => {
  keysPressed.delete(e.code);
  if (e.code === 'Space' && springMeter.stage === 'charging') {
    e.preventDefault();
    releaseSpringThrow();
  }
});
window.addEventListener('blur', () => {
  keysPressed.clear();
  cancelSpringCharge();
});

// --- UI Event Bindings ---
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-mode]')) {
  btn.addEventListener('click', () => {
    const m = btn.dataset.mode as GameMode;
    standbyPriorityMode = false;
    startMode(m);
  });
}

for (const btn of pitchButtonsWrap.querySelectorAll<HTMLButtonElement>('.pitch-btn')) {
  btn.addEventListener('click', () => {
    const pid = btn.dataset.pitch as PitchId;
    selectPitch(pid);
  });
}

// Continuous Spring Pitch Launcher hold & release on both Pitch Button and Spring Chamber
function bindSpringControl(el: HTMLElement): void {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events without active pointerId
    }
    startSpringCharge();
  });
  el.addEventListener('pointerup', (e) => {
    if (springMeter.stage !== 'charging') return;
    e.preventDefault();
    releaseSpringThrow();
  });
  el.addEventListener('pointercancel', () => {
    cancelSpringCharge();
  });
}
bindSpringControl(btnThrow);
bindSpringControl(springChamberEl);

btnIbb.addEventListener('click', () => {
  if (spectating) return;
  if (isOnline) {
    if (onlineTurnState === 'awaiting_pitch' && canIntentionalWalk(match)) {
      onlineClient.sendIbb(onlinePitchSeq);
    }
    return;
  }
  if (applyIntentionalWalk(match)) {
    lastCallLabel = t('callIbb');
    emoteCtrl.showBroadcast(t('callIbb'), t('callIbbSub'), '#38bdf8', 2200);
    sfx.playUmpireTone('ball');
    presentationQueue.push({ kind: 'brief_pause', remainingSec: 0.9 });
    if (match.isGameOver) {
      presentationQueue.push({ kind: 'game_over' });
    } else {
      const curBatting = match.half === 'top' ? match.away : match.home;
      const nextB = getCurrentBatter(match);
      presentationQueue.push({ kind: 'next_batter', orderNum: curBatting.batterIndex + 1, batterName: nextB.name });
    }
    updateHudAndDocks();
  }
});

btnSwingType.addEventListener('click', () => {
  powerSwing = !powerSwing;
  btnSwingType.setAttribute('aria-pressed', String(powerSwing));
  btnSwingType.textContent = powerSwing ? t('btnPower') : t('btnNormal');
});

btnAbsChallenge.addEventListener('click', () => triggerAbsChallenge());

btnSound.addEventListener('click', () => {
  sfx.unlock();
  const nextMuted = !sfx.isMuted();
  sfx.setMuted(nextMuted);
  setSound.checked = !nextMuted;
  btnSound.textContent = nextMuted ? t('btnMute') : t('btnSfx');
  btnSound.setAttribute('aria-pressed', String(nextMuted));
});

btnMenu.addEventListener('click', () => {
  if (onTitleScreen && onlineWaitingQueue) {
    navigateBack();
    return;
  }
  cancelSpringCharge();
  if (isOnlineMenuTimerActive()) {
    onlineMenuTimerSec = ONLINE_MENU_TIMEOUT_SEC;
  } else {
    onlineMenuTimerSec = 0;
  }
  if (!menuDialog.open) menuDialog.showModal();
  updateOnlineMenuTimerUi();
});
btnMenuBack.addEventListener('click', () => {
  if (menuDialog.open) menuDialog.close();
});
btnMenuTitle.addEventListener('click', () => {
  if (menuDialog.open) menuDialog.close();
  if (isOnline && !spectating && !onTitleScreen && !match.isGameOver) {
    return;
  }
  returnToTitle();
});
btnResign.addEventListener('click', () => {
  if (menuDialog.open) menuDialog.close();
  if (isOnline && !spectating && !match.isGameOver) {
    onlineClient.resign();
  }
});
btnRules.addEventListener('click', () => {
  if (menuDialog.open) menuDialog.close();
  rulesDialog.showModal();
});
btnSettings.addEventListener('click', () => {
  if (menuDialog.open) menuDialog.close();
  selectSettingsTab('controls');
  settingsDialog.showModal();
});
btnNickChip.addEventListener('click', () => {
  cancelSpringCharge();
  if (menuDialog.open) menuDialog.close();
  selectSettingsTab('account');
  if (!settingsDialog.open) settingsDialog.showModal();
  onlineNameInput.focus();
  onlineNameInput.select();
});

// --- Online UI, Lobby Hub, Load/Stability Auto-CPU Failover & Spectating ---
function generateGuestName(): string {
  const pool = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split('');
  const rand = new Uint32Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(rand);
  } else {
    for (let i = 0; i < 6; i++) rand[i] = Math.floor(Math.random() * 0x100000000);
  }
  let out = '';
  for (let i = 0; i < 6; i++) {
    const idx = i + (rand[i] % (pool.length - i));
    const ch = pool[idx];
    pool[idx] = pool[i];
    out += ch;
  }
  return out;
}

const GUEST_NICK_KEY = 'capbaseball_guest_nick';
let guestNick = localStorage.getItem(GUEST_NICK_KEY);
if (!guestNick || !/^[A-Z0-9]{6}$/.test(guestNick) || new Set(guestNick).size !== 6) {
  guestNick = generateGuestName();
  localStorage.setItem(GUEST_NICK_KEY, guestNick);
}

const savedNickRaw = localStorage.getItem('capbaseball_nick');
const savedNick =
  savedNickRaw && savedNickRaw !== '瓶蓋玩家' && savedNickRaw !== 'PLAYER'
    ? savedNickRaw.trim().slice(0, 12)
    : null;
if (savedNickRaw === '瓶蓋玩家' || savedNickRaw === 'PLAYER') {
  localStorage.removeItem('capbaseball_nick');
} else if (savedNick && savedNick !== savedNickRaw) {
  localStorage.setItem('capbaseball_nick', savedNick);
}
function updateNickGreeting(explicitName?: string): void {
  const raw = (explicitName ?? onlineNameInput.value).trim().slice(0, 12);
  const display =
    raw && raw !== '瓶蓋玩家' && raw !== 'PLAYER'
      ? raw
      : (onlineNameInput.placeholder || 'PLAYER');
  nickChipLabel.textContent = display;
}

onlineNameInput.placeholder = guestNick;
if (savedNick) {
  onlineNameInput.value = savedNick;
}
updateNickGreeting(savedNick ?? undefined);
onlineNameInput.addEventListener('change', () => {
  const raw = onlineNameInput.value.trim().slice(0, 12);
  if (raw && raw !== '瓶蓋玩家' && raw !== 'PLAYER') {
    onlineNameInput.value = raw;
    localStorage.setItem('capbaseball_nick', raw);
    updateNickGreeting(raw);
  } else {
    localStorage.removeItem('capbaseball_nick');
    onlineNameInput.value = '';
    updateNickGreeting(guestNick!);
  }
});

function getOnlinePlayerName(): string {
  const n = onlineNameInput.value.trim().slice(0, 12);
  if (n && n !== '瓶蓋玩家' && n !== 'PLAYER') {
    localStorage.setItem('capbaseball_nick', n);
    updateNickGreeting(n);
    return n;
  }
  updateNickGreeting(guestNick!);
  return guestNick!;
}

function cancelQueueToCpu(registerStandby = true): void {
  autoFallbackToCpu(
    t('callNoOpponent'),
    registerStandby && onlineClient.connected && !onlineClient.isServerBusy && !onlineClient.isUnstable
      ? t('standbyNoticeSub')
      : t('callAutoCpuSub'),
    registerStandby,
  );
}

function autoFallbackToCpu(title: string, detail: string, registerStandby = false): void {
  onlineWaitingQueue = false;
  queueElapsedSec = 0;
  lobbyHub.hidden = false;
  queuePanel.hidden = true;
  if (registerStandby) {
    standbyOptedOut = false;
    standbyPriorityMode = true;
    standbyEntryNoticeShown = true;
  } else {
    standbyOptedOut = true;
    standbyPriorityMode = false;
  }
  if (onlineClient.connected) {
    onlineClient.unqueue();
  }
  if (friendDialog.open) friendDialog.close();
  startMode(onlineModeChoice === 'tiebreak' ? 'tiebreak' : 'quick3', true);
  const loc = localizeServerCallout(locale, title, detail);
  emoteCtrl.showSystem(loc.title, loc.subtitle, '#f97316', 3600);
}

btnOfferAccept.addEventListener('click', () => {
  if (!pendingMatchOffer) return;
  const id = pendingMatchOffer.offerId;
  hideMatchOfferToast();
  if (onlineClient.connected) {
    onlineClient.replyMatchOffer(id, true);
  }
});

btnOfferDecline.addEventListener('click', () => {
  if (!pendingMatchOffer) return;
  const id = pendingMatchOffer.offerId;
  standbyOptedOut = true;
  updateStandbyToggleBtn();
  hideMatchOfferToast();
  if (onlineClient.connected) {
    onlineClient.replyMatchOffer(id, false);
    onlineClient.leaveStandby();
  }
});

onlineClient.onNetUpdate((m) => {
  if (!m.connected) {
    topOnlinePill.dataset.quality = 'offline';
    topOnlinePill.title = t('netLocal');
    topOnlineText.textContent = t('netOfflineMode');
  } else if (m.serverLoad === 'red') {
    topOnlinePill.dataset.quality = 'busy';
    topOnlinePill.title = `${t('netBusy')} (${m.serverLagMs}ms) · RTT ${m.rttMs}ms`;
    topOnlineText.textContent = `${t('livePrefix')} ${lastOnlineCount}`;
  } else if (m.serverLoad === 'yellow') {
    topOnlinePill.dataset.quality = 'fair';
    topOnlinePill.title = `RTT ${m.rttMs}ms · Load YELLOW`;
    topOnlineText.textContent = `${t('livePrefix')} ${lastOnlineCount}`;
  } else {
    topOnlinePill.dataset.quality = m.quality;
    topOnlinePill.title = `RTT ${m.rttMs}ms · Jitter ${m.jitterMs}ms`;
    topOnlineText.textContent = `${t('livePrefix')} ${lastOnlineCount}`;
  }

  // If queuing and connection drops/becomes unstable OR server reaches red overload -> auto-match CPU!
  if (onTitleScreen && onlineWaitingQueue) {
    if (!m.connected || m.quality === 'poor') {
      autoFallbackToCpu('SERVER OFFLINE', 'AUTO-MATCHED VS CPU');
    } else if (m.serverLoad === 'red') {
      autoFallbackToCpu('SERVER BUSY', 'AUTO-MATCHED VS CPU');
    }
  }
});

async function startOnlineMatchmaking(mode: OnlineMode): Promise<void> {
  onlineModeChoice = mode;
  updateModeSwitchUi();
  if (onlineModeDialog.open) onlineModeDialog.close();
  // Actively clicking Online Match re-enables online standby invites for this session
  standbyOptedOut = false;
  standbyPriorityMode = true;
  updateStandbyToggleBtn();

  // If browser or server is offline, do a fast 1.2s probe and immediately enter CPU mode (no 40s wait!)
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    autoFallbackToCpu('SERVER OFFLINE', 'AUTO-MATCHED VS CPU');
    return;
  }
  if (!onlineClient.connected) {
    try {
      await onlineClient.connect(getOnlinePlayerName(), 1200);
    } catch {
      autoFallbackToCpu('SERVER OFFLINE', 'AUTO-MATCHED VS CPU');
      return;
    }
  }

  // Pre-check server green-zone load & network stability before queuing
  if (onlineClient.connected && onlineClient.isServerBusy) {
    autoFallbackToCpu('SERVER BUSY', 'AUTO-MATCHED VS CPU');
    return;
  }
  if (onlineClient.connected && onlineClient.isUnstable) {
    autoFallbackToCpu('UNSTABLE NET', 'AUTO-MATCHED VS CPU');
    return;
  }

  lobbyHub.hidden = true;
  queuePanel.hidden = false;
  onlineWaitingQueue = true;
  queueElapsedSec = 0;
  queueStatusText.textContent = formatQueueStatusText(0);
  updateHudAndDocks();
  try {
    await onlineClient.connect(getOnlinePlayerName(), 1500);
    if (onlineClient.isServerBusy) {
      autoFallbackToCpu('SERVER BUSY', 'AUTO-MATCHED VS CPU');
      return;
    }
    if (onlineClient.isUnstable) {
      autoFallbackToCpu('UNSTABLE NET', 'AUTO-MATCHED VS CPU');
      return;
    }
    onlineClient.queue(onlineModeChoice, getOnlinePlayerName());
  } catch {
    autoFallbackToCpu('SERVER OFFLINE', 'AUTO-MATCHED VS CPU');
  }
}

btnHubPlay.addEventListener('click', () => {
  sfx.unlock();
  if (!onlineModeDialog.open) onlineModeDialog.showModal();
});

for (const btn of onlineModeDialog.querySelectorAll<HTMLButtonElement>('[data-online-mode]')) {
  btn.addEventListener('click', () => {
    const mode: OnlineMode = btn.dataset.onlineMode === 'tiebreak' ? 'tiebreak' : 'quick3';
    void startOnlineMatchmaking(mode);
  });
}

btnQueueCancel.addEventListener('click', () => {
  onlineWaitingQueue = false;
  queueElapsedSec = 0;
  lobbyHub.hidden = false;
  queuePanel.hidden = true;
  if (onlineClient.connected) onlineClient.unqueue();
  updateHudAndDocks();
});

btnQueueCpu.addEventListener('click', () => cancelQueueToCpu(false));

btnHubCpu.addEventListener('click', () => {
  sfx.unlock();
  if (!cpuDialog.open) cpuDialog.showModal();
});

btnHubFriend.addEventListener('click', async () => {
  sfx.unlock();
  resetFriendCreateUi();
  friendStatusMsg.textContent = t('friendConnecting');
  if (!friendDialog.open) friendDialog.showModal();
  try {
    await onlineClient.connect(getOnlinePlayerName(), 1500);
    friendStatusMsg.textContent = t('friendConnected');
  } catch {
    friendStatusMsg.textContent = t('friendUnreachable');
  }
});

function setWatchMessage(text: string): void {
  watchListEl.replaceChildren();
  const p = document.createElement('p');
  p.className = 'watch-empty';
  p.textContent = text;
  watchListEl.appendChild(p);
}

btnHubWatch.addEventListener('click', async () => {
  sfx.unlock();
  setWatchMessage(t('watchLoading'));
  if (!watchDialog.open) watchDialog.showModal();
  try {
    await onlineClient.connect(getOnlinePlayerName(), 1500);
    onlineClient.listRooms();
  } catch {
    setWatchMessage(t('friendUnreachable'));
  }
});

btnWatchRefresh.addEventListener('click', async () => {
  try {
    await onlineClient.connect(getOnlinePlayerName(), 1500);
    onlineClient.listRooms();
  } catch {
    setWatchMessage(t('friendUnreachable'));
  }
});

for (const btn of friendModeSwitch.querySelectorAll<HTMLButtonElement>('[data-friend-mode]')) {
  btn.addEventListener('click', () => {
    const m = btn.dataset.friendMode;
    selectedFriendMode = m === 'tiebreak' ? 'tiebreak' : 'quick3';
    updateModeSwitchUi();
  });
}

btnRoomCreate.addEventListener('click', () => {
  btnRoomCreate.hidden = true;
  friendCreateOptions.hidden = false;
});

btnRoomCreateBack.addEventListener('click', () => {
  resetFriendCreateUi();
});

btnRoomCreateConfirm.addEventListener('click', async () => {
  try {
    await onlineClient.connect(getOnlinePlayerName());
    onlineClient.createRoom(selectedFriendMode, getOnlinePlayerName(), friendMercyRule.checked);
    friendCreateOptions.hidden = true;
    friendStatusMsg.textContent = t('friendCreating');
  } catch {
    friendStatusMsg.textContent = t('friendConnFailed');
  }
});

btnRoomJoin.addEventListener('click', async () => {
  const code = roomCodeInput.value.trim().toUpperCase();
  if (code.length !== 4) {
    friendStatusMsg.textContent = t('friendEnterCode');
    return;
  }
  try {
    await onlineClient.connect(getOnlinePlayerName());
    onlineClient.joinRoom(code, getOnlinePlayerName());
    friendStatusMsg.textContent = `${t('friendJoining')} ${code}...`;
  } catch {
    friendStatusMsg.textContent = t('friendConnFailed');
  }
});

btnCopyCode.addEventListener('click', () => {
  const code = roomCodeDisplay.textContent?.trim() || '';
  if (code) {
    void navigator.clipboard?.writeText(code);
    friendStatusMsg.textContent = `${t('friendCopiedCode')} ${code}`;
  }
});

btnCopyLink.addEventListener('click', () => {
  const code = roomCodeDisplay.textContent?.trim() || '';
  if (code) {
    const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
    void navigator.clipboard?.writeText(url);
    friendStatusMsg.textContent = t('friendCopiedLink');
  }
});

function renderWatchRooms(rooms: LiveRoomInfo[]): void {
  watchListEl.replaceChildren();
  if (rooms.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'watch-empty';
    empty.textContent = t('watchEmpty');
    watchListEl.appendChild(empty);
    return;
  }
  for (const r of rooms) {
    const row = document.createElement('div');
    row.className = 'watch-item';

    // Col 1: Inning & Outs (gold big number + outs subtitle)
    const leftCol = document.createElement('div');
    leftCol.className = 'wi-left';
    const innEl = document.createElement('span');
    innEl.className = 'wi-inning';
    innEl.textContent = `${r.half === 'top' ? '▲' : '▼'}${r.inning}`;
    const outsEl = document.createElement('span');
    outsEl.className = 'wi-outs';
    outsEl.textContent = `${r.outs ?? 0} ${t('watchOuts')}`;
    leftCol.append(innEl, outsEl);

    // Col 2: Two stacked player rows with team jersey icon + clean player name
    const playersCol = document.createElement('div');
    playersCol.className = 'wi-players';

    const makePlayerRow = (side: 'away' | 'home', rawName: string) => {
      const pRow = document.createElement('div');
      pRow.className = 'wi-player-row';
      const av = document.createElement('span');
      av.className = `wi-avatar ${side}`;
      av.textContent = side === 'away' ? '黑' : '黃';
      const nm = document.createElement('span');
      nm.className = `wi-name ${side}`;
      nm.textContent = formatScorebugTeamName(rawName);
      pRow.append(av, nm);
      return pRow;
    };
    playersCol.append(makePlayerRow('away', r.awayName), makePlayerRow('home', r.homeName));

    // Col 3: Two stacked scores aligned 1:1 with the players
    const scoresCol = document.createElement('div');
    scoresCol.className = 'wi-scores';
    const awaySc = document.createElement('span');
    awaySc.className = 'wi-score';
    awaySc.textContent = String(r.awayScore);
    const homeSc = document.createElement('span');
    homeSc.className = 'wi-score';
    homeSc.textContent = String(r.homeScore);
    scoresCol.append(awaySc, homeSc);

    // Col 4: LIVE / FRIEND + Mode tag on top + rounded pill Watch button below
    const actCol = document.createElement('div');
    actCol.className = 'wi-action';
    const tagsRow = document.createElement('div');
    tagsRow.className = 'wi-tags';
    const kind = r.roomKind === 'friend' ? 'friend' : 'live';
    const kindTag = document.createElement('span');
    kindTag.className = `wi-kind ${kind}`;
    kindTag.textContent = kind === 'friend' ? t('roomTagFriend') : t('roomTagLive');
    const modeTag = document.createElement('span');
    const modeKey = r.mode === 'tiebreak' ? 'tiebreak' : 'quick3';
    modeTag.className = `wi-mode ${modeKey}`;
    modeTag.textContent = t(modeKey === 'tiebreak' ? 'watchModeTiebreak' : 'watchModeQuick3');
    tagsRow.append(kindTag, modeTag);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wi-watch-btn';
    btn.textContent = t('watchBtn');
    btn.addEventListener('click', () => {
      onlineClient.watchRoom(r.code);
    });
    actCol.append(tagsRow, btn);

    row.append(leftCol, playersCol, scoresCol, actCol);
    watchListEl.appendChild(row);
  }
}

function enterOnlineMatch(
  msg: Extract<ServerMessage, { type: 'match_start' | 'state_sync' }>,
): void {
  isOnline = true;
  spectating = false;
  onlineWaitingQueue = false;
  queueElapsedSec = 0;
  hideMatchOfferToast();
  lobbyHub.hidden = false;
  queuePanel.hidden = true;
  onlineSide = msg.side;
  onlineRoomCode = msg.code;
  onlineSpectatorCount = msg.spectators ?? 0;
  onlinePitchSeq = msg.pitchSeq;
  onlineTurnState = msg.turnState;
  pendingOnlineResult = null;
  queuedOnlinePitchResult = null;
  disconnectCause = null;
  match = msg.match;
  visualInning = match.inning;
  visualHalf = match.half;
  lastAutoLineupKey = '';
  syncVisualBatterHandedness();
  wildCapRoll.active = false;

  onTitleScreen = false;
  titleScreen.hidden = true;
  scoreboardEl.hidden = false;
  if (friendDialog.open) friendDialog.close();
  if (watchDialog.open) watchDialog.close();
  if (resultDialog.open) resultDialog.close();

  phase = match.isGameOver ? 'result' : 'idle';
  pitcherFrame = 0;
  batterAnim = 'ready';
  batterAnimTime = 0;
  capVisible = false;
  capTrail = [];
  hitFx = null;
  currentAtBatPitches = [];
  clearPresentationQueue();
  catcherReturn.active = false;
  transitionDirector.clear();
  emoteCtrl.clearHistory();
  emoteCtrl.setOnlineSendEnabled(true);
  emoteCtrl.setVisible(true);
  btnMuteEmotes.hidden = false;
  btnStandbyToggle.hidden = true;
  resetOnlineFreezeState();
  absPromptTimer = 0;
  absReplay = null;
  batterSwungThisPitch = false;
  batCursor = { x: 0, y: 0.72 };
  cam.resetImmediate();
  resetOutfielders(allFielders);
  selectPitch('straight');
  pendingPitchTelemetry = '';
  lastPitchTelemetry = getCurrentRole() === 'pitcher' ? t('telYourPitch') : t('telWaitingPitch');
  resetPitchClock();
  updateHudAndDocks();
  updateSafeCameraFraming(true);
  if (msg.type === 'match_start' && !match.isGameOver) {
    transitionDirector.playMatchStart(match.away.name, match.home.name);
  }
  if (match.isGameOver) {
    saveSession(null);
    showGameOverModal();
  }
}

function enterSpectateMatch(msg: Extract<ServerMessage, { type: 'spectate_sync' }>): void {
  isOnline = true;
  spectating = true;
  onlineWaitingQueue = false;
  hideMatchOfferToast();
  onlineSide = null;
  onlineRoomCode = msg.code;
  onlineSpectatorCount = msg.spectators ?? 0;
  onlinePitchSeq = msg.pitchSeq;
  onlineTurnState = msg.turnState;
  pendingOnlineResult = null;
  queuedOnlinePitchResult = null;
  disconnectCause = null;
  match = msg.match;
  visualInning = match.inning;
  visualHalf = match.half;
  lastAutoLineupKey = '';
  syncVisualBatterHandedness();
  wildCapRoll.active = false;

  onTitleScreen = false;
  titleScreen.hidden = true;
  scoreboardEl.hidden = false;
  if (watchDialog.open) watchDialog.close();
  if (resultDialog.open) resultDialog.close();

  phase = match.isGameOver ? 'result' : 'idle';
  pitcherFrame = 0;
  batterAnim = 'ready';
  batterAnimTime = 0;
  capVisible = false;
  capTrail = [];
  hitFx = null;
  currentAtBatPitches = [];
  clearPresentationQueue();
  catcherReturn.active = false;
  transitionDirector.clear();
  emoteCtrl.clearHistory();
  emoteCtrl.setOnlineSendEnabled(true);
  emoteCtrl.setVisible(true);
  btnMuteEmotes.hidden = false;
  btnStandbyToggle.hidden = true;
  absPromptTimer = 0;
  absReplay = null;
  batterSwungThisPitch = false;
  batCursor = { x: 0, y: 0.72 };
  cam.resetImmediate();
  resetOutfielders(allFielders);
  lastPitchTelemetry = t('telLiveSpectate');
  if (msg.activePitch) {
    const p = msg.activePitch;
    launchPitch(p.pitchId, p.speedKmh, p.targetX, p.targetY, p.errorX, p.errorY, p.seed);
  }
  updateHudAndDocks();
  updateSafeCameraFraming(true);
  if (match.isGameOver) {
    showGameOverModal();
  }
}

function applyOnlinePitchResult(msg: PitchResultMsg): void {
  lastPitchTelemetry = msg.telemetry;

  if (msg.ibb || msg.clockViolation) {
    const prevBatterIdx = (match.half === 'top' ? match.away : match.home).batterIndex;
    match = msg.match;
    onlinePitchSeq = msg.nextPitchSeq;
    onlineTurnState = match.isGameOver ? 'game_over' : 'awaiting_pitch';
    resetSpringMeter();
    const loc = localizeServerCallout(locale, msg.callout.title, msg.callout.subtitle);
    lastCallLabel = loc.subtitle ? `${loc.title} ${loc.subtitle}` : loc.title;
    emoteCtrl.showBroadcast(loc.title, loc.subtitle || loc.title, msg.callout.color, 2400);
    sfx.playUmpireTone('ball');
    presentationQueue.push({ kind: 'brief_pause', remainingSec: 0.9 });
    if (match.isGameOver) {
      presentationQueue.push({ kind: 'game_over' });
    } else {
      const curBatting = match.half === 'top' ? match.away : match.home;
      if (curBatting.batterIndex !== prevBatterIdx) {
        const nextB = getCurrentBatter(match);
        presentationQueue.push({ kind: 'next_batter', orderNum: curBatting.batterIndex + 1, batterName: nextB.name });
      }
    }
    enterResultPause();
    return;
  }

  const plateX = msg.platePos ? msg.platePos[0] : activePitch ? simToField(activePitch.plateCrossPos)[0] : 0;
  const plateY = msg.platePos ? msg.platePos[1] : activePitch ? simToField(activePitch.plateCrossPos)[1] : 0.72;

  if (msg.resolution && msg.resolution.contact) {
    // Defer applying msg.match until finishBattedPlay() so:
    // 1) match.isGameOver does NOT freeze batted_flight before finishBattedPlay -> showGameOverModal
    // 2) match.half / scoreboard runs don't spoil or swap team colors mid-flight!
    const res = msg.resolution;
    pendingOnlineResult = msg;
    activeBatted = simulateBattedCap(res.battedParams);
    activeCatchInfo = (res.catchInfo as CatchInfo | undefined) ?? null;
    if (activeCatchInfo?.blocked) {
      const blk = simulateOutfieldGroundBlock(activeBatted, buildFullDefense(outfielders));
      if (blk.blocked) {
        activeBatted = blk.battedResult;
        activeCatchInfo.fielderId = blk.fielderId ?? activeCatchInfo.fielderId;
        activeCatchInfo.fielderIndex = blk.fielderIndex ?? activeCatchInfo.fielderIndex;
        activeCatchInfo.blockTimeSec = blk.blockTimeSec;
        activeCatchInfo.blockPos = blk.blockPos;
      }
    }
    bobbledTriggered = false;
    preCatchTriggered = false;
    catchCamHold.active = false;
    catchCamHold.timer = 0;
    const ev = Math.round(res.exitSpeedKmh);
    const [bvx, bvy, bvz] = res.battedParams.velocity;
    const la =
      typeof res.launchAngleDeg === 'number'
        ? res.launchAngleDeg
        : Math.round((Math.atan2(bvy, Math.hypot(bvx, bvz)) * 180) / Math.PI);
    // Defer showing dual feedback card until batted play finishes & camera pulls back to home plate!
    const swingDotX = res.hitField ? res.hitField[0] : plateX;
    const swingDotY = res.hitField ? res.hitField[1] : plateY;
    pendingBattedFeedback = {
      kind: 'swing',
      pitchCode: lastPitchCode,
      speedKmh: lastPitchSpeedKmh,
      plateX: swingDotX,
      plateY: swingDotY,
      callLabel: res.outcome,
      callColor: res.color,
      dtTiming: res.dtTiming,
      timingLabel: res.label,
      timingColor: res.color,
      batX: msg.swingData ? msg.swingData.batX : swingLockedBatPos.x,
      batY: msg.swingData ? msg.swingData.batY : swingLockedBatPos.y,
      powerSwing: msg.swingData ? msg.swingData.swingMode === 'power' : powerSwing,
      contact: true,
      contactGrade: res.quality.toUpperCase(),
      exitSpeedKmh: ev,
      launchAngleDeg: la,
    };
    if (activeBatted.overFence) {
      transitionDirector.triggerHitStop(0.048);
      transitionDirector.triggerSlowMo(0.62, 0.44);
    } else if (res.quality === 'perfect') {
      transitionDirector.triggerHitStop(0.04);
    }

    if (getCurrentRole() === 'pitcher' || spectating) {
      batterAnim = 'swing_contact';
      batterAnimTime = 0;
      batterSwungThisPitch = true;
    }
    sfx.playBatCrack(
      activeBatted.overFence
        ? 'hr'
        : res.quality === 'perfect'
          ? 'perfect'
          : res.quality === 'good'
            ? 'good'
            : 'weak',
    );
    cam.addShake(activeBatted.overFence ? 0.08 : 0.035, 0.22);
    hitFx = {
      active: true,
      pos: [res.hitField[0], res.hitField[1], HIT_PLANE_Z],
      kind: activeBatted.overFence ? 'hr_burst' : 'hit',
      elapsedSec: 0,
    };
    phase = 'batted_flight';
    battedFlightTime = 0;
    battedCaughtInAir = false;
    battedBouncesPlayed = 0;
    battedFencePlayed = false;
    battedHrBurstPlayed = false;
    stoppedRetrieve.active = false;
    stoppedRetrieve.pickedUp = false;
    stoppedRetrieve.elapsedSec = 0;
    bounceRings = [];
    touchRing = null;
    fenceImpact = null;
    hrBurst = null;
    fenceFlashAlpha = 0;
    capTrail = [];
    updateHudAndDocks();
    return;
  }

  // No contact (strike / ball / uncaught 3rd / wild pitch)
  const prevBatterIdx = (match.half === 'top' ? match.away : match.home).batterIndex;
  const prevBatterName = getCurrentBatter(match).name;
  match = msg.match;
  onlinePitchSeq = msg.nextPitchSeq;
  onlineTurnState = match.isGameOver ? 'game_over' : 'awaiting_pitch';
  if ((getCurrentRole() === 'pitcher' || spectating) && msg.swung) {
    batterAnim = 'follow_through';
    batterAnimTime = 0;
    batterSwungThisPitch = true;
  }
  const coTitle = msg.callout.title;
  const onlineWildKind: 'uncaught_3rd' | 'wild_pitch' | 'passed_ball' | null =
    msg.outcome === 'UNCAUGHT_THIRD_STRIKE' || coTitle === 'UNCAUGHT 3RD'
      ? 'uncaught_3rd'
      : coTitle === 'PASSED BALL' || coTitle === 'WALK + PASSED BALL'
        ? 'passed_ball'
        : msg.outcome === 'WILD_PITCH' || coTitle === 'WILD PITCH' || coTitle === 'WALK + WILD PITCH'
          ? 'wild_pitch'
          : null;
  const isCatcherReturnable = onlineWildKind === null;
  if (isCatcherReturnable) {
    startCatcherReturn(catcherReturn, getPitchingTeamColor(), transitionDirector.config.speed === 'compact');
  } else {
    startWildCapVisuals(
      plateX,
      plateY,
      onlineWildKind === 'uncaught_3rd',
      onlineWildKind === 'passed_ball',
    );
  }
  if (msg.outcome === 'BALL') {
    sfx.playUmpireTone('ball');
  } else if (onlineWildKind === 'uncaught_3rd') {
    sfx.playUmpireTone('out');
  } else {
    sfx.playUmpireTone('strike');
  }

  const isStrikeout =
    coTitle === 'STRIKE OUT!' ||
    (match.strikes === 0 && match.lastEvent.includes('strikes out'));

  if (msg.swung) {
    const swingMissDot = msg.resolution?.hitField
      ? msg.resolution.hitField
      : activePitch
        ? simToField(activePitch.hitPlanePos)
        : ([plateX, plateY, HIT_PLANE_Z] as const);
    const missPayload: SwingFeedbackPayload = {
      kind: 'swing',
      pitchCode: lastPitchCode,
      speedKmh: lastPitchSpeedKmh,
      plateX: swingMissDot[0],
      plateY: swingMissDot[1],
      callLabel: msg.callout.title,
      callColor: msg.callout.color,
      resultDetail: msg.callout.subtitle || undefined,
      dtTiming: msg.resolution?.dtTiming ?? 0,
      timingLabel: msg.resolution?.detail || msg.resolution?.label || 'MISS',
      timingColor: msg.resolution?.color || '#f43f5e',
      batX: msg.swingData ? msg.swingData.batX : swingLockedBatPos.x,
      batY: msg.swingData ? msg.swingData.batY : swingLockedBatPos.y,
      powerSwing: msg.swingData ? msg.swingData.swingMode === 'power' : powerSwing,
      contact: false,
    };
    if (onlineWildKind) enqueueWildPlayBanner(onlineWildKind, prevBatterName);
    presentationQueue.push({ kind: 'show_feedback', payload: missPayload, durationSec: getFeedbackDurationSec() });
  } else {
    const takePayload: SwingFeedbackPayload = {
      kind: 'take',
      pitchCode: lastPitchCode,
      speedKmh: lastPitchSpeedKmh,
      plateX,
      plateY,
      callLabel: msg.callout.title,
      callColor: msg.callout.color,
      resultDetail: msg.callout.subtitle || undefined,
    };
    const canAbs =
      !spectating &&
      Boolean(match.lastChallenge && !match.lastChallenge.challenged) &&
      onlineSide === match.lastChallenge?.eligibleSide &&
      match.absChallenges[onlineSide] > 0;
    if (canAbs) {
      // Scheme B (原地翻牌感): Show side card immediately with 3x3 zone masked until ABS decision ends!
      showOnZoneFeedback(takePayload, getFeedbackDurationSec(), true);
      startAbsPromptWindow();
      presentationQueue.push({ kind: 'wait_abs' });
      presentationQueue.push({ kind: 'show_feedback', payload: takePayload, durationSec: getFeedbackDurationSec() });
      if (onlineWildKind) enqueueWildPlayBanner(onlineWildKind, prevBatterName);
    } else if (
      match.lastChallenge &&
      !match.lastChallenge.challenged &&
      match.absChallenges[match.lastChallenge.eligibleSide] > 0
    ) {
      // Opponent / spectator: show pitch card while holding strikeout/inning_change/game_over
      // until the challenger's full 2.2s ABS decision window expires!
      oppAbsWaitTimer = 2.2;
      presentationQueue.push({ kind: 'show_feedback', payload: takePayload, durationSec: getFeedbackDurationSec() });
      presentationQueue.push({ kind: 'wait_opp_abs' });
      if (onlineWildKind) enqueueWildPlayBanner(onlineWildKind, prevBatterName);
    } else {
      if (onlineWildKind) enqueueWildPlayBanner(onlineWildKind, prevBatterName);
      presentationQueue.push({ kind: 'show_feedback', payload: takePayload, durationSec: getFeedbackDurationSec() });
    }
  }

  if (isStrikeout && !match.isGameOver) {
    presentationQueue.push({ kind: 'strikeout', batterName: prevBatterName });
  }
  if (msg.inningChanged && !match.isGameOver) {
    presentationQueue.push({
      kind: 'inning_change',
      inning: match.inning,
      half: match.half,
      awayRuns: match.away.totalRuns,
      homeRuns: match.home.totalRuns,
      isTieBreaker: isTieBreakerInning(match),
    });
  } else if (match.isGameOver) {
    let onlineWalkOffSub: string | undefined;
    if (!match.mercyTriggered && !isStrikeout) {
      const title = msg.callout.title;
      if (onlineWildKind === 'uncaught_3rd') onlineWalkOffSub = `${prevBatterName} · ${t('callUncaught3rd')}`;
      else if (title === 'WALK + WILD PITCH' || title === 'WALK + PASSED BALL') onlineWalkOffSub = t('callAbsWalkWildSub');
      else if (onlineWildKind === 'passed_ball') onlineWalkOffSub = t('callPassedBall');
      else if (onlineWildKind === 'wild_pitch') onlineWalkOffSub = t('callWildPitch');
      else if (title === 'WALK (BB)' || msg.clockViolation) onlineWalkOffSub = `${prevBatterName} · ${t('callWalk')}`;
    }
    enqueueGameOverPresentation(onlineWalkOffSub);
  } else {
    const curBatting = match.half === 'top' ? match.away : match.home;
    if (curBatting.batterIndex !== prevBatterIdx) {
      const nextB = getCurrentBatter(match);
      presentationQueue.push({ kind: 'next_batter', orderNum: curBatting.batterIndex + 1, batterName: nextB.name });
    }
  }

  enterResultPause();
}

onlineClient.onMessage((msg) => {
  switch (msg.type) {
    case 'welcome': {
      lastOnlineCount = msg.stats.online;
      topOnlineText.textContent = `${t('livePrefix')} ${lastOnlineCount}`;
      handleServerVersion(msg.version);
      if (typeof msg.updateAtMs === 'number' && msg.updateAtMs > 0) {
        setServerUpdateCountdown(msg.updateAtMs);
      }
      syncClientActivity(true);
      syncStandbyRegistration(true);
      break;
    }
    case 'stats': {
      lastOnlineCount = msg.stats.online;
      topOnlineText.textContent = `${t('livePrefix')} ${lastOnlineCount}`;
      break;
    }
    case 'spectator_count': {
      if (isOnline && !onTitleScreen) {
        onlineSpectatorCount = msg.count;
        sbSpecNumEl.textContent = `: ${onlineSpectatorCount}`;
      }
      break;
    }
    case 'room_created': {
      saveSession({ code: msg.code, token: msg.token });
      roomCodeDisplay.textContent = msg.code;
      btnRoomCreate.hidden = true;
      friendCreateOptions.hidden = true;
      roomCreatedBox.hidden = false;
      if (!friendDialog.open) friendDialog.showModal(); // also after resuming a waiting room
      friendStatusMsg.textContent = `${t('roomCodePrefix')} ${msg.code} · ${t('friendReady')}`;
      break;
    }
    case 'room_joined': {
      saveSession({ code: msg.code, token: msg.token });
      friendStatusMsg.textContent = `${t('friendJoined')} ${msg.code}`;
      break;
    }
    case 'match_start': {
      closeReconnectPrompt();
      saveSession({ code: msg.code, token: msg.token });
      enterOnlineMatch(msg);
      break;
    }
    case 'state_sync': {
      closeReconnectPrompt();
      enterOnlineMatch(msg);
      if (msg.activePitch) {
        const p = msg.activePitch;
        onlineTurnState = 'awaiting_swing';
        launchPitch(p.pitchId, p.speedKmh, p.targetX, p.targetY, p.errorX, p.errorY, p.seed);
      }
      break;
    }
    case 'room_list': {
      renderWatchRooms(msg.rooms);
      break;
    }
    case 'spectate_sync': {
      enterSpectateMatch(msg);
      break;
    }
    case 'unwatched': {
      spectating = false;
      break;
    }
    case 'batter_side': {
      // Handedness is fixed per lineup player (#99 NastYboY = LHB, #18 Skywalker = RHB).
      if (!isActivePlayMotion()) {
        syncVisualBatterHandedness();
      }
      break;
    }
    case 'pitch_launch': {
      const p: PitchLaunchMsg = msg;
      onlinePitchSeq = p.pitchSeq;
      onlineTurnState = 'awaiting_swing';
      if (visualInning !== match.inning || visualHalf !== match.half) {
        // Opponent finished their inning-change transition first and already pitched: catch up immediately
        presentationQueue = presentationQueue.filter((s) => s.kind !== 'inning_change');
        transitionDirector.clear();
        visualInning = match.inning;
        visualHalf = match.half;
        updateHudAndDocks();
      }
      syncVisualBatterHandedness();
      launchPitch(p.pitchId, p.speedKmh, p.targetX, p.targetY, p.errorX, p.errorY, p.seed);
      break;
    }
    case 'pitch_result': {
      if (msg.ibb || msg.clockViolation) {
        queuedOnlinePitchResult = null;
        applyOnlinePitchResult(msg);
      } else if (phase === 'windup' || phase === 'pitch_flight') {
        // Queue until local pitch visually arrives at contact/plate so pitcher sees pitch + batter swing in order!
        queuedOnlinePitchResult = msg;
      } else if (
        phase === 'awaiting_result' &&
        (getCurrentRole() === 'pitcher' || spectating) &&
        msg.swung &&
        !batterSwungThisPitch
      ) {
        // Play visible swing buildup (load -> swing_early -> swing_contact) before launching batted_flight!
        queuedOnlinePitchResult = msg;
        batterSwungThisPitch = true;
        batterAnim = 'load';
        batterAnimTime = 0;
      } else {
        queuedOnlinePitchResult = null;
        applyOnlinePitchResult(msg);
      }
      break;
    }
    case 'abs_result': {
      const prevBatterIdx = (match.half === 'top' ? match.away : match.home).batterIndex;
      const prevBatterName = getCurrentBatter(match).name;
      match = msg.match;
      onlinePitchSeq = msg.pitchSeq;
      onlineTurnState = match.isGameOver ? 'game_over' : 'awaiting_pitch';
      absPromptTimer = 0;
      oppAbsWaitTimer = 0;
      btnAbsChallenge.hidden = true;
      clearPresentationQueue();
      transitionDirector.clear();
      absReplay = {
        active: true,
        plateX: msg.plateX,
        plateY: msg.plateY,
        trueCall: msg.trueCall,
        umpireCall: msg.umpireCall,
        overturned: msg.overturned,
        marginCm: msg.marginCm,
        elapsedSec: 0,
        durationSec: 2.2,
      };
      sfx.playUmpireTone(msg.overturned ? 'ball' : 'strike');
      if (match.isGameOver) saveSession(null);
      else resetPitchClock();

      // Queue post-ABS transitions cleanly after Hawk-Eye replay finishes.
      presentationQueue.push({ kind: 'wait_abs_replay' });
      enqueuePostAbsOutcome({
        overturned: msg.overturned,
        outcome: msg.outcome ?? (msg.trueCall === 'strike' ? 'STRIKE' : 'BALL'),
        wildKind: msg.wildKind ?? null,
        prevBatterIdx,
        prevBatterName,
      });
      updateHudAndDocks();
      break;
    }
    case 'pause_state': {
      const wasOppPaused =
        onlineSide !== null && onlinePausedSides.some((s) => s !== onlineSide);
      const wasSelfPaused =
        onlineSide !== null && onlinePausedSides.includes(onlineSide);
      onlinePausedSides = msg.pausedSides;
      onlinePauseRemainingSec = msg.remainingSec;
      const nowOppPaused =
        onlineSide !== null && onlinePausedSides.some((s) => s !== onlineSide);
      const nowSelfPaused =
        onlineSide !== null && onlinePausedSides.includes(onlineSide);

      if (nowOppPaused && !wasOppPaused) {
        cancelSpringCharge();
        emoteCtrl.showSystem(t('callOpponentPaused'), `${Math.max(1, Math.ceil(msg.remainingSec))}s`, '#f97316', 2800);
      } else if (!nowOppPaused && wasOppPaused && onlinePausedSides.length === 0) {
        emoteCtrl.showSystem(t('callPlayBall'), '', '#4ade80', 1800);
      }
      // If server's authoritative 20s timeout unpaused us while a dialog is still open, close it cleanly!
      if (wasSelfPaused && !nowSelfPaused && (menuDialog.open || rulesDialog.open || settingsDialog.open)) {
        if (rulesDialog.open) rulesDialog.close();
        if (settingsDialog.open) settingsDialog.close();
        if (menuDialog.open) menuDialog.close();
        menuOnlineTimerEl.hidden = true;
        onlineMenuTimerSec = 0;
        lastSentOnlineMenuPaused = false;
        emoteCtrl.showSystem(t('callMenuTimeout'), t('callResumingMatch'), '#f97316', 2400);
      }
      updateHudAndDocks();
      break;
    }
    case 'opponent_disconnected': {
      onlineOpponentDisconnected = true;
      cancelSpringCharge();
      emoteCtrl.showSystem(t('callOpponentOffline'), `${t('callWaitingReconnect')} (${msg.graceSec}s)...`, '#f97316', 3200);
      updateHudAndDocks();
      break;
    }
    case 'opponent_reconnected': {
      onlineOpponentDisconnected = false;
      emoteCtrl.showSystem(t('callReconnected'), t('callPlayBall'), '#4ade80', 2200);
      updateHudAndDocks();
      break;
    }
    case 'match_over': {
      if (phase === 'batted_flight' && msg.reason === 'completed') {
        break;
      }
      queuedOnlinePitchResult = null;
      pendingOnlineResult = null;
      resetOnlineFreezeState();
      match = msg.match;
      disconnectCause = msg.disconnectCause ?? null;
      if (!match.endReason) {
        if (msg.reason === 'disconnect_timeout') match.endReason = 'disconnect';
        else if (msg.reason === 'resign') match.endReason = 'resign';
        else if (msg.reason === 'pitch_clock_forfeit') match.endReason = 'pitch_clock';
      }
      visualInning = match.inning;
      visualHalf = match.half;
      syncVisualBatterHandedness();
      onlineTurnState = 'game_over';
      phase = 'result';
      cam.setFollowTarget(null);
      saveSession(null);
      updateHudAndDocks();
      showGameOverModal();
      break;
    }
    case 'emote': {
      const stripTeam = (s: string) => s.replace(/^(?:中正黑|中正黃)\s+/, '').trim();
      const teamFallback =
        msg.side === 'away' ? stripTeam(match.away.name) : msg.side === 'home' ? stripTeam(match.home.name) : '';
      const displayName = (msg.senderName && msg.senderName.trim()) || teamFallback;
      if (msg.side === 'spectator') {
        const isOwnSpec = spectating && msg.senderName === getOnlinePlayerName();
        emoteCtrl.showBubble(msg.id, displayName || t('watchPrefix'), !isOwnSpec, true);
      } else {
        const isOpp = !spectating && onlineSide !== null && msg.side !== onlineSide;
        emoteCtrl.showBubble(msg.id, displayName, isOpp, false);
      }
      break;
    }
    case 'match_offer': {
      if (isOnline || onTitleScreen || standbyOptedOut) {
        onlineClient.replyMatchOffer(msg.offerId, false);
        break;
      }
      pendingMatchOffer = {
        offerId: msg.offerId,
        opponentName: msg.opponentName,
        mode: msg.mode,
        timeoutSec: msg.timeoutSec || 15,
        visible: false,
        shownAtMs: 0,
        expiresAtMs: 0,
      };
      break;
    }
    case 'offer_cancelled': {
      const matchedPending = pendingMatchOffer && pendingMatchOffer.offerId === msg.offerId;
      const wasVisible = Boolean(matchedPending && pendingMatchOffer!.visible);
      if (matchedPending) {
        hideMatchOfferToast();
      }
      if (msg.reason === 'timeout') {
        standbyOptedOut = true;
        updateStandbyToggleBtn();
      } else if (msg.reason === 'taken') {
        // Race lost: keep contender in priority standby and notify!
        standbyOptedOut = false;
        standbyPriorityMode = true;
        updateStandbyToggleBtn();
        if (wasVisible || !matchedPending) {
          emoteCtrl.showSystem(t('offerTakenTitle'), t('offerTakenSub'), '#f97316', 3200);
        }
      } else if (msg.reason === 'waiter_cancelled') {
        if (wasVisible || !matchedPending) {
          emoteCtrl.showSystem(t('offerCancelledTitle'), t('offerCancelledSub'), '#94a3b8', 2600);
        }
      } else if (wasVisible && msg.reason === 'expired') {
        emoteCtrl.showSystem(t('offerExpired'), t('offerExpiredSub'), '#94a3b8', 2600);
      }
      break;
    }
    case 'session_status': {
      if (!msg.active) {
        closeReconnectPrompt();
        // Never wipe saved session if another live tab owns the seat (`alreadyActive`),
        // or while actively connected to this match in the current tab
        if (!msg.alreadyActive && (!isOnline || onTitleScreen)) {
          saveSession(null);
        }
        break;
      }
      const sess = loadSession();
      if (!sess || sess.code !== msg.code) {
        closeReconnectPrompt();
        break;
      }
      if (msg.waiting || (isOnline && !spectating && !onTitleScreen)) {
        // Waiting friend room OR player already on the live match screen after a brief network blip:
        // silently auto-reconnect without interrupting with a modal confirmation dialog
        closeReconnectPrompt();
        onlineClient.reconnect(sess.code, sess.token);
        break;
      }
      openReconnectPrompt({
        code: sess.code,
        token: sess.token,
        roomKind: msg.roomKind,
        opponentName: msg.opponentName,
        remainingSec: msg.remainingSec,
      });
      break;
    }
    case 'notice': {
      if (msg.kind === 'draining') {
        setServerUpdateCountdown(msg.updateAtMs, msg.countdownSec ?? 600);
        emoteCtrl.showSystem(t('callMaintenance'), t('callMaintenanceSub'), '#f97316', 3600);
      }
      break;
    }
    case 'error': {
      friendStatusMsg.textContent = msg.message;
      if (friendDialog.open && roomCreatedBox.hidden && friendCreateOptions.hidden && btnRoomCreate.hidden) {
        btnRoomCreate.hidden = false;
      }
      if (msg.code === 'server_busy') {
        autoFallbackToCpu('SERVER BUSY', 'AUTO-MATCHED VS CPU');
      } else if (msg.code === 'draining') {
        onlineWaitingQueue = false;
        queueElapsedSec = 0;
        lobbyHub.hidden = false;
        queuePanel.hidden = true;
        emoteCtrl.showSystem(t('callMaintenance'), t('callMaintenanceSub'), '#f97316', 3400);
        updateHudAndDocks();
      } else if (msg.code === 'reconnect_failed') {
        saveSession(null);
      } else if (msg.code === 'room_not_found' && spectating && !onTitleScreen) {
        returnToTitle();
      } else if (msg.code === 'opponent_left') {
        emoteCtrl.showSystem(t('callOpponentLeft'), msg.message.toUpperCase(), '#f97316', 2800);
        saveSession(null);
      }
      break;
    }
  }
});

setLanguage.addEventListener('change', () => {
  const v = setLanguage.value;
  if (v === 'auto' || v === 'zh-TW' || v === 'ja' || v === 'en') {
    localePref = v;
    saveLocalePref(localePref);
    locale = getActiveLocale(localePref);
    t = createTranslator(locale);
    applyLocaleToDom();
  }
});
setTouchSwing.addEventListener('change', () => {
  const v = setTouchSwing.value;
  if (v === 'drag_release' || v === 'instant_tap') {
    touchSwingMode = v;
    try {
      localStorage.setItem(TOUCH_SWING_KEY, v);
    } catch {
      // ignore
    }
  }
});
setDifficulty.addEventListener('change', () => {
  difficulty = Number(setDifficulty.value) || 3;
});
setGuideRing.addEventListener('change', () => {
  showGuideRing = setGuideRing.checked;
});
setBreakPreview.addEventListener('change', () => {
  showBreakPreview = setBreakPreview.checked;
  updateBreakPreview();
  updateHudAndDocks();
});
setSound.addEventListener('change', () => {
  const muted = !setSound.checked;
  sfx.setMuted(muted);
  btnSound.textContent = muted ? t('btnMute') : t('btnSfx');
  btnSound.setAttribute('aria-pressed', String(muted));
});
setCursorOffset.addEventListener('change', () => {
  const v = setCursorOffset.value;
  if (v === 'low' || v === 'mid' || v === 'high') {
    cursorOffsetLevel = v;
    try {
      localStorage.setItem(CURSOR_OFFSET_KEY, v);
    } catch {
      // ignore
    }
  }
});
setTransitionSpeed.addEventListener('change', () => {
  const v = setTransitionSpeed.value === 'compact' ? 'compact' : 'normal';
  transitionDirector.config.speed = v;
  try {
    localStorage.setItem(TRANS_SPEED_KEY, v);
  } catch {
    // ignore
  }
});
setFx.addEventListener('change', () => {
  transitionDirector.config.fxEnabled = setFx.checked;
  try {
    localStorage.setItem(FX_ENABLED_KEY, setFx.checked ? '1' : '0');
  } catch {
    // ignore
  }
});
setEmoteSfx.addEventListener('change', () => {
  emoteCtrl.sfxEnabled = setEmoteSfx.checked;
  try {
    localStorage.setItem(EMOTE_SFX_KEY, setEmoteSfx.checked ? '1' : '0');
  } catch {
    // ignore
  }
});
btnMuteEmotes.addEventListener('click', () => {
  emoteCtrl.mutedOpponent = !emoteCtrl.mutedOpponent;
  btnMuteEmotes.textContent = emoteCtrl.mutedOpponent ? t('btnUnmuteEmotes') : t('btnMuteEmotes');
  topOnlineText.textContent = onlineClient.connected
    ? `${t('livePrefix')} ${lastOnlineCount}`
    : t('netOfflineMode');
  updateStandbyToggleBtn();
});
btnStandbyToggle.addEventListener('click', () => {
  standbyOptedOut = !standbyOptedOut;
  syncStandbyRegistration(false);
});

// Dialog close & Safari closedby="any" fallback (modern-web-guidance 'dialog')
for (const dlg of [menuDialog, onlineModeDialog, cpuDialog, friendDialog, watchDialog, rulesDialog, settingsDialog, resultDialog]) {
  dlg.addEventListener('close', () => {
    const val = dlg.returnValue;
    dlg.returnValue = '';
    if (dlg === resultDialog) {
      if (val === 'menu' || val === '') {
        returnToTitle();
      }
    } else if (dlg === friendDialog && roomCreatedBox.hidden) {
      resetFriendCreateUi();
    }
  });
}

if (!('closedBy' in HTMLDialogElement.prototype)) {
  const outside = (e: PointerEvent, dialog: HTMLDialogElement) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll<HTMLDialogElement>('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) dialog.close();
    });
  }
}

// --- Main Simulation & Render Loop ---
let lastTime = performance.now();
let wasPresentationLocked = false;

function step(now: number): void {
  const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  const timeSec = now / 1000;
  const fx = transitionDirector.stepFx(rawDt);
  const dt = fx.dt;

  resizeCanvases();

  // Matchmaking 40s fallback timer (enters CPU without re-inflating standby if timed out)
  if (onTitleScreen && onlineWaitingQueue) {
    queueElapsedSec += rawDt;
    const secs = Math.floor(queueElapsedSec);
    queueStatusText.textContent = formatQueueStatusText(secs);
    if (queueElapsedSec >= 40) {
      cancelQueueToCpu(false);
    }
  }

  // Server pre-update countdown banner tick
  if (serverUpdateAtMs !== null) {
    updatePreUpdateBannerUi();
  }

  // Non-blocking standby online match offer card (waits until current ball finishes before appearing, then auto-dismisses after 20s)
  if (pendingMatchOffer) {
    if (isOnline || onTitleScreen) {
      hideMatchOfferToast();
    } else if (!pendingMatchOffer.visible) {
      if (phase === 'idle' && presentationQueue.length === 0 && !transitionDirector.isActive()) {
        const nowMs = Date.now();
        cancelSpringCharge();
        pendingMatchOffer.visible = true;
        pendingMatchOffer.shownAtMs = nowMs;
        pendingMatchOffer.expiresAtMs = nowMs + pendingMatchOffer.timeoutSec * 1000;
        lastOfferRenderedSec = -1;
        motBodyEl.textContent = `${t('offerBodyPrefix')} ${pendingMatchOffer.opponentName} · ${getOnlineModeLabel(pendingMatchOffer.mode)}`;
        motBarFillEl.style.width = '100%';
        matchOfferToast.hidden = false;
        onlineClient.sendOfferShown(pendingMatchOffer.offerId);
      }
    } else {
      const remMs = pendingMatchOffer.expiresAtMs - Date.now();
      if (remMs <= 0) {
        // Treat 20s timeout identically to declining: close modal, opt out for session, remove from standby queue & pass opponent to next player
        const expiredId = pendingMatchOffer.offerId;
        standbyOptedOut = true;
        updateStandbyToggleBtn();
        hideMatchOfferToast();
        if (onlineClient.connected) {
          onlineClient.replyMatchOffer(expiredId, false);
          onlineClient.leaveStandby();
        }
      } else {
        const totalMs = Math.max(1000, pendingMatchOffer.timeoutSec * 1000);
        motBarFillEl.style.width = `${Math.max(0, Math.min(100, (remMs / totalMs) * 100))}%`;
        const remSec = Math.ceil(remMs / 1000);
        if (remSec !== lastOfferRenderedSec) {
          lastOfferRenderedSec = remSec;
          motTimerEl.textContent = `${remSec}s`;
        }
      }
    }
  }

  // Smooth strike zone fade (fades to 0 as soon as pitch_flight begins)
  const targetSzAlpha =
    !onTitleScreen && (phase === 'idle' || phase === 'pitch_meter' || phase === 'windup') ? 1 : 0;
  strikeZoneAlpha += (targetSzAlpha - strikeZoneAlpha) * Math.min(1, rawDt * 14);

  syncManualPauseInterrupt();
  const paused = isGamePaused();

  if (!paused) {
    stepCatcherReturn(catcherReturn, rawDt);
    if (onZoneFeedback) {
      if (onZoneFeedback.absMasked) {
        // Hold crisp & visible while ABS decision window is active (Scheme B: zero premature fade!)
        onZoneFeedback.elapsedSec = 0;
      } else {
        if (typeof onZoneFeedback.absRevealElapsed === 'number') {
          onZoneFeedback.absRevealElapsed += rawDt;
        }
        onZoneFeedback.elapsedSec += rawDt;
        if (onZoneFeedback.elapsedSec >= onZoneFeedback.durationSec) {
          onZoneFeedback = null;
          updateHudAndDocks();
        }
      }
    }
    stepPresentationQueue(rawDt);
    const nowLocked = isPlayCallActive();
    if (nowLocked !== wasPresentationLocked) {
      wasPresentationLocked = nowLocked;
      updateHudAndDocks();
    }

    // Online mode menu pause sync & countdown: notify server so BOTH players' Pitch Clocks freeze!
    syncOnlineMenuPauseState();
    if (onlinePausedSides.length > 0 && onlinePauseRemainingSec > 0) {
      const prevWhole = Math.ceil(onlinePauseRemainingSec);
      onlinePauseRemainingSec = Math.max(0, onlinePauseRemainingSec - rawDt);
      if (Math.ceil(onlinePauseRemainingSec) !== prevWhole) {
        updateHudAndDocks();
      }
    }
    if (oppAbsWaitTimer > 0) {
      oppAbsWaitTimer = Math.max(0, oppAbsWaitTimer - rawDt);
      if (oppAbsWaitTimer === 0) {
        updateHudAndDocks();
      }
    }
    if (isOnlineMenuTimerActive() && (menuDialog.open || rulesDialog.open || settingsDialog.open)) {
      if (onlineMenuTimerSec <= 0) {
        onlineMenuTimerSec = ONLINE_MENU_TIMEOUT_SEC;
      }
      onlineMenuTimerSec = Math.max(0, onlineMenuTimerSec - rawDt);
      updateOnlineMenuTimerUi();
      if (onlineMenuTimerSec <= 0) {
        if (rulesDialog.open) rulesDialog.close();
        if (settingsDialog.open) settingsDialog.close();
        if (menuDialog.open) menuDialog.close();
        menuOnlineTimerEl.hidden = true;
        syncOnlineMenuPauseState();
        emoteCtrl.showSystem(t('callMenuTimeout'), t('callResumingMatch'), '#f97316', 2400);
      }
    } else if (onlineMenuTimerSec > 0) {
      onlineMenuTimerSec = 0;
      menuOnlineTimerEl.hidden = true;
    }

    // ABS prompt & replay decay (synchronized with Play Call card fade-out)
    if (absPromptTimer > 0) {
      absPromptTimer = Math.max(0, absPromptTimer - rawDt);
      if (absPromptTimer === 0) {
        btnAbsChallenge.hidden = true;
        btnAbsChallenge.style.opacity = '1';
        updateHudAndDocks();
      } else if (absPromptTimer < 0.4) {
        btnAbsChallenge.style.opacity = String(absPromptTimer / 0.4);
      } else {
        btnAbsChallenge.style.opacity = '1';
      }
    }
    if (absReplay && absReplay.active) {
      absReplay.elapsedSec += dt;
      if (absReplay.elapsedSec >= absReplay.durationSec) {
        absReplay = null;
        updateHudAndDocks();
      }
    }

    // Decay batted-ball visual effects
    bounceRings = bounceRings.filter((r) => {
      r.ageSec += dt;
      return r.ageSec < r.maxAgeSec;
    });
    if (touchRing) {
      touchRing.ageSec += dt;
      if (touchRing.ageSec >= touchRing.maxAgeSec) touchRing = null;
    }
    if (fenceImpact) {
      fenceImpact.ageSec += dt;
      if (fenceImpact.ageSec >= fenceImpact.maxAgeSec) fenceImpact = null;
    }
    if (hrBurst) {
      hrBurst.ageSec += dt;
      if (hrBurst.ageSec >= hrBurst.maxAgeSec) hrBurst = null;
    }
    if (fenceFlashAlpha > 0) {
      fenceFlashAlpha = Math.max(0, fenceFlashAlpha - dt * 2.2);
      if (fenceFlashAlpha === 0) fenceFlashAngle = undefined;
    }

    // Keyboard cursor movement
    const moveSpd = 0.85 * dt;
    let kx = 0;
    let ky = 0;
    if (keysPressed.has('KeyA') || keysPressed.has('ArrowLeft')) kx -= 1;
    if (keysPressed.has('KeyD') || keysPressed.has('ArrowRight')) kx += 1;
    if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) ky += 1;
    if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) ky -= 1;
    if (kx !== 0 || ky !== 0) {
      if (getCurrentRole() === 'batter') {
        batCursor.x = Math.max(-0.35, Math.min(0.35, batCursor.x + kx * moveSpd));
        batCursor.y = Math.max(0.22, Math.min(1.25, batCursor.y + ky * moveSpd));
      } else if (getCurrentRole() === 'pitcher' && phase === 'idle') {
        pitchTarget.x = Math.max(-0.35, Math.min(0.35, pitchTarget.x + kx * moveSpd));
        pitchTarget.y = Math.max(0.22, Math.min(1.25, pitchTarget.y + ky * moveSpd));
        updateBreakPreview();
      }
    }

    if (hitFx && hitFx.active) {
      hitFx.elapsedSec += dt;
      if (hitFx.elapsedSec > 0.45) hitFx.active = false;
    }

    // Pitch Clock tick (15s bases empty / 20s runners on base; paused during Feedback, ABS, Transitions, or Menu pause)
    if (isPitchClockEnabled()) {
      const clockPhaseActive =
        phase === 'idle' || (phase === 'pitch_meter' && springMeter.stage === 'charging');
      const clockRunning =
        clockPhaseActive &&
        !isPlayCallActive() &&
        (!isOnline || onlineTurnState === 'awaiting_pitch');
      if (clockRunning) {
        pitchClockSec = Math.max(0, pitchClockSec - dt);
        const whole = Math.ceil(pitchClockSec);
        if (whole < pitchClockLastWhole) {
          pitchClockLastWhole = whole;
          if (whole > 0 && whole <= 5) {
            sfx.playClockTick(whole <= 2);
          }
        }
        if (pitchClockSec <= 0 && !isOnline && !spectating) {
          resetSpringMeter();
          const prevBatterIdx = (match.half === 'top' ? match.away : match.home).batterIndex;
          const res = applyPitchClockViolation(match);
          if (res.applied) {
            sfx.playUmpireTone('ball');
            const detailTxt = res.walked ? t('callAutoWalk') : t('callAutoBall');
            lastCallLabel = `${t('callPitchClock')} ${detailTxt}`;
            emoteCtrl.showBroadcast(t('callPitchClock'), detailTxt, '#f97316', 2400);
            presentationQueue.push({ kind: 'brief_pause', remainingSec: 0.9 });
            if (match.isGameOver) {
              enqueueGameOverPresentation(res.walked && !match.mercyTriggered ? `${t('callPitchClock')} · ${t('callAutoWalk')}` : undefined);
            } else {
              const curBatting = match.half === 'top' ? match.away : match.home;
              if (curBatting.batterIndex !== prevBatterIdx) {
                const nextB = getCurrentBatter(match);
                presentationQueue.push({ kind: 'next_batter', orderNum: curBatting.batterIndex + 1, batterName: nextB.name });
              }
            }
            enterResultPause();
          }
        }
      }
      updatePitchClockUi(clockRunning);
    } else {
      updatePitchClockUi(false);
    }

    // Phase updates (always allow in-flight batted_flight and result to finish even if match.isGameOver!)
    if (!onTitleScreen && (!match.isGameOver || phase === 'batted_flight' || phase === 'result')) {
      if (phase === 'idle') {
        batterAnimTime += dt;
        if (!isOnline && !spectating && getCurrentRole() === 'batter' && match.mode !== 'hotseat2p') {
          if (!isPlayCallActive()) {
            cpuAutoPitchTimer -= dt;
            if (cpuAutoPitchTimer <= 0) {
              const choice = chooseCpuPitch(difficulty, match.balls, match.strikes);
              launchPitch(choice.pitchId, choice.speedKmh, choice.targetX, choice.targetY, choice.scatterX, choice.scatterY);
            }
          }
        }
      } else if (phase === 'pitch_meter') {
      batterAnimTime += dt;
      if (springMeter.stage === 'charging') {
        if (springMeter.charge < 0.995) {
          // Smooth continuous spring compression (~1.14s from 0 -> 100%)
          springMeter.charge = Math.min(1, springMeter.charge + dt * 0.88);
        } else {
          // Tight tremor when held at maximum compression
          springMeter.overOsc += dt * 26;
          springMeter.charge = 0.96 + Math.sin(springMeter.overOsc) * 0.04;
        }
        renderSpringMeterUi();
      } else if (springMeter.stage === 'rebounding') {
        springMeter.reboundTime += dt;
        const u = Math.max(0, Math.min(1, springMeter.reboundTime / Math.max(0.05, springMeter.reboundDur)));
        // Fast spring launch decelerating smoothly to the exact apex (highest point)
        springMeter.pos = springMeter.peak * (1 - Math.pow(1 - u, 3));
        if (
          springMeter.bestIndicateTime < 0 &&
          springMeter.pos >= SPRING_BEST_START &&
          springMeter.pos <= SPRING_OVER_START
        ) {
          springMeter.bestIndicateTime = 0;
        } else if (springMeter.bestIndicateTime >= 0) {
          springMeter.bestIndicateTime += dt;
        }
        renderSpringMeterUi();
        if (u >= 1) {
          springMeter.pos = springMeter.peak;
          springMeter.stage = 'locked';
          if (
            springMeter.bestIndicateTime < 0 &&
            springMeter.peak >= SPRING_BEST_START &&
            springMeter.peak <= SPRING_OVER_START
          ) {
            springMeter.bestIndicateTime = 0;
          }
          renderSpringMeterUi();
        }
      } else if (springMeter.stage === 'locked') {
        if (springMeter.bestIndicateTime >= 0) {
          springMeter.bestIndicateTime += dt;
        }
        springMeter.lockTimer -= dt;
        if (springMeter.lockTimer <= 0) {
          commitSpringPitch(springMeter.peak);
        }
      }
    } else if (phase === 'windup') {
      batterAnimTime += dt;
      windupTime += dt;
      pitcherFrame = 8 + windupTime * 28;
      if (pitcherFrame >= sprites.pitcherMeta.release_frame) {
        phase = 'pitch_flight';
        pitchFlightTime = 0;
        if (activePitch) {
          const f0 = activePitch.sampleAt(0);
          capPos = simToField([f0.y[0], f0.y[1], f0.y[2]]);
          capNormalField = simNormalToField(f0.normalWorld);
          capTrail = [capPos];
        }
        capVisible = true;
        sfx.playPitchWhoosh();
        updateHudAndDocks();
      }
    } else if (phase === 'pitch_flight' && activePitch) {
      windupTime += dt;
      pitcherFrame = Math.min(59, 8 + windupTime * 28);
      pitchFlightTime += dt;

      const f = activePitch.sampleAt(pitchFlightTime);
      capPos = simToField([f.y[0], f.y[1], f.y[2]]);
      capNormalField = simNormalToField(f.normalWorld);
      capTrail.push(capPos);
      if (capTrail.length > 8) capTrail.shift();

      if (
        cpuSwingPlan &&
        cpuSwingPlan.shouldSwing &&
        !batterSwungThisPitch &&
        pitchFlightTime >= Math.max(0.05, cpuSwingPlan.swingTimeSec - SWING_LEAD_SEC)
      ) {
        batCursor = { x: cpuSwingPlan.aimX, y: cpuSwingPlan.aimY };
        triggerSwing();
        swingTargetContactTimeSec = cpuSwingPlan.swingTimeSec;
      }

      // Online pitcher/spectator: start visible batter swing buildup SWING_LEAD_SEC before queued contact/plate time
      let queuedContactT = activePitch.flightTimeSec;
      if ((isOnline || spectating) && queuedOnlinePitchResult) {
        const q = queuedOnlinePitchResult;
        queuedContactT =
          q.resolution && q.resolution.contact
            ? Math.max(0.12, Math.min(activePitch.flightTimeSec, activePitch.hitPlaneTimeSec + (q.resolution.dtTiming ?? 0)))
            : activePitch.flightTimeSec;
        if (
          (getCurrentRole() === 'pitcher' || spectating) &&
          q.swung &&
          !batterSwungThisPitch &&
          pitchFlightTime >= Math.max(0.02, queuedContactT - SWING_LEAD_SEC)
        ) {
          batterSwungThisPitch = true;
          batterAnim = 'load';
          batterAnimTime = 0;
        }
      }

      const dispatchPendingSwingCheck = (): boolean => {
        if (swingChecked || !activePitch) return false;
        swingChecked = true;
        if (isOnline && !spectating) {
          if (getCurrentRole() === 'batter') {
            onlineNoSwingSentForSeq = onlinePitchSeq;
            onlineClient.sendSwingInput({
              pitchSeq: onlinePitchSeq,
              flightTimeSec: swingTargetContactTimeSec,
              batX: swingLockedBatPos.x,
              batY: swingLockedBatPos.y,
              swingMode: powerSwing ? 'power' : 'normal',
              batterSide: batterHandedness === 'right' ? 'R' : 'L',
            });
            phase = 'awaiting_result';
            updateHudAndDocks();
          }
          return false;
        }
        if (!isOnline) {
          return resolveContact(
            swingTargetContactTimeSec - activePitch.hitPlaneTimeSec,
            swingLockedBatPos.x,
            swingLockedBatPos.y,
          );
        }
        return false;
      };

      if (batterSwungThisPitch) {
        batterAnimTime += dt;
        if (batterAnim === 'load' && batterAnimTime >= SWING_LOAD_SEC) {
          batterAnim = 'swing_early';
          batterAnimTime -= SWING_LOAD_SEC;
        }
        if (batterAnim === 'swing_early' && batterAnimTime >= SWING_EARLY_SEC) {
          batterAnim = 'swing_contact';
          batterAnimTime -= SWING_EARLY_SEC;
          dispatchPendingSwingCheck();
        } else if (batterAnim === 'swing_contact' && batterAnimTime >= 0.07) {
          batterAnim = 'follow_through';
          batterAnimTime = 0;
        }
      } else {
        batterAnimTime += dt;
      }

      // Consume queued online pitch_result at contact/plate arrival (after batter swing is visibly underway!)
      if (phase === 'pitch_flight' && (isOnline || spectating) && queuedOnlinePitchResult && pitchFlightTime >= queuedContactT) {
        const q = queuedOnlinePitchResult;
        if (
          (getCurrentRole() === 'pitcher' || spectating) &&
          q.swung &&
          batterAnim !== 'swing_contact' &&
          batterAnim !== 'follow_through'
        ) {
          if (!batterSwungThisPitch) {
            batterSwungThisPitch = true;
            batterAnim = 'load';
            batterAnimTime = 0;
          }
          phase = 'awaiting_result';
          updateHudAndDocks();
        } else {
          queuedOnlinePitchResult = null;
          applyOnlinePitchResult(q);
        }
      } else if (phase === 'pitch_flight' && pitchFlightTime >= activePitch.flightTimeSec) {
        // Never drop a swing pressed near pitch end (e.g. Changeup with short after-hit flight)!
        let handledBySwingFlush = false;
        if (batterSwungThisPitch && !swingChecked) {
          batterAnim = 'swing_contact';
          batterAnimTime = 0;
          const contacted = dispatchPendingSwingCheck();
          if (contacted || phase !== 'pitch_flight') {
            // Contact transitioned into batted_flight or online awaiting_result — do not force miss!
            handledBySwingFlush = true;
          }
        }
        if (!handledBySwingFlush) {
          if (isOnline || spectating) {
            if (isOnline && !spectating && getCurrentRole() === 'batter' && onlineNoSwingSentForSeq !== onlinePitchSeq) {
              onlineNoSwingSentForSeq = onlinePitchSeq;
              onlineClient.sendNoSwing(onlinePitchSeq);
            }
            phase = 'awaiting_result';
            updateHudAndDocks();
          } else {
            finishPitchWithoutContact();
          }
        }
      }
    } else if (phase === 'awaiting_result') {
      batterAnimTime += dt;
      if (batterSwungThisPitch) {
        if (batterAnim === 'load' && batterAnimTime >= SWING_LOAD_SEC) {
          batterAnim = 'swing_early';
          batterAnimTime -= SWING_LOAD_SEC;
        }
        if (batterAnim === 'swing_early' && batterAnimTime >= SWING_EARLY_SEC) {
          batterAnim = 'swing_contact';
          batterAnimTime -= SWING_EARLY_SEC;
          if (queuedOnlinePitchResult) {
            const q = queuedOnlinePitchResult;
            queuedOnlinePitchResult = null;
            applyOnlinePitchResult(q);
          }
        } else if (batterAnim === 'swing_contact' && batterAnimTime >= 0.07) {
          batterAnim = 'follow_through';
          batterAnimTime = 0;
        }
      }
      if (phase === 'awaiting_result' && queuedOnlinePitchResult && !queuedOnlinePitchResult.swung) {
        const q = queuedOnlinePitchResult;
        queuedOnlinePitchResult = null;
        applyOnlinePitchResult(q);
      }
    } else if (phase === 'batted_flight' && activeBatted) {
      battedFlightTime += dt;
      batterAnimTime += dt;
      if (batterAnim === 'swing_contact' && batterAnimTime >= 0.07) {
        batterAnim = 'follow_through';
        batterAnimTime = 0;
      }

      const frames = activeBatted.frames;
      const isPlannedFlyCatch = Boolean(activeCatchInfo?.caught && activeCatchInfo.catchTimeSec !== null);
      const sampleTime = isPlannedFlyCatch
        ? Math.min(battedFlightTime, activeCatchInfo!.catchTimeSec!)
        : battedFlightTime;
      let cur = frames[frames.length - 1];
      for (let i = 1; i < frames.length; i++) {
        if (frames[i].t >= sampleTime) {
          cur = frames[i];
          break;
        }
      }
      capPos = isPlannedFlyCatch
        ? [cur.pos[0], Math.max(0.55, cur.pos[1]), cur.pos[2]]
        : cur.pos;
      capTrail.push(capPos);
      if (capTrail.length > 10) capTrail.shift();

      const spinA = battedFlightTime * 24;
      capNormalField = [Math.sin(spinA) * 0.4, Math.cos(spinA * 0.7), 0.3];

      // Hold home-plate broadcast view for 180ms so pitcher/spectator clearly sees batter swing & contact before chase cam pans
      if (battedFlightTime >= 0.18) {
        cam.setFollowTarget(capPos);
      }

      const radialDist = Math.hypot(capPos[0], capPos[2]);

      // Floor bounce ripple ring (NEVER trigger on an airborne fly-out catch!)
      if (!isPlannedFlyCatch && capPos[1] <= 0.035 && battedBouncesPlayed < activeBatted.bounces) {
        battedBouncesPlayed += 1;
        totalBounceEvents += 1;
        sfx.playFloorBounce();
        bounceRings.push({
          pos: [capPos[0], 0.015, capPos[2]],
          ageSec: 0,
          maxAgeSec: 0.75,
          infield: isInfield(capPos[0], capPos[2]),
        });
      }

      // Fence impact shockwave + flash (keep batted flight 100% clean; verdict appears in side card after camera rest)
      if (!battedFencePlayed && activeBatted.hitFence && radialDist >= FENCE_DIST - 0.35) {
        battedFencePlayed = true;
        totalFenceHits += 1;
        sfx.playFenceHit();
        fenceFlashAngle = Math.atan2(capPos[0], -capPos[2]);
        fenceFlashAlpha = 1.0;
        fenceImpact = { pos: [...capPos], ageSec: 0, maxAgeSec: 0.5 };
      }

      // Over-fence HR clearance burst + HR pixel FX + screen shake
      if (!battedHrBurstPlayed && activeBatted.overFence && radialDist >= FENCE_DIST - 0.1 && capPos[1] > FENCE_HEIGHT) {
        battedHrBurstPlayed = true;
        totalHrBursts += 1;
        const burstPos: FieldV3 = [capPos[0], FENCE_HEIGHT + 0.15, capPos[2]];
        hrBurst = { pos: burstPos, ageSec: 0, maxAgeSec: 0.65 };
        hitFx = { active: true, pos: burstPos, kind: 'hr_burst', elapsedSec: 0 };
        cam.addShake(0.09, 0.35);
      }

      const landedBefore = activeBatted.firstLandingPos !== null && battedFlightTime > 0.25 && capPos[1] <= 0.04;
      const airborne = !landedBefore && battedBouncesPlayed === 0;
      const landingTarget = activeBatted.firstLandingPos ?? activeBatted.stoppedPos;

      // Authoritative interception target so the fielding defender physically arrives AT the ball (Zero 隔山打牛)
      let interception: FielderInterceptionTarget | null = null;
      if (activeCatchInfo && activeCatchInfo.fielderId) {
        if (activeCatchInfo.blocked && typeof activeCatchInfo.blockTimeSec === 'number') {
          const tPos = activeCatchInfo.blockPos ?? activeBatted.stoppedPos;
          interception = {
            fielderId: activeCatchInfo.fielderId,
            targetPos: tPos,
            targetTimeSec: activeCatchInfo.blockTimeSec,
            isBlock: true,
          };
        } else if (
          (activeCatchInfo.caught || activeCatchInfo.bobbled) &&
          typeof activeCatchInfo.catchTimeSec === 'number'
        ) {
          let tPos = activeCatchInfo.catchPos;
          if (!tPos) {
            const cFrame =
              activeBatted.frames.find((fr) => fr.t >= activeCatchInfo!.catchTimeSec!) ??
              activeBatted.frames[activeBatted.frames.length - 1];
            tPos = cFrame ? cFrame.pos : landingTarget;
          }
          interception = {
            fielderId: activeCatchInfo.fielderId,
            targetPos: tPos,
            targetTimeSec: activeCatchInfo.catchTimeSec,
            isBlock: false,
          };
        }
      }

      const finalTarget = activeBatted.overFence ? landingTarget : activeBatted.stoppedPos;

      const pickedUpInFlight = updateOutfielders(
        allFielders,
        dt,
        stoppedRetrieve.pickedUp ? null : capPos,
        landingTarget,
        airborne,
        battedCaughtInAir || stoppedRetrieve.pickedUp,
        battedFlightTime,
        interception,
        finalTarget,
      );
      if (pickedUpInFlight && !interception && !stoppedRetrieve.pickedUp) {
        stoppedRetrieve.pickedUp = true;
        capVisible = false;
        spawnFieldingFx([capPos[0], 0.02, capPos[2]], 'dive_dust');
      }

      // Pre-catch anticipation (0.26s early): start jump/crouch windup frames BEFORE contact so Frame 4 hits right at catch!
      if (
        interception &&
        !preCatchTriggered &&
        !battedCaughtInAir &&
        !bobbledTriggered &&
        interception.targetTimeSec - battedFlightTime <= 0.26 &&
        interception.targetTimeSec - battedFlightTime > 0
      ) {
        const f = activeCatchInfo ? findFielderActor(activeCatchInfo) : null;
        if (f) {
          preCatchTriggered = true;
          const hitP = interception.targetPos;
          const isFly = !interception.isBlock && (airborne || hitP[1] >= 0.45);
          f.anim = isFly ? 'catch_fly' : 'catch_ground';
          f.animTime = 0;
          f.diveTimer = 1.25;
          f.flipX = Math.abs(hitP[0] - f.homePos[0]) > 0.25 ? hitP[0] < f.homePos[0] : f.pos[0] > 0.15;
        }
      }
      // Smoothly finish the fielder's leap/lunge into interception.targetPos during pre-catch windup
      if (preCatchTriggered && interception && !battedCaughtInAir && !bobbledTriggered) {
        const f = activeCatchInfo ? findFielderActor(activeCatchInfo) : null;
        if (f) {
          const rem = Math.max(dt, interception.targetTimeSec - battedFlightTime);
          const blend = Math.min(1, dt / rem);
          f.pos[0] += (interception.targetPos[0] - f.pos[0]) * blend;
          f.pos[2] += (interception.targetPos[2] - f.pos[2]) * blend;
        }
      }

      if (
        activeCatchInfo?.caught &&
        !battedCaughtInAir &&
        activeCatchInfo.catchTimeSec !== null &&
        battedFlightTime >= activeCatchInfo.catchTimeSec
      ) {
        const f = findFielderActor(activeCatchInfo);
        const hitP = interception?.targetPos ?? capPos;
        const isFly = airborne || hitP[1] >= 0.45;
        startTouchRing(hitP);
        if (f) {
          f.pos[0] = hitP[0];
          f.pos[2] = hitP[2];
          if (!preCatchTriggered || (f.anim !== 'catch_fly' && f.anim !== 'catch_ground')) {
            f.anim = isFly ? 'catch_fly' : 'catch_ground';
            f.animTime = 0;
          }
          f.diveTimer = Math.max(f.diveTimer, 0.95);
          f.flipX = Math.abs(hitP[0] - f.homePos[0]) > 0.25 ? hitP[0] < f.homePos[0] : f.pos[0] > 0.15;
        }
        spawnFieldingFx(
          isFly && f
            ? getFlyCatchHandPos(f)
            : [hitP[0], Math.max(0.32, Math.min(0.75, hitP[1])), hitP[2] + 0.06],
          'catch_pop',
        );
        if (!isFly) {
          spawnFieldingFx([hitP[0], 0.02, hitP[2]], 'dive_dust');
        }
        catchCamHold.active = true;
        catchCamHold.pos = [hitP[0], Math.max(0.35, hitP[1] * 0.5), hitP[2]];
        catchCamHold.timer = 0.92;
        battedCaughtInAir = true;
        capVisible = false;
        capTrail = [];
        sfx.playCatchPop();
        finishBattedPlay();
      } else if (
        activeCatchInfo?.bobbled &&
        !bobbledTriggered &&
        activeCatchInfo.catchTimeSec !== null &&
        battedFlightTime >= activeCatchInfo.catchTimeSec
      ) {
        bobbledTriggered = true;
        const f = findFielderActor(activeCatchInfo);
        const hitP = interception?.targetPos ?? capPos;
        const isFly = airborne || hitP[1] >= 0.45;
        startTouchRing(hitP);
        if (f) {
          f.pos[0] = hitP[0];
          f.pos[2] = hitP[2];
          if (!preCatchTriggered || (f.anim !== 'catch_fly' && f.anim !== 'catch_ground')) {
            f.anim = isFly ? 'catch_fly' : 'catch_ground';
            f.animTime = 0;
          }
          f.diveTimer = Math.max(f.diveTimer, 0.85);
          f.flipX = Math.abs(hitP[0] - f.homePos[0]) > 0.25 ? hitP[0] < f.homePos[0] : f.pos[0] > 0.15;
        }
        spawnFieldingFx([hitP[0], 0.02, hitP[2]], 'dive_dust');
      } else if (
        activeCatchInfo?.blocked &&
        !bobbledTriggered &&
        typeof activeCatchInfo.blockTimeSec === 'number' &&
        battedFlightTime >= activeCatchInfo.blockTimeSec - 0.03
      ) {
        bobbledTriggered = true;
        const f = findFielderActor(activeCatchInfo);
        const hitP = interception?.targetPos ?? capPos;
        startTouchRing(hitP);
        if (f) {
          f.pos[0] = hitP[0];
          f.pos[2] = hitP[2];
          if (!preCatchTriggered || f.anim !== 'catch_ground') {
            f.anim = 'catch_ground';
            f.animTime = 0;
          }
          f.diveTimer = Math.max(f.diveTimer, 0.95);
          f.flipX = Math.abs(hitP[0] - f.homePos[0]) > 0.25 ? hitP[0] < f.homePos[0] : f.pos[0] > 0.15;
        }
        spawnFieldingFx([hitP[0], Math.max(0.32, Math.min(0.75, hitP[1])), hitP[2] + 0.06], 'catch_pop');
        spawnFieldingFx([hitP[0], 0.02, hitP[2]], 'dive_dust');
        catchCamHold.active = true;
        catchCamHold.pos = [hitP[0], 0.3, hitP[2]];
        catchCamHold.timer = 0.92;
        sfx.playCatchPop();
        finishBattedPlay();
      } else if (battedFlightTime >= activeBatted.flightTimeSec) {
        finishBattedPlay();
      }
      } else if (phase === 'result') {
        if (stoppedRetrieve.active) {
          stoppedRetrieve.elapsedSec += dt;
          const pickedUpStopped = updateOutfielders(
            allFielders,
            dt,
            stoppedRetrieve.pickedUp ? null : stoppedRetrieve.target,
            stoppedRetrieve.target,
            false,
            stoppedRetrieve.pickedUp,
            stoppedRetrieve.elapsedSec,
            null,
            stoppedRetrieve.target,
            true,
          );
          if (pickedUpStopped && !stoppedRetrieve.pickedUp) {
            stoppedRetrieve.pickedUp = true;
            capVisible = false;
            spawnFieldingFx([stoppedRetrieve.target[0], 0.02, stoppedRetrieve.target[2]], 'dive_dust');
            resultDelayTimer = Math.max(resultDelayTimer, 0.72);
          }
        } else {
          // Keep all fielders' catch/block/idle animations advancing smoothly during result hold!
          for (const f of allFielders) {
            if (f.id === 'C' && f.anim === 'catch_wp') continue;
            f.animTime += dt;
            if (f.diveTimer > 0) {
              f.diveTimer = Math.max(0, f.diveTimer - dt);
            } else if (f.anim.startsWith('run')) {
              f.anim = 'idle'; // play is dead after a catch/block: stop running on the spot
            }
          }
        }
        if (catchCamHold.active) {
          catchCamHold.timer -= dt;
          cam.setFollowTarget(catchCamHold.pos);
          if (catchCamHold.timer <= 0) {
            catchCamHold.active = false;
            cam.setFollowTarget(null);
          }
        }
        if (wildCamHoldTimer > 0) {
          wildCamHoldTimer = Math.max(0, wildCamHoldTimer - dt);
          const wx = wildCapRoll.active
            ? catcherFielder.pos[0] * 0.65 + wildCapRoll.pos[0] * 0.35
            : catcherFielder.pos[0];
          const wy = wildCapRoll.active ? Math.max(0.2, wildCapRoll.pos[1]) : 0.35;
          const wz = Math.max(0.65, catcherFielder.pos[2]);
          cam.setWildPitchTarget([wx, wy, wz]);
          if (wildCamHoldTimer <= 0) {
            cam.setWildPitchTarget(null);
          }
        }
        if (wildCapRoll.active) {
          wildCapRoll.elapsedSec += dt;
          wildCapRoll.vel[1] -= 9.81 * dt;
          wildCapRoll.pos[0] += wildCapRoll.vel[0] * dt;
          wildCapRoll.pos[1] += wildCapRoll.vel[1] * dt;
          wildCapRoll.pos[2] = Math.min(3.75, wildCapRoll.pos[2] + wildCapRoll.vel[2] * dt);
          if (!wildCapRoll.crossedPassLine && wildCapRoll.pos[2] >= PASS_LINE_Z) {
            wildCapRoll.crossedPassLine = true;
            wildCapRoll.crossX = wildCapRoll.pos[0];
            spawnFieldingFx([wildCapRoll.crossX, 0.04, PASS_LINE_Z], 'catch_pop');
            spawnFieldingFx([wildCapRoll.crossX, 0.02, PASS_LINE_Z], 'dive_dust');
          }
          // Smoothly slide Catcher (#99) laterally toward the rolling wild pitch / passed ball
          if (catcherFielder.anim === 'catch_wp') {
            catcherFielder.animTime += dt;
            const targetX = Math.max(-2.2, Math.min(2.2, wildCapRoll.pos[0] * 0.78));
            const targetZ = Math.max(0.75, Math.min(1.55, wildCapRoll.pos[2] + 0.25));
            const alpha = Math.min(1, dt * 6.5);
            catcherFielder.pos[0] += (targetX - catcherFielder.pos[0]) * alpha;
            catcherFielder.pos[2] += (targetZ - catcherFielder.pos[2]) * alpha;
          }
          if (wildCapRoll.pos[1] <= 0.03) {
            wildCapRoll.pos[1] = 0.03;
            if (wildCapRoll.vel[1] < -0.35) {
              wildCapRoll.vel[1] = Math.abs(wildCapRoll.vel[1]) * 0.44;
              wildCapRoll.vel[0] *= 0.88;
              wildCapRoll.vel[2] *= 0.92;
              if (wildCapRoll.bounces < 3) {
                wildCapRoll.bounces += 1;
                sfx.playFloorBounce();
                bounceRings.push({
                  pos: [wildCapRoll.pos[0], 0.015, wildCapRoll.pos[2]],
                  ageSec: 0,
                  maxAgeSec: 0.45,
                  infield: true,
                });
              }
            } else {
              wildCapRoll.vel[1] = 0;
              const rollDrag = Math.exp(-dt * 1.15);
              wildCapRoll.vel[0] *= rollDrag;
              wildCapRoll.vel[2] *= rollDrag;
              if (wildCapRoll.pos[2] < PASS_LINE_Z + 0.65 && wildCapRoll.vel[2] < 1.55) {
                wildCapRoll.vel[2] = 1.55;
              }
            }
          }
          const spinAng = wildCapRoll.elapsedSec * 14;
          capNormalField = [Math.cos(spinAng) * 0.7, 0.7, Math.sin(spinAng) * 0.7];
          capPos = [wildCapRoll.pos[0], wildCapRoll.pos[1], wildCapRoll.pos[2]];
          capTrail.push(capPos);
          if (capTrail.length > 8) capTrail.shift();
          capVisible = wildCapRoll.elapsedSec < wildCapRoll.durationSec;
          if (!capVisible) wildCapRoll.active = false;
        } else if (catcherFielder.anim === 'catch_wp') {
          catcherFielder.animTime += dt;
          const targetX = Math.max(-2.2, Math.min(2.2, wildCapRoll.pos[0] * 0.82));
          const targetZ = Math.max(0.85, Math.min(1.55, wildCapRoll.pos[2]));
          const alpha = Math.min(1, dt * 5.2);
          catcherFielder.pos[0] += (targetX - catcherFielder.pos[0]) * alpha;
          catcherFielder.pos[2] += (targetZ - catcherFielder.pos[2]) * alpha;
        }
        batterAnimTime += dt;
        if (batterSwungThisPitch) {
          if (batterAnim === 'load' && batterAnimTime >= 0.06) {
            batterAnim = 'swing_early';
            batterAnimTime = 0;
          } else if (batterAnim === 'swing_early' && batterAnimTime >= 0.05) {
            batterAnim = 'swing_contact';
            batterAnimTime = 0;
          } else if (batterAnim === 'swing_contact' && batterAnimTime >= 0.07) {
            batterAnim = 'follow_through';
            batterAnimTime = 0;
          }
        }
        resultDelayTimer -= dt;
        if (resultDelayTimer <= 0) {
          phase = 'idle';
          pitcherFrame = 0;
          batterAnim = 'ready';
          batterAnimTime = 0;
          batterSwungThisPitch = false;
          batCursor = { x: 0, y: 0.72 };
          capVisible = false;
          capTrail = [];
          wildCapRoll.active = false;
          wildCapRoll.crossedPassLine = false;
          wildCapRoll.crossX = 0;
          wildCamHoldTimer = 0;
          stoppedRetrieve.active = false;
          stoppedRetrieve.pickedUp = false;
          stoppedRetrieve.elapsedSec = 0;
          catchCamHold.active = false;
          catchCamHold.timer = 0;
          cam.setFollowTarget(null);
          cam.setWildPitchTarget(null);
          resetOutfielders(allFielders);
          syncVisualBatterHandedness();
          if (isOnline && !spectating) {
            lastPitchTelemetry =
              getCurrentRole() === 'pitcher' ? t('telYourPitch') : t('telWaitingPitch');
          }
          resetPitchClock();
          updateHudAndDocks();
          if (!isOnline && !spectating && getCurrentRole() === 'batter' && match.mode !== 'hotseat2p') {
            cpuAutoPitchTimer = 0.75;
          }
        }
      }
    } else {
      batterAnimTime += dt;
      updateOutfielders(allFielders, dt, null, null, false, false);
    }

    // Advance procedural PixelFX fielding animations (catch_pop + dive_dust)
    if (fieldingFxList.length > 0) {
      for (const fx of fieldingFxList) {
        fx.elapsedSec += dt;
      }
      fieldingFxList = fieldingFxList.filter((fx) => fx.elapsedSec < fx.durationSec);
    }

    batterVisualAlpha = 1.0; // batter stays visible during wild-pitch camera pull-back

    cam.update(dt);
  }

  // --- Render Pixel Buffer (True 3D Depth-Sorted Fence, Fielders & Batted Cap) ---
  const pw = pixelCanvas.width;
  const ph = pixelCanvas.height;
  cam.setViewport(pw, ph);
  const passLineState: PassLineState | undefined =
    wildCamHoldTimer > 0 || wildCapRoll.active
      ? {
          highlight: wildCapRoll.active ? 1.0 : Math.min(1, wildCamHoldTimer / 0.35),
          crossed: wildCapRoll.crossedPassLine,
          crossX: wildCapRoll.crossX,
        }
      : undefined;
  drawGymBackground(pixelCtx, cam, pw, ph, timeSec, passLineState);
  const fenceItems = buildFenceDepthItems(pixelCtx, cam, fenceFlashAngle, fenceFlashAlpha);
  const isCatchAnim = (a: string): boolean =>
    a === 'dive' || a === 'catch_fly' || a === 'catch_ground' || a === 'catch_wp';
  const pitcherOffMound =
    (phase === 'batted_flight' && battedFlightTime >= 0.25) ||
    catchCamHold.active ||
    Math.hypot(
      pitcherFielder.pos[0] - pitcherFielder.homePos[0],
      pitcherFielder.pos[2] - pitcherFielder.homePos[2],
    ) > 0.12 ||
    isCatchAnim(pitcherFielder.anim);
  const catcherOffPlate =
    wildCamHoldTimer > 0 ||
    Math.hypot(
      catcherFielder.pos[0] - catcherFielder.homePos[0],
      catcherFielder.pos[2] - catcherFielder.homePos[2],
    ) > 0.18 ||
    isCatchAnim(catcherFielder.anim);
  const visibleFielders: OutfielderActor[] = [
    ...outfielders,
    ...(catcherOffPlate ? [catcherFielder] : []),
  ];
  drawWorldEntities(pixelCtx, {
    bank: sprites,
    cam,
    timeSec,
    pitchingTeam: getPitchingTeamColor(),
    battingTeam: getBattingTeamColor(),
    pitcherFrame,
    pitcherFielder: {
      active: pitcherOffMound,
      pos: pitcherFielder.pos,
      anim: pitcherFielder.anim,
      animTime: pitcherFielder.animTime,
      flipX: pitcherFielder.flipX,
    },
    fielders: visibleFielders.map((f) => ({
      pos: f.pos,
      anim: f.anim,
      animTime: f.animTime,
      flipX: f.flipX,
    })),
    batter: {
      handedness: batterHandedness,
      anim: batterAnim,
      animTime: batterAnimTime,
      alpha: batterVisualAlpha,
    },
    cap: {
      pos: capPos,
      normalField: capNormalField,
      teamColor: getPitchingTeamColor(),
      trail: capTrail,
      // Pitched cap renders razor-sharp on overlayCanvas; batted / wild-roll / stopped cap depth-sorts in world entities!
      visible:
        capVisible &&
        (phase === 'batted_flight' ||
          wildCapRoll.active ||
          (stoppedRetrieve.active && !stoppedRetrieve.pickedUp)),
      isFlyBall: phase === 'batted_flight' && !stoppedRetrieve.pickedUp,
    },
    hitFx,
    fieldingFx: fieldingFxList,
    fenceItems,
    battedEffects: {
      fieldingRing: getFieldingRing(),
      touchRing,
      bounceRings,
      fenceImpact,
      hrBurst,
    },
  });

  // --- Render Crisp High-DPI Overlay ---
  const ow = overlayCanvas.width;
  const oh = overlayCanvas.height;
  overlayCtx.clearRect(0, 0, ow, oh);
  cam.setViewport(ow, oh);

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  // Converge shrinking timing guide ring at exact optimal press moment (hitPlaneTimeSec - SWING_LEAD_SEC)
  const idealPressTimeSec = activePitch
    ? Math.max(0.08, activePitch.hitPlaneTimeSec - SWING_LEAD_SEC)
    : 0.1;
  const guideProgress =
    phase === 'pitch_flight' && activePitch
      ? pitchFlightTime / idealPressTimeSec
      : null;

  // Play Call + ABS Stack is pinned in screen-space HUD (decoupled from 3D camera motion); update ABS timer bar
  if (!btnAbsChallenge.hidden && absPromptTimer > 0) {
    const pct = Math.max(0, Math.min(100, (absPromptTimer / Math.max(0.1, absPromptMaxTimer)) * 100));
    absTimerFillEl.style.width = `${pct.toFixed(1)}%`;
  }

  if (previewDirty && !onTitleScreen && getCurrentRole() === 'pitcher') {
    const moved =
      selectedPitch !== lastPreviewPitchId ||
      Math.hypot(pitchTarget.x - lastPreviewTargetX, pitchTarget.y - lastPreviewTargetY) >= 0.008;
    if (moved && (!pointerDownOnCanvas || performance.now() - lastPreviewAtMs >= 32)) {
      updateBreakPreview();
    } else if (!moved) {
      previewDirty = false;
    }
  }

  let activeSpringU: number | null = null;
  let releaseCollapse = 0;
  if (springMeter.stage === 'rebounding') {
    activeSpringU = springMeter.pos;
    releaseCollapse = Math.min(1, springMeter.reboundTime / 0.18);
  } else if (springMeter.stage === 'locked') {
    activeSpringU = springMeter.pos;
    releaseCollapse = 1;
  }
  const baseScatterM = PITCH_SPECS[selectedPitch].wakeScatterRadiusM ?? 0;
  const activeScatterM =
    activeSpringU !== null
      ? Math.hypot(evaluateSpring(activeSpringU, selectedPitch).maxScatterM, baseScatterM)
      : null;
  const bestIndicateProgress =
    springMeter.bestIndicateTime >= 0 && springMeter.bestIndicateTime < 0.28
      ? springMeter.bestIndicateTime / 0.28
      : null;

  overlayCtx.save();
  if (fx.shakeX !== 0 || fx.shakeY !== 0) {
    overlayCtx.translate(fx.shakeX * dpr, fx.shakeY * dpr);
  }
  drawStrikeZoneAndOverlay(overlayCtx, cam, ow, oh, {
    showStrikeZone: !onTitleScreen && strikeZoneAlpha > 0.01,
    strikeZoneAlpha: onTitleScreen ? 0 : strikeZoneAlpha,
    role: getCurrentRole(),
    phase: phase === 'awaiting_result' ? 'pitch_flight' : phase,
    dpr,
    pitchTarget,
    breakDeltaField,
    previewRibbon,
    activeSpringU,
    activeScatterM,
    baseScatterM,
    releaseCollapse,
    bestIndicateProgress,
    timeSec,
    showBreakPreview,
    batCursor,
    showBatCursor: !batterSwungThisPitch && phase !== 'awaiting_result',
    powerSwing,
    showGuideRing,
    guideProgress,
    cap: {
      visible: capVisible && phase === 'pitch_flight',
      worldPos: capPos,
      normalWorld: capNormalField,
      trail: capTrail,
      pitchId: activePitch?.pitchId ?? selectedPitch,
      teamColor: getPitchingTeamColor(),
      isFlyBall: false,
      timeSec,
    },
    absReplay,
    absLabels: {
      strike: t('callStrike'),
      ball: t('callBall'),
      overturned: t('absOverturned'),
      upheld: t('absUpheld'),
      hawkEye: t('absHawkEye'),
    },
    pitchFeedback: onZoneFeedback,
    hudBottomPx: hudTopRegion.getBoundingClientRect().bottom * dpr,
  });
  drawCatcherReturnThrow(overlayCtx, cam, catcherReturn, dpr);
  overlayCtx.restore();

  requestAnimationFrame(step);
}

// --- Debug Handle for Automated Verification ---
(window as unknown as Record<string, unknown>).__CAP_GAME__ = {
  getState: () => ({
    onTitleScreen,
    paused: isGamePaused(),
    playCallActive: isPlayCallActive(),
    mode: match.mode,
    phase,
    role: getCurrentRole(),
    spectating,
    inning: match.inning,
    half: match.half,
    score: { away: match.away.totalRuns, home: match.home.totalRuns },
    bso: { balls: match.balls, strikes: match.strikes, outs: match.outs },
    outs: match.outs,
    bases: [...match.bases],
    selectedPitch,
    speedKmh,
    springStage: springMeter.stage,
    springCharge: springMeter.charge,
    springPos: springMeter.pos,
    springPeak: springMeter.peak,
    springZone: evaluateSpring(springMeter.stage === 'idle' ? 0 : springMeter.pos, selectedPitch).zone,
    targetAim: { ...pitchTarget },
    lastCall: lastCallLabel,
    lastPitchTelemetry,
    stats: { ...match.stats },
    isGameOver: match.isGameOver,
    onlineConnected: onlineClient.connected,
    isOnline,
    roomCode: onlineRoomCode,
    mySide: onlineSide,
    pitchSeq: onlinePitchSeq,
    turnState: onlineTurnState,
    rttMs: onlineClient.rttMs,
    netMetrics: onlineClient.getNetMetrics(),
    playCall: {
      visible: onZoneFeedback !== null,
      grade: onZoneFeedback?.callLabel ?? '',
      detail: onZoneFeedback?.resultDetail ?? '',
      absMasked: Boolean(onZoneFeedback?.absMasked),
    },
    absAvailable: isAbsChallengeAvailable(),
    absChallenges: { ...match.absChallenges },
    pitchClockSec: Number(pitchClockSec.toFixed(2)),
    pitchClockEnabled: isPitchClockEnabled(),
    buildVersion: CLIENT_BUILD_VERSION,
    detectedServerVersion,
    updateBannerVisible: !updateBanner.hidden,
    derby: { ...match.derby },
    strikeZoneAlpha,
    battedEvents: {
      bounceCount: totalBounceEvents,
      fenceHitTriggered: totalFenceHits > 0,
      hrBurstTriggered: totalHrBursts > 0,
    },
  }),
  startMode,
  startSpringCharge,
  releaseSpringThrow,
  throwPitch: (springVal = SPRING_BEST_CENTER) => releaseSpringThrow(springVal),
  swing: () => triggerSwing(),
  challengeAbs: () => triggerAbsChallenge(),
  setAim: (x: number, y: number) => {
    pitchTarget = { x, y };
    batCursor = { x, y };
    updateBreakPreview();
  },
  selectPitch,
  setSpeed: (kmh: number) => {
    speedKmh = kmh;
    updateBreakPreview();
  },
  openRules: () => rulesDialog.showModal(),
  openSettings: () => settingsDialog.showModal(),
  navigateBack,
  returnToTitle,
  _judgeBattedCap: judgeBattedCap,
};

// --- Boot ---
selectPitch('straight');
renderSpringMeterUi();
updateHudAndDocks();
void loadSprites().then((loaded) => {
  sprites = loaded;
});

// --- Auto-resume / Reconnect Confirmation Modal on socket drop / app switch / boot ---
let resumeTimer: number | null = null;
let resumeAttempt = 0;
let resumeInFlight = false;
let reconnectPromptState: {
  code: string;
  token: string;
  roomKind: 'live' | 'friend';
  opponentName: string;
  expiresAtMs: number;
} | null = null;
let reconnectTicker: number | null = null;

function closeReconnectPrompt(): void {
  if (reconnectTicker !== null) {
    window.clearInterval(reconnectTicker);
    reconnectTicker = null;
  }
  reconnectPromptState = null;
  if (reconnectDialog.open) {
    reconnectDialog.returnValue = 'programmatic';
    reconnectDialog.close('programmatic');
  }
}

function updateReconnectPromptUi(): void {
  if (!reconnectPromptState) return;
  const remSec = Math.max(0, Math.ceil((reconnectPromptState.expiresAtMs - Date.now()) / 1000));
  reconnectCountdownEl.textContent = `${remSec}s`;
  const baseDesc =
    reconnectPromptState.roomKind === 'friend' ? t('reconnectFriendDesc') : t('reconnectLiveDesc');
  const details: string[] = [];
  if (reconnectPromptState.roomKind === 'friend') {
    details.push(`${t('reconnectRoomPrefix')} ${reconnectPromptState.code}`);
  }
  if (reconnectPromptState.opponentName) {
    details.push(`${t('reconnectOpponentPrefix')} ${reconnectPromptState.opponentName}`);
  }
  reconnectDescEl.textContent = details.length > 0 ? `${baseDesc} (${details.join(' · ')})` : baseDesc;
  if (remSec <= 0) {
    closeReconnectPrompt();
    saveSession(null);
    if (isOnline && !onTitleScreen) {
      returnToTitle();
    }
  }
}

function openReconnectPrompt(info: {
  code: string;
  token: string;
  roomKind: 'live' | 'friend';
  opponentName: string;
  remainingSec: number;
}): void {
  reconnectPromptState = {
    code: info.code,
    token: info.token,
    roomKind: info.roomKind,
    opponentName: info.opponentName,
    expiresAtMs: Date.now() + Math.max(1, info.remainingSec) * 1000,
  };
  updateReconnectPromptUi();
  if (reconnectTicker !== null) {
    window.clearInterval(reconnectTicker);
  }
  reconnectTicker = window.setInterval(updateReconnectPromptUi, 250);
  if (!reconnectDialog.open) {
    reconnectDialog.showModal();
  }
}

reconnectDialog.addEventListener('close', () => {
  const val = reconnectDialog.returnValue;
  reconnectDialog.returnValue = '';
  if (val === 'programmatic') return;
  const snap = reconnectPromptState;
  if (reconnectTicker !== null) {
    window.clearInterval(reconnectTicker);
    reconnectTicker = null;
  }
  reconnectPromptState = null;
  if (!snap) return;
  if (val === 'rejoin') {
    onlineClient.reconnect(snap.code, snap.token);
  } else {
    // Declining or dismissing the prompt forfeits the disconnected match immediately
    saveSession(null);
    if (onlineClient.connected) {
      onlineClient.forfeitSession(snap.code, snap.token);
    }
    if (isOnline && !onTitleScreen) {
      returnToTitle();
    }
  }
});

function clearResumeTimer(): void {
  if (resumeTimer !== null) {
    window.clearTimeout(resumeTimer);
    resumeTimer = null;
  }
}

function resumeSession(): void {
  if (document.visibilityState !== 'visible') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const session = loadSession();
  const isActiveSpectate = spectating && Boolean(onlineRoomCode) && !onTitleScreen;
  if (resumeInFlight) return;

  if (onlineClient.connected) {
    // If already on the active match screen with a live socket, probeAlive() handles zombie detection;
    // only run checkSession() when on the title screen (or returning from an offline state).
    if (session && onTitleScreen && !reconnectDialog.open) {
      onlineClient.checkSession(session.code, session.token);
    }
    return;
  }

  // Stop background idle retries after 4 failed attempts if neither in a match nor spectating
  if (!session && !isActiveSpectate && resumeAttempt >= 4) {
    return;
  }

  clearResumeTimer();
  resumeInFlight = true;
  void onlineClient
    .connect(getOnlinePlayerName())
    .then(() => {
      const latest = loadSession();
      if (latest) {
        onlineClient.checkSession(latest.code, latest.token);
      } else if (spectating && onlineRoomCode && !onTitleScreen) {
        onlineClient.watchRoom(onlineRoomCode);
      }
      resumeAttempt = 0;
    })
    .catch(() => {
      if (!loadSession() && !(spectating && onlineRoomCode) && resumeAttempt >= 3) {
        return;
      }
      const delayMs = Math.min(5000, 1000 * 2 ** resumeAttempt);
      resumeAttempt += 1;
      clearResumeTimer();
      resumeTimer = window.setTimeout(() => {
        resumeTimer = null;
        resumeSession();
      }, delayMs);
    })
    .finally(() => {
      resumeInFlight = false;
    });
}

onlineClient.onStatus((connected) => {
  if (!connected) {
    topOnlinePill.dataset.quality = 'offline';
    topOnlinePill.title = t('netLocal');
    topOnlineText.textContent = t('netOfflineMode');
    resumeSession();
  } else {
    topOnlineText.textContent = `${t('livePrefix')} ${lastOnlineCount}`;
    clearResumeTimer();
    resumeAttempt = 0;
  }
});

document.addEventListener('visibilitychange', () => {
  syncClientActivity();
  if (document.visibilityState === 'visible') {
    resumeAttempt = 0;
    if (onlineClient.connected) {
      onlineClient.probeAlive(2500);
    }
    resumeSession();
    void pollHealthVersion();
  }
});

window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    resumeAttempt = 0;
    if (onlineClient.connected) {
      onlineClient.probeAlive(2500);
    }
    resumeSession();
  }
  void pollHealthVersion();
});

window.addEventListener('focus', () => {
  void pollHealthVersion();
});

window.addEventListener('online', () => {
  clearResumeTimer();
  resumeAttempt = 0;
  if (onlineClient.connected) {
    onlineClient.probeAlive(2500);
  }
  resumeSession();
  void pollHealthVersion();
});

// Connect silently on boot for live online counter + handle ?room=XXXX or reconnect
const urlParams = new URLSearchParams(window.location.search);
const urlRoomRaw = urlParams.get('room');
const urlCode =
  urlRoomRaw && /^[A-Za-z0-9]{4}$/.test(urlRoomRaw.trim()) ? urlRoomRaw.trim().toUpperCase() : null;
if (urlParams.has('room')) {
  urlParams.delete('room');
  const nextSearch = urlParams.toString();
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`,
  );
}
const prevSession = loadSession();
if (urlCode && (!prevSession || prevSession.code !== urlCode)) {
  roomCodeInput.value = urlCode;
  friendStatusMsg.textContent = `${t('friendJoining')} ${urlCode}...`;
  if (!friendDialog.open) friendDialog.showModal();
  void onlineClient
    .connect(getOnlinePlayerName())
    .then(() => {
      onlineClient.joinRoom(urlCode, getOnlinePlayerName());
    })
    .catch(() => {
      friendStatusMsg.textContent = t('friendUnreachable');
    });
} else {
  void onlineClient
    .connect(getOnlinePlayerName())
    .then(() => {
      if (prevSession) {
        onlineClient.checkSession(prevSession.code, prevSession.token);
      }
    })
    .catch(() => {
      if (prevSession) {
        resumeSession();
      }
    });
}

void pollHealthVersion();
window.setInterval(() => {
  void pollHealthVersion();
}, 30_000);

applyLocaleToDom();
if ('serviceWorker' in navigator && !IS_DEV_MODE) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
requestAnimationFrame(step);
