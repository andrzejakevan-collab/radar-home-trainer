import './style.css'
import { startCamera, requestWakeLock } from './camera.ts'
import { MarkerDetector } from './detector.ts'
import { RpmEngine, smoothingToWindowMs } from './rpm.ts'
import {
  SessionRecorder,
  sessionToFitBinary,
  sessionToCsv,
  sessionToTcx,
  type Session,
} from './session.ts'
import {
  deleteSession,
  downloadBinary,
  downloadText,
  initStorage,
  loadSessions,
  loadSettings,
  saveSession,
  saveSettings,
  type Settings,
} from './storage.ts'
import {
  CASSETTE_PRESETS,
  CHAINRING_PRESETS,
  gearRatio,
  toWheelRevolutions,
  toWheelRpm,
  type MeasureMode,
} from './drivetrain.ts'
import { WHEEL_PRESETS, speedKmh } from './wheel.ts'

const app = document.querySelector<HTMLDivElement>('#app')!

app.innerHTML = `
  <header class="app-header">
    <h1 class="brand">Radar<span>trainer</span></h1>
  </header>

  <nav class="tabs" role="tablist">
    <button type="button" data-tab="live" class="active">Live</button>
    <button type="button" data-tab="setup">Réglages</button>
    <button type="button" data-tab="history">Data</button>
  </nav>

  <section class="panel active" data-panel="live">
    <p class="hint">
      Colle une <strong>bande claire</strong> sur un pignon de la <strong>cassette</strong>
      (ou un rayon proche). Place le cadre vert sur le passage du marqueur.
      La vitesse est calculée à partir des <strong>tours de cassette</strong>
      (+ braquet si tu comptes le pédalier).
    </p>
    <div class="camera-shell rear" id="camera-shell">
      <video id="video" playsinline muted></video>
      <div class="roi-overlay">
        <div class="roi-box" id="roi-box">
          <div class="roi-handle" id="roi-handle" title="Glisser pour déplacer"></div>
        </div>
      </div>
      <div class="signal-meter">
        <div class="signal-fill" id="signal-fill"></div>
        <div class="signal-threshold" id="signal-threshold"></div>
      </div>
    </div>
    <p class="status" id="status">Chargement...</p>
    <div class="quality-bar"><div id="quality-fill"></div></div>
    <div class="metrics">
      <div class="metric primary">
        <div class="label">Vitesse</div>
        <div class="value" id="speed">0<span class="unit">km/h</span></div>
      </div>
      <div class="metric">
        <div class="label" id="rpm-label">RPM cassette</div>
        <div class="value" id="rpm" style="font-size:2.6rem">0</div>
      </div>
      <div class="metric">
        <div class="label">Signal</div>
        <div class="value" id="signal" style="font-size:2.2rem;color:var(--warn)">0</div>
      </div>
    </div>
    <div class="row-stats">
      <div class="stat"><span class="k">Temps</span><span class="v" id="time">0:00</span></div>
      <div class="stat"><span class="k">Distance</span><span class="v" id="dist">0.00</span></div>
      <div class="stat"><span class="k" id="revs-label">Tours cassette</span><span class="v" id="revs">0</span></div>
    </div>
    <div class="goal-note" id="gear-note">Braquet —</div>
    <div class="goal-note" id="goal-note">Objectif non défini</div>
    <div class="controls">
      <button class="btn" type="button" id="btn-camera">Ouvrir caméra</button>
      <button class="btn" type="button" id="btn-tap">+1 tour (manuel)</button>
      <button class="btn primary" type="button" id="btn-start">Démarrer</button>
      <button class="btn" type="button" id="btn-calibrate">Auto-calibrer 8s</button>
      <button class="btn danger" type="button" id="btn-stop" disabled>Stop & sauver</button>
    </div>
  </section>

  <section class="panel" data-panel="setup">
    <div class="field">
      <label for="measure-mode">Ce que la caméra compte</label>
      <select id="measure-mode">
        <option value="cassette">Tours de cassette (recommandé)</option>
        <option value="crank">Tours de pédalier (cadence)</option>
      </select>
    </div>
    <div class="field">
      <label for="chainring">Plateau (dents)</label>
      <select id="chainring"></select>
    </div>
    <div class="field">
      <label for="cassette">Pignon cassette engagé (dents)</label>
      <select id="cassette"></select>
    </div>
    <p class="hint" id="gear-hint">Braquet —</p>
    <div class="field">
      <label for="preset">Taille de roue (pour convertir tours → km/h)</label>
      <select id="preset"></select>
    </div>
    <div class="field">
      <label for="circ">Circonférence (mm)</label>
      <input id="circ" type="number" min="1000" max="3000" step="1" />
    </div>
    <div class="field">
      <label for="threshold">Seuil détection (<span id="threshold-val">140</span>)</label>
      <input id="threshold" type="range" min="20" max="240" step="1" />
    </div>
    <div class="field">
      <label for="mode">Canal du marqueur</label>
      <select id="mode">
        <option value="luma">Luminosité</option>
        <option value="max">Canal max (fluo)</option>
        <option value="red">Rouge</option>
        <option value="green">Vert</option>
        <option value="blue">Bleu</option>
      </select>
    </div>
    <div class="field">
      <label for="smoothing">Lissage RPM</label>
      <select id="smoothing">
        <option value="instant">Instantané</option>
        <option value="3s">3 secondes</option>
        <option value="5s">5 secondes</option>
        <option value="10s">10 secondes</option>
      </select>
    </div>
    <div class="field">
      <label for="zones">Zones RPM (z1/z2/z3/z4)</label>
      <input id="zones" type="text" placeholder="60,80,95,110" />
    </div>
    <div class="field">
      <label for="goal-type">Objectif</label>
      <select id="goal-type">
        <option value="none">Aucun</option>
        <option value="duration">Durée (min)</option>
        <option value="distance">Distance (km)</option>
      </select>
    </div>
    <div class="field">
      <label for="goal-value">Valeur objectif</label>
      <input id="goal-value" type="number" min="1" max="500" step="1" />
    </div>
    <label class="check"><input id="beep-alerts" type="checkbox" /> Alertes sonores zones</label>
    <label class="check"><input id="haptic-alerts" type="checkbox" /> Vibration alertes</label>
    <label class="check"><input id="auto-track-roi" type="checkbox" /> Auto-suivi ROI</label>
    <label class="check">
      <input id="invert" type="checkbox" />
      Marqueur sombre (inverser)
    </label>
    <p class="hint">
      Astuce : pédale lentement et règle le seuil pour que le signal dépasse
      clairement le trait blanc uniquement quand le marqueur passe.
    </p>
    <button class="btn primary" type="button" id="btn-save-settings">Enregistrer réglages</button>
  </section>

  <section class="panel" data-panel="history">
    <div class="history-summary" id="history-summary"></div>
    <div class="history-compare" id="history-compare"></div>
    <div class="history-tools">
      <label class="btn" for="import-json">Importer JSON(s)</label>
      <input id="import-json" type="file" accept=".json,application/json" multiple hidden />
    </div>
    <div class="session-list" id="session-list"></div>
  </section>
`

