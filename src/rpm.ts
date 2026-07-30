/** Calcul RPM à partir des timestamps de tours. */

const MAX_RPM = 220
const MAX_HISTORY_MS = 60_000
export const MIN_REV_INTERVAL_MS = 60_000 / MAX_RPM

export type SmoothingMode = 'instant' | '3s' | '5s' | '10s'

export function smoothingToWindowMs(mode: SmoothingMode): number {
  switch (mode) {
    case 'instant':
      return 0
    case '3s':
      return 3000
    case '5s':
      return 5000
    case '10s':
      return 10_000
    default:
      return 5000
  }
}

export class RpmEngine {
  private revs: number[] = []
  private total = 0

  addRevolution(now = performance.now()): boolean {
    const last = this.revs[this.revs.length - 1]
    if (last !== undefined && now - last < MIN_REV_INTERVAL_MS) return false
    this.revs.push(now)
    this.total += 1
    this.prune(now)
    return true
  }

  rpmForWindow(windowMs: number, now = performance.now()): number {
    this.prune(now)
    if (this.revs.length < 2) return 0
    if (windowMs <= 0) return this.instantRpm(now)

    const cutoff = now - windowMs
    const inWindow = this.revs.filter((t) => t >= cutoff)
    if (inWindow.length < 2) return this.instantRpm(now)
    const first = inWindow[0]!
    const last = inWindow[inWindow.length - 1]!
    const span = last - first
    if (span <= 0) return 0
    return ((inWindow.length - 1) * 60_000) / span
  }

  /** RPM instantané basé sur le dernier intervalle. */
  instantRpm(now = performance.now()): number {
    this.prune(now)
    if (this.revs.length < 2) return 0
    const a = this.revs[this.revs.length - 2]!
    const b = this.revs[this.revs.length - 1]!
    const dt = b - a
    if (dt <= 0) return 0
    return 60_000 / dt
  }

  intervalStats(now = performance.now()): { meanMs: number; cv: number } {
    this.prune(now)
    if (this.revs.length < 4) return { meanMs: 0, cv: 1 }
    const intervals: number[] = []
    for (let i = 1; i < this.revs.length; i += 1) {
      intervals.push(this.revs[i]! - this.revs[i - 1]!)
    }
    const mean = intervals.reduce((a, b) => a + b, 0) / intervals.length
    if (mean <= 0) return { meanMs: 0, cv: 1 }
    const variance =
      intervals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / intervals.length
    const std = Math.sqrt(variance)
    return { meanMs: mean, cv: std / mean }
  }

  totalRevolutions(): number {
    return this.total
  }

  reset(): void {
    this.revs = []
    this.total = 0
  }

  private prune(now: number): void {
    const cutoff = now - MAX_HISTORY_MS
    while (this.revs.length > 0 && this.revs[0]! < cutoff) {
      this.revs.shift()
    }
  }
}
