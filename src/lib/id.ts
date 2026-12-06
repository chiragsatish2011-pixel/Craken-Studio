import { customAlphabet } from 'nanoid'

// lowercase alphanumerics so ids are valid CSS class fragments
const gen = customAlphabet('0123456789abcdefghijklmnopqrstuvwxyz', 10)

export const uid = (prefix = ''): string => (prefix ? `${prefix}_${gen()}` : gen())

export const slugify = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const round = (v: number, d = 2) => {
  const m = 10 ** d
  return Math.round(v * m) / m
}
