import { DOC_VERSION, type Project } from './types'

/**
 * Project compatibility, kept apart from app updates: updating Craken never
 * rewrites a project by itself. Opening an older project migrates it only after
 * a backup is stored; a project saved by a newer Craken is not opened at all,
 * because migrating "down" would silently drop what this version can't read.
 */
export type Compatibility =
  | { status: 'current'; version: number }
  | { status: 'needs-migration'; from: number; to: number }
  | { status: 'newer'; version: number; supported: number }
  | { status: 'unknown' }

export function compatibility(p: Pick<Project, 'version'> | null | undefined, supported = DOC_VERSION): Compatibility {
  const v = p?.version
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) return { status: 'unknown' }
  if (v > supported) return { status: 'newer', version: v, supported }
  if (v < supported) return { status: 'needs-migration', from: v, to: supported }
  return { status: 'current', version: v }
}

export function describeCompatibility(c: Compatibility): string {
  switch (c.status) {
    case 'current':
      return `Project format ${c.version}, the current format.`
    case 'needs-migration':
      return `Saved in project format ${c.from}. Craken will upgrade it to format ${c.to} and keep a backup of the original.`
    case 'newer':
      return `Saved by a newer Craken (project format ${c.version}). This version reads up to format ${c.supported}, so it won't open it rather than lose what it can't read. Reload to get the latest Craken.`
    case 'unknown':
      return 'This project has no format version. Craken will try to read it and keep a backup first.'
  }
}