const detector = new MarkerDetector()
const rpmEngine = new RpmEngine()
const recorder = new SessionRecorder()
let sessionsCache: Session[] = []

let cameraStop: (() => void) | null = null
let wakeLock: WakeLockSentinel | null = null
let raf = 0
const facingRear = true
let lastUi = 0
let settingsReady = false
let calibrationEndAt = 0
let calibrationMin = Number.POSITIVE_INFINITY
let calibrationMax = Number.NEGATIVE_INFINITY
let qualityEma = 0
let lastZone = -1
let goalDone = false
let lastSignal = 0

const els = {
  status: must('#status'),
  speed: must('#speed'),
  rpm: must('#rpm'),
  signal: must('#signal'),
  time: must('#time'),
  dist: must('#dist'),
  revs: must('#revs'),
  video: must<HTMLVideoElement>('#video'),
  shell: must('#camera-shell'),
  roiBox: must('#roi-box'),
  roiHandle: must('#roi-handle'),
  signalFill: must('#signal-fill'),
  signalThreshold: must('#signal-threshold'),
  qualityFill: must('#quality-fill'),
  goalNote: must('#goal-note'),
  gearNote: must('#gear-note'),
  rpmLabel: must('#rpm-label'),
  revsLabel: must('#revs-label'),
  measureMode: must<HTMLSelectElement>('#measure-mode'),
  chainring: must<HTMLSelectElement>('#chainring'),
  cassette: must<HTMLSelectElement>('#cassette'),
  gearHint: must('#gear-hint'),
  preset: must<HTMLSelectElement>('#preset'),
  circ: must<HTMLInputElement>('#circ'),
  threshold: must<HTMLInputElement>('#threshold'),
  thresholdVal: must('#threshold-val'),
  mode: must<HTMLSelectElement>('#mode'),
  invert: must<HTMLInputElement>('#invert'),
  smoothing: must<HTMLSelectElement>('#smoothing'),
  zones: must<HTMLInputElement>('#zones'),
  goalType: must<HTMLSelectElement>('#goal-type'),
  goalValue: must<HTMLInputElement>('#goal-value'),
  beepAlerts: must<HTMLInputElement>('#beep-alerts'),
  hapticAlerts: must<HTMLInputElement>('#haptic-alerts'),
  autoTrackRoi: must<HTMLInputElement>('#auto-track-roi'),
  historySummary: must('#history-summary'),
  historyCompare: must('#history-compare'),
  importJson: must<HTMLInputElement>('#import-json'),
  sessionList: must('#session-list'),
  btnCamera: must<HTMLButtonElement>('#btn-camera'),
  btnTap: must<HTMLButtonElement>('#btn-tap'),
  btnStart: must<HTMLButtonElement>('#btn-start'),
  btnCalibrate: must<HTMLButtonElement>('#btn-calibrate'),
  btnStop: must<HTMLButtonElement>('#btn-stop'),
}

