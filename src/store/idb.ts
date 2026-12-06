import type { Project } from '../model/types'

/**
 * Local-first persistence in IndexedDB. Projects never leave the device unless
 * the user exports or publishes them — that is also why the hosted editor can
 * serve any number of people from a static CDN.
 */

const DB = 'craken-studio'
const STORE = 'projects'
const VERSION = 1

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
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbp
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode)
        const r = fn(t.objectStore(STORE))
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

/** Ask the browser not to evict local projects under storage pressure. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist()
  } catch {
    /* not supported */
  }
}
