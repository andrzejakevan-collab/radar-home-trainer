/** Session d'entraînement + résumé. */

import type { DrivetrainConfig } from './drivetrain.ts'
import { DEFAULT_DRIVETRAIN } from './drivetrain.ts'
import { distanceM, speedKmh, type WheelConfig } from './wheel.ts'

export type Sample = {
  t: number
  rpm: number
  speedKmh: number
  distanceM: number
  revolutions: number
  quality?: number
  zoneIndex?: number
}

export type SessionSummary = {
  durationMs: number
  avgSpeedKmh: number
  maxSpeedKmh: number
  avgRpm: number
  maxRpm: number
  distanceKm: number
  revolutions: number
  qualityAvg: number
  timeInZoneMs: number[]
}

export type Session = {
  id: string
  startedAt: string
  endedAt?: string
  wheel: WheelConfig
  drivetrain?: DrivetrainConfig
  samples: Sample[]
  summary: SessionSummary
  meta?: {
    smoothingMode?: string
    goalType?: string
    goalValue?: number
  }
}

export class SessionRecorder {
  private startedAtMs = 0
  private startedAtIso = ''
  private samples: Sample[] = []
  private running = false
  private paused = false
  private pauseAccumMs = 0
  private pauseStartedMs = 0
  private wheel: WheelConfig = { presetId: '700x25', circumferenceMm: 2105 }
  private drivetrain: DrivetrainConfig = structuredClone(DEFAULT_DRIVETRAIN)
  private lastSampleAt = 0

  get isRunning(): boolean {
    return this.running
  }

  get isPaused(): boolean {
    return this.paused
  }

  start(wheel: WheelConfig, drivetrain: DrivetrainConfig = DEFAULT_DRIVETRAIN): void {
    this.wheel = wheel
    this.drivetrain = { ...drivetrain }
    this.startedAtMs = performance.now()
    this.startedAtIso = new Date().toISOString()
    this.samples = []
    this.running = true
    this.paused = false
    this.pauseAccumMs = 0
    this.pauseStartedMs = 0
    this.lastSampleAt = 0
  }

  pause(): void {
    if (!this.running || this.paused) return
    this.paused = true
    this.pauseStartedMs = performance.now()
  }

  resume(): void {
    if (!this.running || !this.paused) return
    this.pauseAccumMs += performance.now() - this.pauseStartedMs
    this.paused = false
  }

  elapsedMs(now = performance.now()): number {
    if (!this.running) return 0
    const pausedExtra = this.paused ? now - this.pauseStartedMs : 0
    return now - this.startedAtMs - this.pauseAccumMs - pausedExtra
  }

  maybeSample(
    now: number,
    rpm: number,
    revolutions: number,
    quality = 0,
    zoneIndex = -1,
    minIntervalMs = 500,
  ): Sample | null {
    if (!this.running || this.paused) return null
    if (now - this.lastSampleAt < minIntervalMs && this.samples.length > 0) {
      return null
    }
    this.lastSampleAt = now
    const t = this.elapsedMs(now)
    const sample: Sample = {
      t,
      rpm,
      speedKmh: speedKmh(rpm, this.wheel.circumferenceMm),
      distanceM: distanceM(revolutions, this.wheel.circumferenceMm),
      revolutions,
    }
    sample.quality = quality
    sample.zoneIndex = zoneIndex
    this.samples.push(sample)
    return sample
  }

  stop(): Session | null {
    if (!this.running) return null
    const endedAt = new Date().toISOString()
    const durationMs = this.elapsedMs()
    const session: Session = {
      id: crypto.randomUUID(),
      startedAt: this.startedAtIso,
      endedAt,
      wheel: this.wheel,
      drivetrain: this.drivetrain,
      samples: this.samples,
      summary: summarize(this.samples, durationMs),
    }
    this.running = false
    this.paused = false
    return session
  }

  currentPreview(rpm: number, revolutions: number): Sample {
    return {
      t: this.elapsedMs(),
      rpm,
      speedKmh: speedKmh(rpm, this.wheel.circumferenceMm),
      distanceM: distanceM(revolutions, this.wheel.circumferenceMm),
      revolutions,
    }
  }
}

function summarize(samples: Sample[], durationMs: number): SessionSummary {
  if (samples.length === 0) {
    return {
      durationMs,
      avgSpeedKmh: 0,
      maxSpeedKmh: 0,
      avgRpm: 0,
      maxRpm: 0,
      distanceKm: 0,
      revolutions: 0,
      qualityAvg: 0,
      timeInZoneMs: [0, 0, 0, 0, 0],
    }
  }
  let sumSpeed = 0
  let sumRpm = 0
  let maxSpeed = 0
  let maxRpm = 0
  let qualitySum = 0
  const timeInZoneMs = [0, 0, 0, 0, 0]
  let previousT = 0
  for (const s of samples) {
    sumSpeed += s.speedKmh
    sumRpm += s.rpm
    maxSpeed = Math.max(maxSpeed, s.speedKmh)
    maxRpm = Math.max(maxRpm, s.rpm)
    qualitySum += s.quality ?? 0
    const dt = Math.max(0, s.t - previousT)
    previousT = s.t
    if (typeof s.zoneIndex === 'number' && s.zoneIndex >= 0 && s.zoneIndex < 5) {
      timeInZoneMs[s.zoneIndex] += dt
    }
  }
  const last = samples[samples.length - 1]!
  return {
    durationMs,
    avgSpeedKmh: sumSpeed / samples.length,
    maxSpeedKmh: maxSpeed,
    avgRpm: sumRpm / samples.length,
    maxRpm,
    distanceKm: last.distanceM / 1000,
    revolutions: last.revolutions,
    qualityAvg: qualitySum / samples.length,
    timeInZoneMs,
  }
}

