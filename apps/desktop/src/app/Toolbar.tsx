// SPDX-License-Identifier: GPL-3.0-or-later
// App bar (34 px, direction 06): actions with 16 px icons on the left, the views as plain text tabs
// in the middle (2 px line under the current one), search and the Preview button on the right.

import { useRef } from 'react'
import { useApp, stagedCount, isLocked, type Module } from '../state/store'
import { useT, type MessageKey } from '../i18n'
import { Icon } from './icons'
import { addFiles, addFolder, openPreview, previewBlocker } from './actions'

const MODULES: { key: Module; label: MessageKey }[] = [
  { key: 'library', label: 'module.library' },
  { key: 'presets', label: 'module.presets' },
  { key: 'rules', label: 'module.rules' },
  { key: 'history', label: 'module.history' },
]

export function Toolbar() {
  const t = useT()
  const module = useApp((s) => s.module)
  const settingsOpen = useApp((s) => s.settingsOpen)
  const setModule = useApp((s) => s.setModule)
  const stage = useApp((s) => s.stage)
  const staged = useApp((s) => s.staged)
  const selection = useApp((s) => s.selection)
  const search = useApp((s) => s.search)
  const setSearch = useApp((s) => s.setSearch)
  const setTimeToolsOpen = useApp((s) => s.setTimeToolsOpen)
  const addRef = useRef<HTMLDetailsElement>(null)
  const locked = isLocked(stage) || stage.kind !== 'library'
  const n = stagedCount(staged)
  const blocker = previewBlocker()
  void selection // the Preview button reflects the selection too

  // what fills the window when it is not one of the four modules
  const current: MessageKey | null = settingsOpen
    ? 'menu.settings'
    : stage.kind === 'preview'
      ? 'toolbar.preview'
      : stage.kind === 'applying' || stage.kind === 'done'
        ? 'toolbar.operation'
        : stage.kind === 'clean'
          ? 'toolbar.clean_view'
          : null
  return (
    <div className="toolbar" role="toolbar">
      <div className="toolbar-left">
        <details className="dropdown" ref={addRef}>
          <summary className={`btn plain${locked ? ' disabled' : ''}`} aria-disabled={locked}>
            <Icon name="add" />
            {t('toolbar.add')} ▾
          </summary>
          {!locked && (
            <div className="menu-popup" role="menu">
              <button role="menuitem" onClick={() => { addRef.current?.removeAttribute('open'); addFiles() }}>
                <span className="menu-check" />
                <span className="menu-label">{t('menu.add_files')}</span>
                <span className="menu-keys mono">Ctrl O</span>
              </button>
              <button role="menuitem" onClick={() => { addRef.current?.removeAttribute('open'); addFolder() }}>
                <span className="menu-check" />
                <span className="menu-label">{t('menu.add_folder')}</span>
                <span className="menu-keys mono">Ctrl ⇧ O</span>
              </button>
            </div>
          )}
        </details>
        <button className="btn plain" disabled={locked || selection.size === 0} title={t('toolbar.time_tools')} aria-label={t('toolbar.time_tools')} onClick={() => setTimeToolsOpen(true)}>
          <Icon name="time" />
          <span className="btn-label narrow-hide">{t('toolbar.time_tools')}</span>
        </button>
        <button className="btn plain" disabled={locked} onClick={() => setModule('presets')}>
          <Icon name="preset" />
          {t('toolbar.apply_preset')} ▾
        </button>
        <button
          className="btn plain"
          disabled={locked || selection.size === 0}
          aria-label={t('toolbar.clean_export')}
          title={selection.size === 0 ? t('preview.need_selection') : t('toolbar.clean_export_tip')}
          onClick={() => useApp.getState().setStage({ kind: 'clean' })}
        >
          <Icon name="export" />
          <span className="btn-label narrow-hide">{t('toolbar.clean_export')}</span>
        </button>
      </div>
      <div className="view-tabs" role="tablist" aria-label={t('module.label')}>
        {current && (
          <span role="tab" aria-selected="true" className="view-tab">
            {t(current)}
          </span>
        )}
        {MODULES.map((m) => (
          <button
            key={m.key}
            role="tab"
            className="view-tab"
            aria-selected={!current && module === m.key}
            disabled={isLocked(stage)}
            onClick={() => setModule(m.key)}
          >
            {t(m.label)}
          </button>
        ))}
      </div>
      <div className="toolbar-right">
        <input
          className="input ui toolbar-search"
          type="search"
          placeholder={t('toolbar.search')}
          value={search}
          disabled={module !== 'library' || settingsOpen}
          onChange={(e) => setSearch(e.target.value)}
          aria-label={t('toolbar.search')}
          id="global-search"
        />
        <button
          className={`btn${n > 0 && !blocker && !locked ? ' accent' : ''}`}
          disabled={!!blocker || locked}
          title={blocker ?? undefined}
          onClick={() => openPreview()}
        >
          {t('toolbar.preview')}
          {n > 0 && <span className="mono">· {n}</span>}
          <span className="mono secondary">Ctrl ↵</span>
        </button>
      </div>
    </div>
  )
}
