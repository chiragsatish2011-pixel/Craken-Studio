import { create } from 'zustand'

export type Theme = 'dark' | 'light'
const KEY = 'craken-theme'

function initial(): Theme {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === 'dark' || saved === 'light') return saved
  } catch {
    /* storage blocked: fall through */
  }
  return 'dark' // the studio look is the default; light is one click away
}

function apply(t: Theme) {
  document.documentElement.dataset.theme = t
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#070708' : '#e7e5e1')
}

/** Editor chrome theme. Never affects the user's site, only the studio around it. */
export const useTheme = create<{ theme: Theme; toggle: () => void }>((set, get) => ({
  theme: initial(),
  toggle: () => {
    const theme: Theme = get().theme === 'dark' ? 'light' : 'dark'
    try {
      localStorage.setItem(KEY, theme)
    } catch {
      /* ignore */
    }
    apply(theme)
    set({ theme })
  },
}))

apply(useTheme.getState().theme)