function must<T extends HTMLElement = HTMLElement>(sel: string): T {
  const el = document.querySelector<T>(sel)
  if (!el) throw new Error(`Missing ${sel}`)
  return el
}

/* ——— Tabs ——— */
document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.remove('active'))
    document.querySelectorAll('.panel').forEach((p) => p.classList.remove('active'))
    btn.classList.add('active')
    document
      .querySelector(`[data-panel="${btn.dataset.tab}"]`)
      ?.classList.add('active')
    if (btn.dataset.tab === 'history') renderHistory()
  })
})

let settings: Settings

for (const p of WHEEL_PRESETS) {
  const opt = document.createElement('option')
  opt.value = p.id
  opt.textContent = `${p.label} (${p.circumferenceMm} mm)`
  els.preset.append(opt)
}
for (const n of CHAINRING_PRESETS) {
  const opt = document.createElement('option')
  opt.value = String(n)
  opt.textContent = `${n} dents`
  els.chainring.append(opt)
}
for (const n of CASSETTE_PRESETS) {
  const opt = document.createElement('option')
  opt.value = String(n)
  opt.textContent = `${n} dents`
  els.cassette.append(opt)
}

els.preset.addEventListener('change', () => {
  const preset = WHEEL_PRESETS.find((p) => p.id === els.preset.value)
  if (preset && preset.id !== 'custom') {
    els.circ.value = String(preset.circumferenceMm)
  }
})

els.measureMode.addEventListener('change', refreshGearUi)
els.chainring.addEventListener('change', refreshGearUi)
els.cassette.addEventListener('change', refreshGearUi)

els.threshold.addEventListener('input', () => {
  const v = Number(els.threshold.value)
  els.thresholdVal.textContent = String(v)
  els.signalThreshold.style.left = `${(v / 255) * 100}%`
  detector.config.threshold = v
})

els.mode.addEventListener('change', () => {
  detector.config.mode = els.mode.value as Settings['detector']['mode']
})

els.invert.addEventListener('change', () => {
  detector.config.invert = els.invert.checked
})

document.querySelector('#btn-save-settings')!.addEventListener('click', () => {
  if (!settingsReady) return
  settings.wheel = {
    presetId: els.preset.value,
    circumferenceMm: Number(els.circ.value) || 2105,
  }
  settings.drivetrain = readDrivetrainFromUi()
  settings.detector = { ...detector.config }
  settings.roi = { ...detector.roi }
  settings.smoothing = els.smoothing.value as Settings['smoothing']
  settings.goalType = els.goalType.value as Settings['goalType']
  settings.goalValue = Number(els.goalValue.value) || 30
  settings.zonesRpm = parseZones(els.zones.value)
  settings.beepAlerts = els.beepAlerts.checked
  settings.hapticAlerts = els.hapticAlerts.checked
  settings.autoTrackRoi = els.autoTrackRoi.checked
  void saveSettings(settings)
  setStatus('Réglages enregistrés', 'ok')
  refreshGoalNote()
  refreshGearUi()
})

