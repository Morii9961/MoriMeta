// SPDX-License-Identifier: GPL-3.0-or-later
// Library left column (direction 06): two tabbed panel groups. Top: Sources (the folders of this
// Session) and Smart filters. Bottom: Filters, a tree of facets (triangle, checkbox, count in
// brackets; OR within a group, AND across groups; amber counts = attention).

import { useMemo, useState } from 'react'
import { useApp } from '../../state/store'
import { useT, type T } from '../../i18n'
import { FACET_GROUPS, facetGroups } from './data'
import { useItems } from './hooks'
import { conditionText } from './Conditions'
import { DockGroup } from '../../app/Dock'

function facetLabel(t: T, group: string, value: string): string {
  if (value === '') return t('facet.none')
  if (group === 'writes_to') {
    const k = `writes.${value}` as const
    return t(k as Parameters<T>[0])
  }
  if (group === 'gps' || group === 'copyright' || group === 'creator') {
    return value === 'present' ? t('facet.present') : t('facet.empty')
  }
  if (group === 'attention') {
    return t(`facet.att_${value}` as Parameters<T>[0])
  }
  return value
}

function useFolders() {
  const assets = useApp((s) => s.assets)
  return useMemo(() => {
    const m = new Map<string, number>()
    for (const a of assets) m.set(a.folder, (m.get(a.folder) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [assets])
}

function SourcesPanel() {
  const t = useT()
  const folders = useFolders()
  return (
    <div className="pane-scroll">
      {folders.length === 0 && <div className="side-empty muted">{t('sidebar.no_folders')}</div>}
      {folders.map(([folder, n]) => (
        <div key={folder} className="source-row" title={folder}>
          <span className="ellipsis">{folder.split(/[\\/]/).pop() || folder}</span>
          <span className="mono secondary count">({n.toLocaleString()})</span>
        </div>
      ))}
    </div>
  )
}

function SmartPanel() {
  const t = useT()
  const smart = useApp((s) => s.smartFilters)
  const conditions = useApp((s) => s.conditions)
  const setConditions = useApp((s) => s.setConditions)
  const deleteSmart = useApp((s) => s.deleteSmartFilter)
  return (
    <div className="pane-scroll">
      {smart.length === 0 && <div className="side-empty muted">{t('sidebar.no_smart')}</div>}
      {smart.map((f) => {
        const on = JSON.stringify(f.value) === JSON.stringify(conditions)
        return (
          <div key={f.name} className={`smart-row${on ? ' on' : ''}`} title={f.value.map((c) => conditionText(t, c)).join(' · ')}>
            <button className="smart-name ellipsis" aria-pressed={on} onClick={() => setConditions(on ? [] : f.value)}>
              {on ? '● ' : ''}
              {f.name}
            </button>
            <button className="btn plain tiny" aria-label={t('sidebar.smart_delete', { name: f.name })} onClick={() => deleteSmart(f.name)}>
              ×
            </button>
          </div>
        )
      })}
    </div>
  )
}

function FacetsPanel() {
  const t = useT()
  const items = useItems()
  const facets = useApp((s) => s.facets)
  const toggleFacet = useApp((s) => s.toggleFacet)
  const clearFacets = useApp((s) => s.clearFacets)
  const assets = useApp((s) => s.assets)
  const groups = useMemo(() => facetGroups(items), [items])
  // groups the user opened (false) or closed (true); by default the first three, "attention" and any group with a value on are open
  const [folded, setFolded] = useState<Record<string, boolean>>({})
  return (
    <div className="pane-scroll">
      {assets.length === 0 && <div className="side-empty muted">{t('sidebar.no_facets')}</div>}
      {assets.length > 0 &&
        groups
          .filter((g) => g.counts.size > 0)
          .map((g, gi) => {
            const meta = FACET_GROUPS.find((x) => x.key === g.key)!
            const active = facets[g.key]
            const nOn = active?.size ?? 0
            const open = !(folded[g.key] ?? !(gi < 3 || g.key === 'attention' || nOn > 0))
            const values = [...g.counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)
            return (
              <div key={g.key} className="side-group">
                <div className="side-group-header">
                  <button
                    className="tree-toggle"
                    aria-expanded={open}
                    aria-label={t('facet.toggle', { name: t(meta.label) })}
                    onClick={() => setFolded({ ...folded, [g.key]: open })}
                  >
                    <span className="tree-tri" aria-hidden="true">
                      {open ? '▾' : '▸'}
                    </span>
                    <span className="section-label">{t(meta.label)}</span>
                  </button>
                  {nOn > 0 ? (
                    <button className="link side-clear" onClick={() => clearFacets(g.key)}>
                      {t('sidebar.clear')}
                    </button>
                  ) : null}
                </div>
                {open &&
                  values.map(([value, n]) => {
                    const id = `facet-${g.key}-${value}`
                    const attention = g.key === 'attention'
                    return (
                      <label key={value} className="facet-row" htmlFor={id} title={value}>
                        <input id={id} type="checkbox" className="checkbox" checked={!!active?.has(value)} onChange={() => toggleFacet(g.key, value)} />
                        <span className={`ellipsis${value === '' ? ' secondary' : ''}`}>{facetLabel(t, g.key, value)}</span>
                        <span className={`mono count${attention ? ' glyph-warn' : ' secondary'}`}>({n.toLocaleString()})</span>
                      </label>
                    )
                  })}
              </div>
            )
          })}
    </div>
  )
}

export function Sidebar() {
  const t = useT()
  const facets = useApp((s) => s.facets)
  const smart = useApp((s) => s.smartFilters)
  const on = Object.values(facets).reduce((n, v) => n + v.size, 0)
  return (
    <nav className="dock-col left" aria-label={t('sidebar.label')}>
      <DockGroup
        label={t('sidebar.sources')}
        grow={3}
        tabs={[
          { id: 'sources', label: t('sidebar.sources'), content: <SourcesPanel /> },
          {
            id: 'smart',
            label: t('sidebar.smart'),
            badge: smart.length > 0 ? { text: String(smart.length), title: t('sidebar.smart') } : undefined,
            content: <SmartPanel />,
          },
        ]}
      />
      <DockGroup
        label={t('panel.filters')}
        grow={7}
        tabs={[
          {
            id: 'filters',
            label: t('panel.filters'),
            badge: on > 0 ? { text: t('panel.filters_on', { n: on }) } : undefined,
            content: <FacetsPanel />,
          },
        ]}
      />
    </nav>
  )
}
