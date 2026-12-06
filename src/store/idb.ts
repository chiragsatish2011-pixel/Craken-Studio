import type { Project } from '../model/types'

/**
 * Local-first persistence in IndexedDB. Projects never leave the device unless
 * the user exports or publishes them — that is also why the hosted editor can
 * serve any number of people from a static CDN.
 */

const DB = 'craken-studio'
const STORE = 'projects'
/** Copies of projects taken before a format migration. Never written by edits. */
const BACKUPS = 'backups'
const VERSION = 2

let dbp: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  if (dbp) return dbp
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        const s = db.createObjectStore(STORE, { keyPath: 'id' })
        s.createIndex('updatedAt', 'updatedAt')
      }
      if (!db.objectStoreNames.contains(BACKUPS)) {
        const b = db.createObjectStore(BACKUPS, { keyPath: 'key' })
        b.createIndex('projectId', 'projectId')
      }
    }
    // An older Craken tab still holds the database open; it closes itself via onversionchange below.
    req.onblocked = () => console.warn('[craken] storage upgrade is waiting for another Craken tab to close')
    req.onsuccess = () => {
      const db = req.result
      db.onversionchange = () => {
        db.close()
        dbp = null
      }
      resolve(db)
    }
    req.onerror = () => reject(req.error)
  })
  return dbp
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode)
        const r = fn(t.objectStore(store))
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject(r.error)
      }),
  )
}

export interface ProjectSummary {
  id: string
  name: string
  updatedAt: number
  createdAt: number
  pages: number
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const all = await tx<Project[]>('readonly', (s) => s.getAll())
  return all
    .map((p) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt, createdAt: p.createdAt, pages: p.pages.length }))
    .sort((a, b) => b.updatedAt - a.updatedAt)
}

export const loadProject = (id: string) => tx<Project | undefined>('readonly', (s) => s.get(id))
export const saveProject = (p: Project) => tx('readwrite', (s) => s.put(p))
export const deleteProject = (id: string) => tx('readwrite', (s) => s.delete(id))

export interface ProjectBackup {
  key: string
  projectId: string
  name: string
  version: number | null
  reason: string
  takenAt: number
  doc: Project
}

/** Keep an untouched copy of a project, e.g. before upgrading its format. */
export async function saveBackup(doc: Project, reason: string, takenAt = Date.now()): Promise<ProjectBackup> {
  const version = typeof doc.version === 'number' ? doc.version : null
  const b: ProjectBackup = { key: `${doc.id}@${version ?? 'x'}@${takenAt}`, projectId: doc.id, name: doc.name, version, reason, takenAt, doc }
  await tx('readwrite', (s) => s.put(b), BACKUPS)
  return b
}

export async function listBackups(): Promise<Omit<ProjectBackup, 'doc'>[]> {
  const all = await tx<ProjectBackup[]>('readonly', (s) => s.getAll(), BACKUPS)
  return all.map(({ doc: _doc, ...meta }) => meta).sort((a, b) => b.takenAt - a.takenAt)
}

export const loadBackup = (key: string) => tx<ProjectBackup | undefined>('readonly', (s) => s.get(key), BACKUPS)
export const deleteBackup = (key: string) => tx('readwrite', (s) => s.delete(key), BACKUPS)

/** Ask the browser not to evict local projects under storage pressure. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist()
  } catch {
    /* not supported */
  }
}
