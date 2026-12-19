// SPDX-License-Identifier: GPL-3.0-or-later
// Column chooser (SCREEN_SPEC 1#columns): the shown columns in order (hide, move), then every
// column that can be added: the built-in EXIF catalog by group, and any tag of the focused file
// as a custom column (or a tag typed by name). Layouts are a per-viewer convenience kept in this
// browser storage. Widths are set by dragging a header edge, not here.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../../state/store'
import { useT, type MessageKey } from '../../i18n'
import { api } from '../../ipc'
import { COLUMNS, CUSTOM_PREFIX, columnLabel, type ColumnGroup } from './data'
import { DEFAULT_LAYOUT, addTagColumn, load, moveColumn, normalizeLayout, removeColumn, save, type Layout, type Saved } from './layout'

const SAVED_KEY = 'mm.layouts'

const GROUPS: [ColumnGroup, MessageKey][] = [
  ['time', 'cols.group_time'],
  ['camera', 'cols.group_camera'],
  ['exposure', 'cols.group_exposure'],
  ['image', 'cols.group_image'],
  ['description', 'cols.group_description'],
  ['rights', 'cols.group_rights'],
  ['location', 'cols.group_location'],
  ['file', 'cols.group_file'],
  ['status', 'cols.group_status'],
]

const CATALOG_TAGS = new Set(COLUMNS.flatMap((c) => (c.tags ? [c.tags[0]] : [])))

/** Tags of the focused file that make no sense as a column (paths, binary data, structure). */
const SKIP_GROUPS = ['System:Directory', 'System:FileName', 'ExifTool:', 'File:CurrentIPTCDigest']