els.importJson.addEventListener('change', async () => {
  const files = els.importJson.files
  if (!files || files.length === 0) return
  let imported = 0
  for (const file of Array.from(files)) {
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      if (Array.isArray(parsed)) {
        for (const maybeSession of parsed) {
          if (looksLikeSession(maybeSession)) {
            await saveSession(maybeSession)
            imported += 1
          }
        }
      } else if (looksLikeSession(parsed)) {
        await saveSession(parsed)
        imported += 1
      }
    } catch {
      // ignore malformed files
    }
  }
  sessionsCache = await loadSessions()
  await renderHistory()
  setStatus(`${imported} séance(s) importée(s)`, imported > 0 ? 'ok' : 'err')
  els.importJson.value = ''
})

/* ——— ROI drag ——— */
function layoutRoi(): void {
  const { x, y, w, h } = detector.roi
  // video is object-fit:cover — approximate with element box (good enough for phone)
  els.roiBox.style.left = `${(x - w / 2) * 100}%`
  els.roiBox.style.top = `${(y - h / 2) * 100}%`
  els.roiBox.style.width = `${w * 100}%`
  els.roiBox.style.height = `${h * 100}%`
}
layoutRoi()

let dragging = false
els.roiHandle.addEventListener('pointerdown', (e) => {
  dragging = true
  els.roiHandle.setPointerCapture(e.pointerId)
})
els.roiHandle.addEventListener('pointerup', () => {
  dragging = false
})
els.roiHandle.addEventListener('pointermove', (e) => {
  if (!dragging) return
  const rect = els.shell.getBoundingClientRect()
  detector.roi.x = clamp((e.clientX - rect.left) / rect.width, 0.05, 0.95)
  detector.roi.y = clamp((e.clientY - rect.top) / rect.height, 0.05, 0.95)
  layoutRoi()
})

function clamp(n: number, a: number, b: number): number {
  return Math.max(a, Math.min(b, n))
}

/* ——— Camera + loop ——— */
els.btnCamera.addEventListener('click', async () => {
  try {
    if (cameraStop) {
      cancelAnimationFrame(raf)
      cameraStop()
      cameraStop = null
      void wakeLock?.release().catch(() => undefined)
      wakeLock = null
      els.btnCamera.textContent = 'Ouvrir caméra'
      setStatus('Caméra arrêtée')
      return
    }
    if (!window.isSecureContext) {
      setStatus(
        'HTTPS requis pour la caméra. Lance npm run dev et ouvre l’URL https://…',
        'err',
      )
      return
    }
    const handle = await startCamera(
      els.video,
      facingRear ? 'environment' : 'user',
    )
    cameraStop = handle.stop
    els.shell.classList.toggle('rear', facingRear)
    els.btnCamera.textContent = 'Fermer caméra'
    setStatus('Caméra OK — place le cadre sur le passage du marqueur', 'ok')
    wakeLock?.release().catch(() => undefined)
    wakeLock = await requestWakeLock()
    loop()
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    setStatus(`Caméra refusée : ${msg}`, 'err')
  }
})

els.btnCalibrate.addEventListener('click', () => {
  if (!cameraStop) {
    setStatus('Ouvre d’abord la caméra', 'err')
    return
  }
  calibrationEndAt = performance.now() + 8000
  calibrationMin = Number.POSITIVE_INFINITY
  calibrationMax = Number.NEGATIVE_INFINITY
  setStatus('Calibration en cours (8s)... pédale régulièrement', 'ok')
})

function loop(): void {
  raf = requestAnimationFrame(loop)
  if (!els.video.videoWidth) return

  const sample = detector.sample(els.video)
  const now = performance.now()
  lastSignal = sample.signal

  if (settings.autoTrackRoi) {
    detector.roi.x = clamp(detector.roi.x + sample.driftX * 0.015, 0.05, 0.95)
    detector.roi.y = clamp(detector.roi.y + sample.driftY * 0.015, 0.05, 0.95)
    layoutRoi()
  }

  if (calibrationEndAt > 0) {
    calibrationMin = Math.min(calibrationMin, sample.signal)
    calibrationMax = Math.max(calibrationMax, sample.signal)
    if (now >= calibrationEndAt) {
      calibrationEndAt = 0
      const suggested = Math.round((calibrationMin + calibrationMax) / 2)
      detector.config.threshold = clamp(suggested, 20, 240)
      els.threshold.value = String(detector.config.threshold)
      els.thresholdVal.textContent = String(detector.config.threshold)
      els.signalThreshold.style.left = `${(detector.config.threshold / 255) * 100}%`
      setStatus(`Calibration OK: seuil ${detector.config.threshold}`, 'ok')
    }
  }

  if (sample.crossed) {
    onRevolution(now)
  }

  if (now - lastUi > 80) {
    lastUi = now
    updateUi(sample.signal)
  }
}

