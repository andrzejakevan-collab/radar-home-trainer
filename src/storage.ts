/** Persistance locale: IndexedDB + migration localStorage. */

import type { DetectorConfig, RoiNorm } from './detector.ts'
import { DEFAULT_DRIVETRAIN, type DrivetrainConfig } from './drivetrain.ts'
import type { Session } from './session.ts'
import type { WheelConfig } from './wheel.ts'

const SESSIONS_KEY = 'radar.sessions.v1'
const SETTINGS_KEY = 'radar.settings.v3'
const DB_NAME = 'radar-db'
const DB_VERSION = 1
const STORE_META = 'meta'
const STORE_SESSIONS = 'sessions'

export type Settings = {
  wheel: WheelConfig
  drivetrain: DrivetrainConfig
  detector: DetectorConfig
  roi: RoiNorm
  smoothing: 'instant' | '3s' | '5s' | '10s'
  zonesRpm: [number, number, number, number]
  goalType: 'none' | 'duration' | 'distance'
  goalValue: number
  beepAlerts: boolean
  hapticAlerts: boolean
  autoTrackRoi: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  wheel: { presetId: '700x25', circumferenceMm: 2105 },
  drivetrain: structuredClone(DEFAULT_DRIVETRAIN),
  detector: { threshold: 140, mode: 'luma', invert: false },
  roi: { x: 0.5, y: 0.5, w: 0.12, h: 0.18 },
  smoothing: '5s',
  zonesRpm: [60, 80, 95, 110],
  goalType: 'none',
  goalValue: 30,
  beepAlerts: false,
  hapticAlerts: true,
  autoTrackRoi: true,
}

let dbPromise: Promise<IDBDatabase> | null = null

export async function initStorage(): Promise<void> {
  await openDb()
  await migrateFromLocalStorage()
}

export async function loadSettings(): Promise<Settings> {
  const db = await openDb()
  const stored = await idbGet<Settings>(db, STORE_META, SETTINGS_KEY)
  if (!stored) {
    // Migration douce depuis v2
    const legacy = await idbGet<Partial<Settings>>(db, STORE_META, 'radar.settings.v2')
    if (legacy) {
      return {
        ...structuredClone(DEFAULT_SETTINGS),
        ...legacy,
        drivetrain: {
          ...structuredClone(DEFAULT_DRIVETRAIN),
          ...(legacy as { drivetrain?: DrivetrainConfig }).drivetrain,
        },
      }
    }
    return structuredClone(DEFAULT_SETTINGS)
  }
  return {
    ...structuredClone(DEFAULT_SETTINGS),
    ...stored,
    drivetrain: {
      ...structuredClone(DEFAULT_DRIVETRAIN),
      ...stored.drivetrain,
    },
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  const db = await openDb()
  await idbPut(db, STORE_META, settings, SETTINGS_KEY)
}

export async function loadSessions(): Promise<Session[]> {
  const db = await openDb()
  const rows = await idbGetAll<Session>(db, STORE_SESSIONS)
  return rows.sort((a, b) => +new Date(b.startedAt) - +new Date(a.startedAt))
}

export async function saveSession(session: Session): Promise<void> {
  const db = await openDb()
  await idbPut(db, STORE_SESSIONS, session, session.id)
}

export async function deleteSession(id: string): Promise<void> {
  const db = await openDb()
  await idbDelete(db, STORE_SESSIONS, id)
}

export function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadBinary(
  filename: string,
  bytes: Uint8Array,
  mime = 'application/octet-stream',
): void {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy.buffer], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_META)) db.createObjectStore(STORE_META)
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) db.createObjectStore(STORE_SESSIONS)
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

async function migrateFromLocalStorage(): Promise<void> {
  const db = await openDb()
  const existingSettings = await idbGet<Settings>(db, STORE_META, SETTINGS_KEY)
  if (!existingSettings) {
    const ls = localStorage.getItem(SETTINGS_KEY)
    if (ls) {
      try {
        await idbPut(db, STORE_META, JSON.parse(ls), SETTINGS_KEY)
      } catch {
        await idbPut(db, STORE_META, structuredClone(DEFAULT_SETTINGS), SETTINGS_KEY)
      }
    } else {
      await idbPut(db, STORE_META, structuredClone(DEFAULT_SETTINGS), SETTINGS_KEY)
    }
  }

  const existingSessions = await idbGetAll<Session>(db, STORE_SESSIONS)
  if (existingSessions.length === 0) {
    const ls = localStorage.getItem(SESSIONS_KEY)
    if (ls) {
      try {
        const parsed = JSON.parse(ls) as Session[]
        for (const item of parsed) {
          if (item?.id) await idbPut(db, STORE_SESSIONS, item, item.id)
        }
      } catch {
        // ignore malformed legacy data
      }
    }
  }
}

function idbGet<T>(db: IDBDatabase, store: string, key: string): Promise<T | null> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly')
    const req = tx.objectStore(store).get(key)
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null)
    req.onerror = () => reject(req.error)
  })
}

function idbGetAll<T>(db: IDBDatabase, store: string): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly')
    const req = tx.objectStore(store).getAll()
    req.onsuccess = () => resolve((req.result as T[]) ?? [])
    req.onerror = () => reject(req.error)
  })
}

function idbPut(
  db: IDBDatabase,
  store: string,
  value: unknown,
  key: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    tx.objectStore(store).put(value, key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

function idbDelete(db: IDBDatabase, store: string, key: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    tx.objectStore(store).delete(key)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}