export function ColumnChooser({ onClose }: { onClose: () => void }) {
  const t = useT()
  const layout = useApp((s) => s.layout)
  const setLayout = useApp((s) => s.setLayout)
  const focus = useApp((s) => s.focus)
  const [saved, setSaved] = useState<Saved<Layout>[]>(() => load<Saved<Layout>[]>(SAVED_KEY, []).filter((s) => s && typeof s.name === 'string'))
  const [name, setName] = useState('')
  const [query, setQuery] = useState('')
  const [fileTags, setFileTags] = useState<[string, string][] | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('input, button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !(e.target as HTMLElement).closest('.columns-button')) onClose()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('mousedown', onDown)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('mousedown', onDown)
    }
  }, [onClose])

  // every tag of the focused file, to pick any of them as a column
  useEffect(() => {
    if (focus === null) {
      setFileTags(null)
      return
    }
    let live = true
    api
      .assetDetail(focus)
      .then((d) => {
        if (!live) return
        const all = { ...d.tags, ...(d.sidecar_tags ?? {}) }
        setFileTags(
          Object.entries(all)
            .filter(([k, v]) => !SKIP_GROUPS.some((g) => k.startsWith(g)) && !String(v).startsWith('(Binary data'))
            .sort((a, b) => a[0].localeCompare(b[0])),
        )
      })
      .catch(() => live && setFileTags(null))
    return () => {
      live = false
    }
  }, [focus])

  const keep = (next: Saved<Layout>[]) => {
    setSaved(next)
    save(SAVED_KEY, next)
  }
  const show = (key: string) => setLayout({ ...layout, hidden: layout.hidden.filter((k) => k !== key) })
  const hide = (key: string) =>
    setLayout(key.startsWith(CUSTOM_PREFIX) ? removeColumn(layout, key) : { ...layout, hidden: [...layout.hidden, key] })

  const shown = layout.order.filter((k) => !layout.hidden.includes(k))
  const q = query.trim().toLowerCase()
  const hit = (...texts: (string | undefined)[]) => !q || texts.some((x) => x?.toLowerCase().includes(q))
  const addable = COLUMNS.filter((c) => layout.hidden.includes(c.key) && hit(columnLabel(t, c.key), c.key, ...(c.tags ?? [])))
  const shownTags = useMemo(() => new Set(shown.flatMap((k) => (k.startsWith(CUSTOM_PREFIX) ? [k.slice(CUSTOM_PREFIX.length)] : []))), [shown])
  // a tag a built-in column reads first is offered there, under its own name
  const tagHits = (fileTags ?? []).filter(([k, v]) => !shownTags.has(k) && !CATALOG_TAGS.has(k) && hit(k, String(v)))
  // a tag typed by name ("ExifIFD:ISO", or a bare "ISO"), when it is not already a column
  const typed = query.trim()
  const canAddTyped = /^[A-Za-z][\w-]*(:[\w-]+)?$/.test(typed) && !shownTags.has(typed)

  return (
    <div className="popover column-chooser" ref={ref} role="dialog" aria-label={t('cols.title')}>
      <div className="popover-row">
        <span className="popover-title">{t('cols.title')}</span>
        <span className="spacer" />
        <button className="btn small plain" onClick={() => setLayout(normalizeLayout(DEFAULT_LAYOUT))}>
          {t('cols.reset')}
        </button>
      </div>

      <div className="chooser-panes">
        <section className="chooser-pane">
          <div className="section-label">{t('cols.shown', { n: shown.length })}</div>
          <ul className="col-list">
            {shown.map((key, i) => {
              const locked = key === 'name'
              const label = columnLabel(t, key)
              const custom = key.startsWith(CUSTOM_PREFIX)
              return (
                <li key={key} className="col-item">
                  <label title={custom ? key.slice(CUSTOM_PREFIX.length) : undefined}>
                    <input type="checkbox" className="checkbox" checked disabled={locked} onChange={() => hide(key)} />
                    <span className={`ellipsis${custom ? ' mono' : ''}`}>{label}</span>
                    {locked && <span className="tag">{t('cols.locked')}</span>}
                    {custom && <span className="tag">{t('cols.custom')}</span>}
                  </label>
                  <button className="btn plain tiny" disabled={locked || i <= 1} aria-label={t('cols.move_left', { name: label })} onClick={() => setLayout(moveColumn(layout, key, -1))}>
                    ↑
                  </button>
                  <button className="btn plain tiny" disabled={locked || i === shown.length - 1} aria-label={t('cols.move_right', { name: label })} onClick={() => setLayout(moveColumn(layout, key, 1))}>
                    ↓
                  </button>
                </li>
              )
            })}
          </ul>
          <p className="note">{t('cols.resize_hint')}</p>

          <div className="section-label">{t('cols.saved')}</div>
          {saved.length === 0 && <p className="note">{t('cols.none_saved')}</p>}
          {saved.map((s) => (
            <div key={s.name} className="popover-row saved-row">
              <span className="ellipsis">{s.name}</span>
              <button className="btn small" onClick={() => setLayout(normalizeLayout(s.value))}>
                {t('cols.use')}
              </button>
              <button className="btn small plain" aria-label={t('cols.delete', { name: s.name })} onClick={() => keep(saved.filter((x) => x.name !== s.name))}>
                ×
              </button>
            </div>
          ))}
          <form
            className="popover-row"
            onSubmit={(e) => {
              e.preventDefault()
              const n = name.trim()
              if (!n) return
              keep([...saved.filter((x) => x.name !== n), { name: n, value: layout }])
              setName('')
            }}
          >
            <input className="input ui" value={name} maxLength={40} placeholder={t('cols.name')} aria-label={t('cols.name')} onChange={(e) => setName(e.target.value)} />
            <button className="btn small" type="submit" disabled={!name.trim()}>
              {t('cols.save')}
            </button>
          </form>
        </section>
        <section className="chooser-pane">
          <div className="section-label">{t('cols.add')}</div>
          <input
            className="input ui"
            value={query}
            placeholder={t('cols.search')}
            aria-label={t('cols.search')}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && canAddTyped) {
                setLayout(addTagColumn(layout, typed))
                setQuery('')
              }
            }}
          />
          <div className="col-add">
            {GROUPS.map(([group, label]) => {
              const cols = addable.filter((c) => c.group === group)
              if (!cols.length) return null
              return (
                <div key={group} className="col-add-group">
                  <div className="col-add-head secondary">{t(label)}</div>
                  {cols.map((c) => (
                    <button key={c.key} className="col-add-item" title={c.tags?.join(' · ')} onClick={() => show(c.key)}>
                      <span className="col-add-plus">+</span>
                      <span className="ellipsis">{columnLabel(t, c.key)}</span>
                    </button>
                  ))}
                </div>
              )
            })}
            {fileTags && tagHits.length > 0 && (
              <div className="col-add-group">
                <div className="col-add-head secondary">{t('cols.file_tags', { n: tagHits.length })}</div>
                {tagHits.slice(0, q ? 200 : 60).map(([k, v]) => (
                  <button key={k} className="col-add-item tag-item" title={`${k}\n${v}`} onClick={() => setLayout(addTagColumn(layout, k))}>
                    <span className="col-add-plus">+</span>
                    <span className="ellipsis mono">{k}</span>
                    <span className="ellipsis mono faint">{String(v)}</span>
                  </button>
                ))}
                {!q && tagHits.length > 60 && <p className="note">{t('cols.file_tags_more', { n: tagHits.length - 60 })}</p>}
              </div>
            )}
            {focus === null && <p className="note">{t('cols.file_tags_hint')}</p>}
            {canAddTyped && (
              <button
                className="col-add-item"
                onClick={() => {
                  setLayout(addTagColumn(layout, typed))
                  setQuery('')
                }}
              >
                <span className="col-add-plus">+</span>
                <span className="ellipsis">{t('cols.add_typed', { tag: typed })}</span>
              </button>
            )}
            {q && addable.length === 0 && tagHits.length === 0 && !canAddTyped && <p className="note">{t('cols.no_match')}</p>}
          </div>
        </section>
      </div>
    </div>
  )
}