function onRevolution(now: number): void {
  if (recorder.isPaused) return
  const ok = rpmEngine.addRevolution(now)
  if (!ok) return
  els.roiBox.classList.remove('flash')
  void els.roiBox.offsetWidth
  els.roiBox.classList.add('flash', 'hit')
  setTimeout(() => els.roiBox.classList.remove('hit'), 120)

  if (recorder.isRunning) {
    const detectedRpm = computeDetectedRpm(now)
    const wheelRpm = toWheelRpm(detectedRpm, settings.drivetrain)
    const wheelRevs = toWheelRevolutions(
      rpmEngine.totalRevolutions(),
      settings.drivetrain,
    )
    const q = computeQualityScore(now)
    recorder.maybeSample(now, wheelRpm, wheelRevs, q, zoneForRpm(wheelRpm))
  }
}

els.btnTap.addEventListener('click', () => {
  onRevolution(performance.now())
  updateUi(Number(els.signal.textContent) || 0)
})

els.btnStart.addEventListener('click', () => {
  if (!settingsReady) return
  settings.wheel = {
    presetId: els.preset.value,
    circumferenceMm: Number(els.circ.value) || 2105,
  }
  settings.drivetrain = readDrivetrainFromUi()
  rpmEngine.reset()
  detector.reset()
  recorder.start(settings.wheel, settings.drivetrain)
  goalDone = false
  lastZone = -1
  els.btnStart.disabled = true
  els.btnStop.disabled = false
  setStatus('Séance en cours', 'ok')
  updateUi(0)
})

els.btnStop.addEventListener('click', () => {
  const session = recorder.stop()
  els.btnStart.disabled = false
  els.btnStop.disabled = true
  if (session && session.samples.length > 0) {
    session.meta = {
      smoothingMode: settings.smoothing,
      goalType: settings.goalType,
      goalValue: settings.goalValue,
    }
    void saveSession(session).then(async () => {
      sessionsCache = await loadSessions()
    })
    setStatus(
      `Séance sauvée — ${session.summary.distanceKm.toFixed(2)} km, max ${session.summary.maxSpeedKmh.toFixed(1)} km/h`,
      'ok',
    )
  } else {
    setStatus('Séance trop courte, rien de sauvé')
  }
  rpmEngine.reset()
  updateUi(0)
})

function updateUi(signal: number): void {
  const now = performance.now()
  const detectedRpm = computeDetectedRpm(now)
  const wheelRpm = toWheelRpm(detectedRpm, settings.drivetrain)
  const circ = Number(els.circ.value) || settings.wheel.circumferenceMm
  const speed = speedKmh(wheelRpm, circ)
  const detectedRevs = rpmEngine.totalRevolutions()
  const wheelRevs = toWheelRevolutions(detectedRevs, settings.drivetrain)
  const preview = recorder.isRunning
    ? recorder.currentPreview(wheelRpm, wheelRevs)
    : {
        t: 0,
        rpm: wheelRpm,
        speedKmh: speed,
        distanceM: (wheelRevs * circ) / 1000,
        revolutions: wheelRevs,
      }

  els.speed.innerHTML = `${preview.speedKmh.toFixed(1)}<span class="unit">km/h</span>`
  els.rpm.textContent = detectedRpm.toFixed(0)
  els.signal.textContent = signal.toFixed(0)
  els.signalFill.style.width = `${clamp(signal / 255, 0, 1) * 100}%`
  els.revs.textContent = String(detectedRevs)
  els.dist.textContent = (preview.distanceM / 1000).toFixed(2)
  els.time.textContent = formatTime(
    recorder.isRunning ? recorder.elapsedMs() : 0,
  )
  els.roiBox.style.borderColor =
    signal >= detector.config.threshold ? '#fff' : 'var(--accent)'
  const quality = computeQualityScore(now)
  qualityEma = qualityEma * 0.85 + quality * 0.15
  els.qualityFill.style.width = `${qualityEma}%`
  handleZoneAlerts(wheelRpm)
  updateGoalProgress(preview.distanceM / 1000, recorder.elapsedMs())
}