export function sessionToCsv(session: Session): string {
  const header = 't_ms,rpm,speed_kmh,distance_m,revolutions,quality,zone'
  const rows = session.samples.map(
    (s) =>
      `${Math.round(s.t)},${s.rpm.toFixed(2)},${s.speedKmh.toFixed(2)},${s.distanceM.toFixed(2)},${s.revolutions},${(s.quality ?? 0).toFixed(0)},${s.zoneIndex ?? -1}`,
  )
  return [header, ...rows].join('\n')
}

export function sessionToTcx(session: Session): string {
  const startIso = session.startedAt
  const trackpoints = session.samples.map((s) => {
    const tpTime = new Date(new Date(startIso).getTime() + s.t).toISOString()
    const cadence = Math.round(s.rpm)
    return `
          <Trackpoint>
            <Time>${tpTime}</Time>
            <DistanceMeters>${s.distanceM.toFixed(2)}</DistanceMeters>
            <Cadence>${cadence}</Cadence>
            <Extensions>
              <TPX xmlns="http://www.garmin.com/xmlschemas/ActivityExtension/v2">
                <Speed>${(s.speedKmh / 3.6).toFixed(3)}</Speed>
              </TPX>
            </Extensions>
          </Trackpoint>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>
<TrainingCenterDatabase
  xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2"
  xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xsi:schemaLocation="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2
  http://www.garmin.com/xmlschemas/TrainingCenterDatabasev2.xsd">
  <Activities>
    <Activity Sport="Biking">
      <Id>${startIso}</Id>
      <Lap StartTime="${startIso}">
        <TotalTimeSeconds>${(session.summary.durationMs / 1000).toFixed(1)}</TotalTimeSeconds>
        <DistanceMeters>${(session.summary.distanceKm * 1000).toFixed(2)}</DistanceMeters>
        <Calories>0</Calories>
        <Intensity>Active</Intensity>
        <Cadence>${Math.round(session.summary.avgRpm)}</Cadence>
        <TriggerMethod>Manual</TriggerMethod>
        <Track>${trackpoints.join('')}
        </Track>
      </Lap>
    </Activity>
  </Activities>
</TrainingCenterDatabase>`
}

export async function sessionToFitBinary(session: Session): Promise<Uint8Array> {
  const { FitWriter } = await import('@markw65/fit-file-writer')
  const writer = new FitWriter()
  const start = new Date(session.startedAt)
  const end = new Date(session.endedAt ?? session.startedAt)
  const startFit = writer.time(start)
  const endFit = writer.time(end)
  const elapsedS = session.summary.durationMs / 1000
  const totalDistanceM = session.summary.distanceKm * 1000

  writer.writeMessage('file_id', {
    type: 'activity',
    manufacturer: 'garmin',
    product: 0,
    serial_number: 1,
    time_created: startFit,
  })

  writer.writeMessage('event', {
    timestamp: startFit,
    event: 'timer',
    event_type: 'start',
  })

  writer.writeMessage('sport', {
    sport: 'cycling',
    sub_sport: 'indoor_cycling',
  } as never)

  for (const sample of session.samples) {
    const ts = writer.time(new Date(start.getTime() + sample.t))
    writer.writeMessage('record', {
      timestamp: ts,
      distance: sample.distanceM,
      speed: sample.speedKmh / 3.6,
      cadence: Math.round(sample.rpm),
    })
  }

  writer.writeMessage('lap', {
    timestamp: endFit,
    start_time: startFit,
    total_elapsed_time: elapsedS,
    total_timer_time: elapsedS,
    total_distance: totalDistanceM,
    total_cycles: session.summary.revolutions,
    avg_speed: session.summary.avgSpeedKmh / 3.6,
    max_speed: session.summary.maxSpeedKmh / 3.6,
    avg_cadence: Math.round(session.summary.avgRpm),
    max_cadence: Math.round(session.summary.maxRpm),
  } as never)

  writer.writeMessage('session', {
    timestamp: endFit,
    start_time: startFit,
    total_elapsed_time: elapsedS,
    total_timer_time: elapsedS,
    total_distance: totalDistanceM,
    total_cycles: session.summary.revolutions,
    avg_speed: session.summary.avgSpeedKmh / 3.6,
    max_speed: session.summary.maxSpeedKmh / 3.6,
    avg_cadence: Math.round(session.summary.avgRpm),
    max_cadence: Math.round(session.summary.maxRpm),
    sport: 'cycling',
    sub_sport: 'indoor_cycling',
  } as never)

  writer.writeMessage('event', {
    timestamp: endFit,
    event: 'timer',
    event_type: 'stop_all',
  })

  writer.writeMessage('activity', {
    timestamp: endFit,
    total_timer_time: elapsedS,
    num_sessions: 1,
    type: 'manual',
    local_timestamp: endFit - end.getTimezoneOffset() * 60,
  } as never)

  const data = writer.finish()
  return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
}
