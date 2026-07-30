/** Transmission: cassette + plateau → tours roue / vitesse. */

export type MeasureMode = 'cassette' | 'crank'

export type DrivetrainConfig = {
  /** Ce que la caméra compte */
  measureMode: MeasureMode
  /** Dents du plateau (pédalier) */
  chainringTeeth: number
  /** Dents du pignon cassette engagé */
  cassetteTeeth: number
}

export const DEFAULT_DRIVETRAIN: DrivetrainConfig = {
  measureMode: 'cassette',
  chainringTeeth: 50,
  cassetteTeeth: 16,
}

/** Braquet = plateau / cassette */
export function gearRatio(chainringTeeth: number, cassetteTeeth: number): number {
  if (chainringTeeth <= 0 || cassetteTeeth <= 0) return 1
  return chainringTeeth / cassetteTeeth
}

/**
 * Convertit les tours détectés par la caméra en tours de roue.
 * - cassette: 1 tour cassette = 1 tour roue
 * - crank: 1 tour pédalier = braquet tours de roue
 */
export function toWheelRevolutions(
  detectedRevs: number,
  dt: DrivetrainConfig,
): number {
  if (dt.measureMode === 'crank') {
    return detectedRevs * gearRatio(dt.chainringTeeth, dt.cassetteTeeth)
  }
  return detectedRevs
}

/** RPM roue à partir du RPM détecté (cassette ou cadence). */
export function toWheelRpm(detectedRpm: number, dt: DrivetrainConfig): number {
  if (dt.measureMode === 'crank') {
    return detectedRpm * gearRatio(dt.chainringTeeth, dt.cassetteTeeth)
  }
  return detectedRpm
}

export const CASSETTE_PRESETS = [
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 23, 25, 28, 32, 34, 36,
]

export const CHAINRING_PRESETS = [34, 36, 39, 42, 44, 46, 48, 50, 52, 53]
