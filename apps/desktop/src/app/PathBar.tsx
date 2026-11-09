// SPDX-License-Identifier: GPL-3.0-or-later
// Path bar (26 px, direction 06): the folder this Session was read from as a breadcrumb, with the
// table's sort on the right. The crumbs are text, not links (no new navigation); with files from
// several folders it shows the shared parent and "N folders". It sets the same sort the column
// headers set.

import { useMemo } from 'react'
import { useApp } from '../state/store'
import { useT } from '../i18n'
import { columnLabel } from '../features/library/data'

function commonParts(folders: string[]): string[] {
  if (folders.length === 0) return []
  const split = folders.map((f) => f.split(/[\/]/).filter(Boolean))
  const first = split[0]
  let n = first.length
  for (const s of split) {
    let i = 0
    while (i < n && i < s.length && s[i] === first[i]) i++
    n = i
  }
  return first.slice(0, n)
}

export function PathBar() {
  const t = useT()
  const assets = useApp((s) => s.assets)
  const sort = useApp((s) => s.sort)
  const setSort = useApp((s) => s.setSort)
  // the shown columns, in table order (the catalog is too long for a menu)
  const layout = useApp((s) => s.layout)
  // the parent folder of each file, from its path
  const folders = useMemo(() => [...new Set(assets.map((a) => a.path.replace(/[\\/][^\\/]*$/, '')))], [assets])
  const parts = useMemo(() => commonParts(folders), [folders])
  // keep the last four segments of a long path
  const shown = parts.length > 4 ? ['…', ...parts.slice(-4)] : parts
  const key = sort[0]?.key ?? 'name'
  const dir = sort[0]?.dir ?? 1
  return (
    <div className="pathbar" role="navigation" aria-label={t('path.label')}>
      <div className="crumbs" title={folders.length === 1 ? folders[0] : undefined}>
        {assets.length === 0 && <span className="crumb">{t('path.empty')}</span>}
        {shown.map((p, i) => (
          <span key={i} style={{ display: 'contents' }}>
            {i > 0 && <span className="crumb-sep">›</span>}
            <span className={`crumb${i === shown.length - 1 && folders.length === 1 ? ' last' : ''}`}>{p}</span>
          </span>
        ))}
        {folders.length > 1 && (
          <>
            {shown.length > 0 && <span className="crumb-sep">›</span>}
            <span className="crumb last">{t('path.folders', { n: folders.length })}</span>
          </>
        )}
      </div>
      {assets.length > 0 && (
        <div className="pathbar-sort">
          <label htmlFor="path-sort">{t('path.sort')}</label>
          <select id="path-sort" className="input" value={key} onChange={(e) => setSort([{ key: e.target.value, dir }])}>
            {[...layout.order.filter((k) => !layout.hidden.includes(k) && k !== 'flags'), ...(layout.hidden.includes(key) ? [key] : [])].map((k) => (
              <option key={k} value={k}>
                {columnLabel(t, k)}
              </option>
            ))}
          </select>
          <button className="btn" aria-label={t('path.sort_dir')} title={t('path.sort_dir')} onClick={() => setSort([{ key, dir: (dir * -1) as 1 | -1 }])}>
            {dir === 1 ? '▲' : '▼'}
          </button>
        </div>
      )}
    </div>
  )
}
