import { Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useUI } from '../store/ui'
import { fuzzyScore as score } from '../lib/fuzzy'
import { allCommands, type Command } from './commands'

const RECENT_KEY = 'craken-recent-commands'

function recent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
  } catch {
    return []
  }
}

export function CommandPalette() {
  const close = () => useUI.getState().set({ dialog: null })
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const list = useRef<HTMLDivElement>(null)

  const items = useMemo(() => {
    const avail = allCommands().filter((c) => !c.when || c.when())
    if (!q.trim()) {
      const r = recent()
      const rank = (c: Command) => (r.includes(c.id) ? r.indexOf(c.id) : 999)
      return [...avail].sort((a, b) => rank(a) - rank(b))
    }
    return avail
      .map((c) => ({ c, s: Math.max(score(c.label, q), score(`${c.group} ${c.label}`, q) - 2) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => b.s - a.s)
      .map((x) => x.c)
  }, [q])

  useEffect(() => setActive(0), [q])
  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const run = (c: Command | undefined) => {
    if (!c) return
    close()
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify([c.id, ...recent().filter((x) => x !== c.id)].slice(0, 8)))
    } catch {
      /* ignore */
    }
    c.run()
  }

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation()
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => Math.min(items.length - 1, a + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      run(items[active])
    } else if (e.key === 'Escape') {
      close()
    }
  }

  return (
    <div className="dlg-backdrop cmdk-backdrop" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Command palette" onKeyDown={onKey}>
        <div className="cmdk-input">
          <Search size={15} />
          <input
            autoFocus
            placeholder="Search actions, tools and pages…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            role="combobox"
            aria-expanded="true"
            aria-controls="cmdk-list"
            aria-activedescendant={items[active] ? `cmdk-${items[active].id}` : undefined}
          />
          <kbd className="kbd">Esc</kbd>
        </div>
        <div className="cmdk-list" id="cmdk-list" role="listbox" ref={list}>
          {!q.trim() && <div className="cmdk-head">Recent and suggested</div>}
          {items.map((c, i) => (
            <div
              key={c.id}
              id={`cmdk-${c.id}`}
              data-i={i}
              role="option"
              aria-selected={i === active}
              className="cmdk-item"
              onMouseMove={() => setActive(i)}
              onClick={() => run(c)}
            >
              <span className="cmdk-group">{c.group}</span>
              <span className="cmdk-label">{c.label}</span>
              {c.keys && <kbd className="kbd">{c.keys}</kbd>}
            </div>
          ))}
          {!items.length && <div className="empty">No action matches “{q}”.</div>}
        </div>
      </div>
    </div>
  )
}
