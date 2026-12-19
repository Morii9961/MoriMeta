// SPDX-License-Identifier: GPL-3.0-or-later
// A panel group (direction 06): a 24 px title row of text tabs, the current one in the primary text
// colour with a 1 px line under it. A tab can carry a short count ("! 3", "↺ 12"), so something
// behind another tab is still counted on its tab (never silent). The tab can be controlled by the
// caller (`value` / `onValue`) or kept here.

import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'

export interface DockTab {
  id: string
  label: string
  /** A count shown on the tab: symbol + number, tinted by tone. */
  badge?: { text: string; tone?: 'warn' | 'error' | 'ok'; title?: string }
  content: ReactNode
}

export function DockGroup({
  tabs,
  grow = 1,
  label,
  value,
  onValue,
}: {
  tabs: DockTab[]
  grow?: number
  label: string
  value?: string
  onValue?: (id: string) => void
}) {
  const uid = useId()
  const [own, setOwn] = useState(tabs[0].id)
  const current = value ?? own
  const active = tabs.find((x) => x.id === current) ?? tabs[0]
  const choose = (id: string) => {
    setOwn(id)
    onValue?.(id)
  }

  const onKey = (e: KeyboardEvent) => {
    const at = tabs.findIndex((x) => x.id === active.id)
    let to = -1
    if (e.key === 'ArrowRight') to = (at + 1) % tabs.length
    else if (e.key === 'ArrowLeft') to = (at - 1 + tabs.length) % tabs.length
    else if (e.key === 'Home') to = 0
    else if (e.key === 'End') to = tabs.length - 1
    if (to < 0) return
    e.preventDefault()
    choose(tabs[to].id)
    document.getElementById(`${uid}-${tabs[to].id}`)?.focus()
  }

  return (
    <section className="dock-group" style={{ ['--grow' as string]: grow }} aria-label={label}>
      <div className="dock-tabs" role="tablist" aria-label={label} onKeyDown={onKey}>
        {tabs.map((x) => {
          const on = x.id === active.id
          return (
            <button
              key={x.id}
              id={`${uid}-${x.id}`}
              role="tab"
              className="dock-tab"
              aria-selected={on}
              aria-controls={`${uid}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => choose(x.id)}
            >
              {x.label}
              {x.badge && (
                <span className={`dock-badge${x.badge.tone ? ` ${x.badge.tone}` : ''}`} title={x.badge.title}>
                  {x.badge.text}
                </span>
              )}
            </button>
          )
        })}
      </div>
      <div className="dock-body" role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-${active.id}`}>
        {active.content}
      </div>
    </section>
  )
}
