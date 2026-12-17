import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  DEFAULT_DRIVETRAIN,
  gearRatio,
  toWheelRevolutions,
  toWheelRpm,
} from '../src/drivetrain.ts'
import { RpmEngine, smoothingToWindowMs } from '../src/rpm.ts'
import { distanceM, speedKmh, WHEEL_PRESETS } from '../src/wheel.ts'

describe('wheel — RPM → vitesse', () => {
  it('90 RPM avec une roue 700×25 (2105 mm) ≈ 11,37 km/h', () => {
    const v = speedKmh(90, 2105)
    assert.ok(Math.abs(v - 11.367) < 0.01, `vitesse inattendue : ${v}`)
  })

  it('valeurs nulles ou négatives → 0', () => {
    assert.equal(speedKmh(0, 2105), 0)
    assert.equal(speedKmh(90, 0), 0)
    assert.equal(speedKmh(-10, 2105), 0)
  })

  it('distanceM convertit les tours en mètres', () => {
    assert.equal(distanceM(1000, 2105), 2105)
    assert.equal(distanceM(0, 2105), 0)
  })

  it('les presets ont des circonférences plausibles', () => {
    for (const preset of WHEEL_PRESETS) {
      assert.ok(
        preset.circumferenceMm > 1500 && preset.circumferenceMm < 2500,
        `${preset.id} : ${preset.circumferenceMm} mm`,
      )
    }
  })
})

describe('drivetrain', () => {
  it('gearRatio = plateau / cassette, 1 si invalide', () => {
    assert.equal(gearRatio(50, 25), 2)
    assert.equal(gearRatio(0, 16), 1)
    assert.equal(gearRatio(50, 0), 1)
  })

  it('mode cassette : les tours détectés sont les tours de roue', () => {
    assert.equal(toWheelRevolutions(100, DEFAULT_DRIVETRAIN), 100)
    assert.equal(toWheelRpm(90, DEFAULT_DRIVETRAIN), 90)
  })

  it('mode pédalier : multiplié par le braquet', () => {
    const crank = { measureMode: 'crank' as const, chainringTeeth: 50, cassetteTeeth: 25 }
    assert.equal(toWheelRevolutions(100, crank), 200)
    assert.equal(toWheelRpm(45, crank), 90)
  })
})

describe('RpmEngine', () => {
  it('un tour toutes les 500 ms → 120 RPM instantané', () => {
    const engine = new RpmEngine()
    for (let i = 0; i <= 10; i += 1) engine.addRevolution(i * 500)
    assert.equal(engine.instantRpm(5000), 120)
    assert.equal(engine.rpmForWindow(5000, 5000), 120)
    assert.equal(engine.totalRevolutions(), 11)
  })

  it('ignore les tours trop rapprochés (anti-rebond)', () => {
    const engine = new RpmEngine()
    assert.equal(engine.addRevolution(0), true)
    assert.equal(engine.addRevolution(100), false) // < intervalle min (~273 ms)
    assert.equal(engine.totalRevolutions(), 1)
  })

  it('moins de 2 tours → 0 RPM, reset remet à zéro', () => {
    const engine = new RpmEngine()
    assert.equal(engine.instantRpm(0), 0)
    engine.addRevolution(0)
    engine.addRevolution(500)
    engine.reset()
    assert.equal(engine.totalRevolutions(), 0)
    assert.equal(engine.instantRpm(500), 0)
  })

  it('smoothingToWindowMs', () => {
    assert.equal(smoothingToWindowMs('instant'), 0)
    assert.equal(smoothingToWindowMs('3s'), 3000)
    assert.equal(smoothingToWindowMs('10s'), 10_000)
  })
})
