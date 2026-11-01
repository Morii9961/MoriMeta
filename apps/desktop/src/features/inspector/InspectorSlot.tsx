// SPDX-License-Identifier: GPL-3.0-or-later
// The right column (direction 06), one tabbed group: Inspector (one file, the batch panel for
// several, a hint for none), Tags (the raw tags of one file) and Session (where edits are written,
// Needs attention, recent operations). With nothing selected the Session tab is in front until
// another is chosen. The capture-time tools (SCREEN_SPEC §4) still replace the column.

import { useState } from 'react'
import { useApp } from '../../state/store'
import { useT } from '../../i18n'
import { DockGroup } from '../../app/Dock'
import { useDock } from '../../app/dockState'
import { SessionSummary, attentionSummary, useSessionAttention } from './SessionSummary'
import { FileInspector } from './FileInspector'
import { BatchPanel } from './BatchPanel'
import { TimeTools } from './TimeTools'
import './inspector.css'

export function InspectorSlot() {
  const t = useT()
  const selection = useApp((s) => s.selection)
  const timeToolsOpen = useApp((s) => s.timeToolsOpen)
  const att = useDock((w) => w.attention)
  const [chosen, setChosen] = useState<string | null>(null)
  useSessionAttention()
  if (timeToolsOpen && selection.size > 0) {
    return (
      <aside className="pane-inspector wide">
        <TimeTools />
      </aside>
    )
  }
  const one = selection.size === 1 ? [...selection][0] : null
  const sum = attentionSummary(att)
  const current = chosen ?? (selection.size === 0 ? 'session' : 'inspect')
  return (
    <aside className="dock-col right" aria-label={t('insp.dock')}>
      <DockGroup
        label={t('insp.dock')}
        value={current}
        onValue={setChosen}
        tabs={[
          {
            id: 'inspect',
            label: t('panel.inspect'),
            content:
              selection.size === 0 ? (
                <p className="note dock-empty">{t('insp.pick_hint')}</p>
              ) : one !== null ? (
                <FileInspector id={one} />
              ) : (
                <BatchPanel />
              ),
          },
          {
            id: 'tags',
            label: t('panel.tags'),
            content: one !== null ? <FileInspector id={one} mode="tags" /> : <p className="note dock-empty">{t('insp.tags_pick_one')}</p>,
          },
          {
            id: 'session',
            label: t('summary.title'),
            badge: sum.n > 0 ? { text: `${sum.error ? '×' : '!'} ${sum.n}`, tone: sum.error ? 'error' : 'warn', title: t('summary.attention') } : undefined,
            content: <SessionSummary />,
          },
        ]}
      />
    </aside>
  )
}
