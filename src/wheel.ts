/** Circonférence de roue et presets. */

export type WheelPreset = {
  id: string
  label: string
  circumferenceMm: number
}

export const WHEEL_PRESETS: WheelPreset[] = [
  { id: '700x23', label: '700 × 23', circumferenceMm: 2096 },
  { id: '700x25', label: '700 × 25', circumferenceMm: 2105 },
  { id: '700x28', label: '700 × 28', circumferenceMm: 2136 },
  { id: '700x32', label: '700 × 32', circumferenceMm: 2155 },
  { id: '650x23', label: '650 × 23', circumferenceMm: 1990 },
  { id: '29x2.1', label: '29" × 2.1', circumferenceMm: 2288 },
  { id: 'custom', label: 'Personnalisé', circumferenceMm: 2105 },
]

export type WheelConfig = {
  presetId: string
  circumferenceMm: number
}

export function speedKmh(rpm: number, circumferenceMm: number): number {
  if (rpm <= 0 || circumferenceMm <= 0) return 0
  const metersPerRev = circumferenceMm / 1000
  return (rpm * metersPerRev * 60) / 1000
}

export function distanceM(revolutions: number, circumferenceMm: number): number {
  return revolutions * (circumferenceMm / 1000)
}
