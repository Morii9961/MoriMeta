// SPDX-License-Identifier: GPL-3.0-or-later
// Development-only: puts the UI into a known state from the dev URL so screens can be captured the
// same way in every design direction. Loaded by main.tsx only under import.meta.env.DEV, together
// with the mock backend's scenes (ipc/mockScenes.ts). It uses the same store and actions as the
// UI; nothing here is part of a production build.
//
//   ?lang=zh                    interface language
//   ?files=5000&view=library    one file selected: the Library with the file Inspector
//   ?files=5000&view=batch      312 files selected: the batch panel
//   ?files=5000&view=preview    every file, Set Creator + Set Copyright + Remove GPS, in Preview
//   ?view=history               the History module

import { useApp } from '../state/store'
import { openPreview } from '../app/actions'

const query = new URLSearchParams(window.location.search)
const lang = query.get('lang')
if (lang === 'zh' || lang === 'en') useApp.getState().setLang(lang)

const view = query.get('view')

function run(v: string) {
  const s = useApp.getState()
  const ids = s.assets.map((a) => a.id)
  switch (v) {
    case 'library': {
      // a JPEG whose Creator sources disagree, so the Inspector shows a conflict
      const id = ids.includes(22) ? 22 : ids[0]
      s.select([id], id, id)
      break
    }
    case 'batch':
      s.select(ids.slice(0, 312), ids[0], ids[0])
      break
    case 'preview':
      s.select(ids, ids[0], ids[0])
      s.stageEdit({
        creator: { op: 'set', values: ['Morii'] },
        copyright: { op: 'set', value: '© {year} Morii' },
        gps: { op: 'remove' },
      })
      void openPreview()
      break
  }
}

if (view === 'history') useApp.getState().setModule('history')
else if (view) {
  const unsubscribe = useApp.subscribe((s) => {
    if (!s.info || s.assets.length === 0 || s.scan.running || s.rows.size < s.assets.length) return
    unsubscribe()
    run(view)
  })
}