function formatTime(ms: number): string {
  const s = Math.floor(ms / 1000)
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${r.toString().padStart(2, '0')}`
}

function setStatus(msg: string, kind?: 'ok' | 'err'): void {
  els.status.textContent = msg
  els.status.classList.remove('ok', 'err')
  if (kind) els.status.classList.add(kind)
}

async function renderHistory(): Promise<void> {
  const sessions = sessionsCache.length > 0 ? sessionsCache : await loadSessions()
  els.sessionList.innerHTML = ''
  if (sessions.length === 0) {
    els.sessionList.innerHTML =
      '<div class="empty">Aucune séance pour l’instant.</div>'
    return
  }
  for (const s of sessions) {
    const card = document.createElement('article')
    card.className = 'session-card'
    const when = new Date(s.startedAt).toLocaleString('fr-FR')
    card.innerHTML = `
      <h3>${when}</h3>
      <p>
        ${formatTime(s.summary.durationMs)} ·
        ${s.summary.distanceKm.toFixed(2)} km ·
        moy ${s.summary.avgSpeedKmh.toFixed(1)} km/h ·
        max ${s.summary.maxSpeedKmh.toFixed(1)} km/h ·
        qualité ${s.summary.qualityAvg.toFixed(0)}% ·
        ${s.summary.revolutions} tours ·
        roue ${s.wheel.circumferenceMm} mm
      </p>
      <div class="zones-line">Zones: ${formatZonesLine(s.summary.timeInZoneMs)}</div>
      <div class="session-actions">
        <button class="btn" type="button" data-csv="${s.id}">CSV</button>
        <button class="btn" type="button" data-fit="${s.id}">FIT</button>
        <button class="btn" type="button" data-tcx="${s.id}">TCX</button>
        <button class="btn" type="button" data-json="${s.id}">JSON</button>
        <button class="btn danger" type="button" data-del="${s.id}">Suppr.</button>
      </div>
      <div class="sparkline">${renderSpeedSparkline(s)}</div>
    `
    els.sessionList.append(card)
  }

  els.sessionList.querySelectorAll<HTMLButtonElement>('[data-csv]').forEach((b) => {
    b.addEventListener('click', () => {
      const s = sessions.find((x) => x.id === b.dataset.csv)
      if (!s) return
      downloadText(`radar-${s.id.slice(0, 8)}.csv`, sessionToCsv(s), 'text/csv')
    })
  })
  els.sessionList.querySelectorAll<HTMLButtonElement>('[data-json]').forEach((b) => {
    b.addEventListener('click', () => {
      const s = sessions.find((x) => x.id === b.dataset.json)
      if (!s) return
      downloadText(
        `radar-${s.id.slice(0, 8)}.json`,
        JSON.stringify(s, null, 2),
        'application/json',
      )
    })
  })
  els.sessionList.querySelectorAll<HTMLButtonElement>('[data-tcx]').forEach((b) => {
    b.addEventListener('click', () => {
      const s = sessions.find((x) => x.id === b.dataset.tcx)
      if (!s) return
      downloadText(
        `radar-${s.id.slice(0, 8)}.tcx`,
        sessionToTcx(s),
        'application/xml',
      )
    })
  })
  els.sessionList.querySelectorAll<HTMLButtonElement>('[data-fit]').forEach((b) => {
    b.addEventListener('click', () => {
      const s = sessions.find((x) => x.id === b.dataset.fit)
      if (!s) return
      void sessionToFitBinary(s).then((fit) => {
        downloadBinary(
          `radar-${s.id.slice(0, 8)}.fit`,
          fit,
          'application/vnd.ant.fit',
        )
      })
    })
  })
  els.sessionList.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((b) => {
    b.addEventListener('click', () => {
      void deleteSession(b.dataset.del!)
      sessionsCache = sessions.filter((x) => x.id !== b.dataset.del)
      void renderHistory()
    })
  })
  renderWeeklySummary(sessions)
  renderComparison(sessions)
}

void bootstrap()

async function bootstrap(): Promise<void> {
  await initStorage()
  settings = await loadSettings()
  sessionsCache = await loadSessions()
  detector.config = { ...settings.detector }
  detector.roi = { ...settings.roi }
  settingsReady = true
  hydrateSettingsUi()
  updateUi(0)
  refreshGoalNote()
  refreshGearUi()
  setStatus('Prêt', 'ok')
}

function hydrateSettingsUi(): void {
  els.preset.value = settings.wheel.presetId
  els.circ.value = String(settings.wheel.circumferenceMm)
  els.measureMode.value = settings.drivetrain.measureMode
  els.chainring.value = String(settings.drivetrain.chainringTeeth)
  els.cassette.value = String(settings.drivetrain.cassetteTeeth)
  els.threshold.value = String(settings.detector.threshold)
  els.thresholdVal.textContent = String(settings.detector.threshold)
  els.mode.value = settings.detector.mode
  els.invert.checked = settings.detector.invert
  els.smoothing.value = settings.smoothing
  els.goalType.value = settings.goalType
  els.goalValue.value = String(settings.goalValue)
  els.zones.value = settings.zonesRpm.join(',')
  els.beepAlerts.checked = settings.beepAlerts
  els.hapticAlerts.checked = settings.hapticAlerts
  els.autoTrackRoi.checked = settings.autoTrackRoi
  els.signalThreshold.style.left = `${(settings.detector.threshold / 255) * 100}%`
}

function readDrivetrainFromUi() {
  return {
    measureMode: els.measureMode.value as MeasureMode,
    chainringTeeth: Number(els.chainring.value) || 50,
    cassetteTeeth: Number(els.cassette.value) || 16,
  }
}

function refreshGearUi(): void {
  if (!settingsReady) return
  const dt = readDrivetrainFromUi()
  settings.drivetrain = dt
  const ratio = gearRatio(dt.chainringTeeth, dt.cassetteTeeth)
  const text = `Braquet ${dt.chainringTeeth}/${dt.cassetteTeeth} = ${ratio.toFixed(2)}`
  els.gearNote.textContent = text
  els.gearHint.textContent =
    dt.measureMode === 'cassette'
      ? `${text} — 1 tour cassette = 1 tour roue`
      : `${text} — 1 tour pédalier = ${ratio.toFixed(2)} tours roue`
  els.rpmLabel.textContent =
    dt.measureMode === 'cassette' ? 'RPM cassette' : 'Cadence'
  els.revsLabel.textContent =
    dt.measureMode === 'cassette' ? 'Tours cassette' : 'Tours pédales'
  els.btnTap.textContent =
    dt.measureMode === 'cassette' ? '+1 tour cassette' : '+1 tour pédale'
}

function computeDetectedRpm(now: number): number {
  const window = smoothingToWindowMs(settings.smoothing)
  return rpmEngine.rpmForWindow(window, now)
}

function computeQualityScore(now: number): number {
  const spread = Math.abs(detector.config.threshold - lastSignal)
  const spreadScore = clamp((spread / 55) * 100, 0, 100)
  const jitter = rpmEngine.intervalStats(now).cv
  const jitterScore = clamp(100 - jitter * 180, 0, 100)
  return Math.round(spreadScore * 0.55 + jitterScore * 0.45)
}

function parseZones(v: string): [number, number, number, number] {
  const arr = v
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0)
  if (arr.length !== 4) return settings.zonesRpm
  const sorted = [...arr].sort((a, b) => a - b)
  return [sorted[0]!, sorted[1]!, sorted[2]!, sorted[3]!]
}

function zoneForRpm(rpm: number): number {
  const [z1, z2, z3, z4] = settings.zonesRpm
  if (rpm < z1) return 0
  if (rpm < z2) return 1
  if (rpm < z3) return 2
  if (rpm < z4) return 3
  return 4
}

function zoneLabel(zone: number): string {
  return `Z${zone + 1}`
}

function handleZoneAlerts(rpm: number): void {
  if (!recorder.isRunning) return
  const zone = zoneForRpm(rpm)
  if (zone === lastZone) return
  lastZone = zone
  if (settings.hapticAlerts && navigator.vibrate) navigator.vibrate(30)
  if (settings.beepAlerts) playBeep()
  setStatus(`Zone: ${zoneLabel(zone)} (${Math.round(rpm)} RPM)`, 'ok')
}

function playBeep(): void {
  const ctx = new AudioContext()
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.value = 880
  gain.gain.value = 0.04
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start()
  osc.stop(ctx.currentTime + 0.06)
  setTimeout(() => void ctx.close(), 120)
}

function updateGoalProgress(distanceKm: number, elapsedMs: number): void {
  if (!recorder.isRunning || settings.goalType === 'none') return
  let ratio = 0
  if (settings.goalType === 'distance') {
    ratio = distanceKm / Math.max(0.1, settings.goalValue)
  } else {
    ratio = elapsedMs / (settings.goalValue * 60_000)
  }
  const pct = Math.min(100, ratio * 100)
  els.goalNote.textContent = `Objectif ${settings.goalType === 'distance' ? 'distance' : 'durée'}: ${pct.toFixed(0)}%`
  if (!goalDone && ratio >= 1) {
    goalDone = true
    setStatus('Objectif atteint !', 'ok')
    if (navigator.vibrate) navigator.vibrate([60, 60, 60])
    if (settings.beepAlerts) playBeep()
  }
}

function refreshGoalNote(): void {
  if (!settingsReady) return
  if (settings.goalType === 'none') {
    els.goalNote.textContent = 'Objectif non défini'
    return
  }
  const unit = settings.goalType === 'distance' ? 'km' : 'min'
  els.goalNote.textContent = `Objectif: ${settings.goalValue} ${unit}`
}

function formatZonesLine(timeInZoneMs: number[]): string {
  return timeInZoneMs
    .map((t, i) => `${zoneLabel(i)} ${Math.round(t / 1000)}s`)
    .join(' · ')
}

function renderWeeklySummary(sessions: Session[]): void {
  const now = Date.now()
  const weekMs = 7 * 24 * 3600 * 1000
  const current = sessions.filter(
    (s) => now - new Date(s.startedAt).getTime() <= weekMs,
  )
  const previous = sessions.filter((s) => {
    const age = now - new Date(s.startedAt).getTime()
    return age > weekMs && age <= weekMs * 2
  })
  const stat = (list: Session[]) => ({
    distance: list.reduce((a, s) => a + s.summary.distanceKm, 0),
    duration: list.reduce((a, s) => a + s.summary.durationMs, 0),
    avgSpeed:
      list.length === 0
        ? 0
        : list.reduce((a, s) => a + s.summary.avgSpeedKmh, 0) / list.length,
    count: list.length,
  })
  const a = stat(current)
  const b = stat(previous)
  const deltaDist = a.distance - b.distance
  const deltaSpeed = a.avgSpeed - b.avgSpeed
  els.historySummary.innerHTML = `
    <div class="summary-grid">
      <div><span>7j séances</span><strong>${a.count}</strong></div>
      <div><span>Distance</span><strong>${a.distance.toFixed(1)} km</strong></div>
      <div><span>Temps</span><strong>${formatTime(a.duration)}</strong></div>
      <div><span>Moy vitesse</span><strong>${a.avgSpeed.toFixed(1)} km/h</strong></div>
    </div>
    <p class="delta-line">Vs 7j précédents: ${signed(deltaDist)} km · ${signed(deltaSpeed)} km/h</p>
  `
}

function renderComparison(sessions: Session[]): void {
  if (sessions.length < 2) {
    els.historyCompare.innerHTML = ''
    return
  }
  const [a, b] = sessions
  const speedDelta = a.summary.avgSpeedKmh - b.summary.avgSpeedKmh
  const distDelta = a.summary.distanceKm - b.summary.distanceKm
  const qualityDelta = a.summary.qualityAvg - b.summary.qualityAvg
  els.historyCompare.innerHTML = `
    <h4>Comparaison: dernière vs précédente</h4>
    <p>${signed(speedDelta)} km/h moyen · ${signed(distDelta)} km · ${signed(qualityDelta)}% qualité</p>
  `
}

function signed(v: number): string {
  const s = v >= 0 ? '+' : ''
  return `${s}${v.toFixed(1)}`
}

function renderSpeedSparkline(session: Session): string {
  if (session.samples.length < 2) return ''
  const width = 260
  const height = 44
  const max = Math.max(...session.samples.map((s) => s.speedKmh), 1)
  const points = session.samples
    .filter((_, i) => i % 2 === 0)
    .map((s, i, arr) => {
      const x = (i / Math.max(1, arr.length - 1)) * width
      const y = height - (s.speedKmh / max) * (height - 4) - 2
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
    <polyline fill="none" stroke="#7ee0ff" stroke-width="2" points="${points}" />
  </svg>`
}

function looksLikeSession(v: unknown): v is Session {
  if (!v || typeof v !== 'object') return false
  const s = v as Partial<Session>
  return (
    typeof s.id === 'string' &&
    typeof s.startedAt === 'string' &&
    !!s.summary &&
    Array.isArray(s.samples)
  )
}
