// SPDX-License-Identifier: GPL-3.0-or-later
// Preview / Diff (SCREEN_SPEC §7), direction 06: left column [Changes | Edits] over [Write targets |
// Excluded] | summary line + DiffTable (By file / By change) | one group [Checks | File detail];
// action bar with the review checklist and Apply. Every exclusion makes a new Plan version.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, errorText } from '../../ipc'
import type { PlanEntry, PlanView, Preflight } from '../../ipc/types'
import { useApp } from '../../state/store'
import { useT, useBT, fieldLabel, type MessageKey } from '../../i18n'
import { apply, backToEdit, discardPlan, planAgain } from '../../app/actions'
import { counts, GLYPH, GLYPH_CLASS, KINDS, kindsOf, REVIEW, type Kind } from './model'
import { DiffTable } from './DiffTable'
import { ConfirmApply } from './ConfirmApply'
import { DockGroup, type DockTab } from '../../app/Dock'
import './preview.css'

const KIND_LABEL: Record<Kind, MessageKey> = {
  add: 'kind.add',
  modify: 'kind.modify',
  remove: 'kind.remove',
  warning: 'kind.warning',
  unsupported: 'kind.unsupported',
  no_change: 'kind.no_change',
  excluded: 'kind.excluded',
}

export function PreviewView() {
  const t = useT()
  const stage = useApp((s) => s.stage)
  const setStage = useApp((s) => s.setStage)
  const notify = useApp((s) => s.notify)
  const plan = stage.kind === 'preview' ? stage.plan : null
  const [entries, setEntries] = useState<PlanEntry[] | null>(null)
  const [filter, setFilter] = useState<Kind | 'all'>('all')
  const [view, setView] = useState<'file' | 'change'>('file')
  const [reviewed, setReviewed] = useState<Set<Kind>>(new Set())
  const [focus, setFocus] = useState<number | null>(null)
  const [pane, setPane] = useState<'checks' | 'detail'>('checks')
  const [preflight, setPreflight] = useState<Preflight | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)

  // every page of this version (5,000 entries are 25 pages)
  useEffect(() => {
    if (!plan) return
    let alive = true
    ;(async () => {
      const all: PlanEntry[] = []
      for (let page = 0; ; page++) {
        const p = await api.planPage(plan.id, plan.version, 'all', page)
        all.push(...p.entries)
        if (all.length >= p.matching || p.entries.length === 0) break
      }
      if (alive) setEntries(all)
    })().catch((e) => notify('error', errorText(e)))
    api
      .planPreflight(plan.id, plan.version)
      .then((p) => alive && setPreflight(p))
      .catch((e) => notify('error', errorText(e)))
    return () => {
      alive = false
    }
  }, [plan?.id, plan?.version, notify, plan])

  useEffect(() => {
    if (!plan) return
    const again = () =>
      api
        .planPreflight(plan.id, plan.version)
        .then(setPreflight)
        .catch(() => {})
    const timer = window.setInterval(again, 15000)
    window.addEventListener('focus', again)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', again)
    }
  }, [plan?.id, plan?.version, plan])

  const replace = useCallback(
    (next: PlanView) => {
      if (stage.kind === 'preview') setStage({ ...stage, plan: next })
    },
    [stage, setStage],
  )

  const run = useCallback(
    async (f: () => Promise<PlanView>) => {
      if (busy) return
      setBusy(true)
      try {
        replace(await f())
      } catch (e) {
        notify('error', errorText(e))
      } finally {
        setBusy(false)
      }
    },
    [busy, replace, notify],
  )

  const c = useMemo(() => (entries ? counts(entries) : null), [entries])
  const shown = useMemo(() => {
    if (!entries) return []
    if (filter === 'all') return entries
    return entries.filter((e) => kindsOf(e).has(filter))
  }, [entries, filter])

  if (!plan) return null
  const needReview = REVIEW.filter((k) => (c?.[k] ?? 0) > 0)
  const unreviewed = needReview.filter((k) => !reviewed.has(k))
  // an undo Plan restores files: its entries carry no field changes
  const writable = plan.summary.ready > 0 && (plan.kind === 'undo' || plan.summary.changes > 0)
  const pfOk = preflight?.ok ?? false
  let blocked: string | null = null
  if (!entries || !preflight) blocked = t('preview.checking')
  else if (!writable) blocked = t('preview.nothing_to_write')
  else if (!pfOk) blocked = preflight.backup ? t('preview.blocked_backup') : preflight.rescan.length ? t('preview.blocked_rescan') : t('preview.blocked_checks')
  else if (unreviewed.length) blocked = t('preview.review_first', { what: unreviewed.map((k) => t(KIND_LABEL[k])).join(', ') })
  const canApply = blocked === null && !busy
  const highRisk = plan.kind === 'undo' || plan.required_acks.length > 0

  const onFilter = (k: Kind | 'all') => {
    setFilter(k)
    if (k !== 'all') setReviewed((r) => new Set([...r, k]))
  }

  const doApply = () => {
    if (!canApply) return
    if (highRisk) setConfirming(true)
    else apply(plan, [])
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (confirming || (e.target as HTMLElement).tagName === 'INPUT') return
    if (e.key === 'Escape') {
      e.preventDefault()
      backToEdit()
    } else if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault()
      doApply()
    } else if (e.key === 'v' || e.key === 'V') {
      setView((v) => (v === 'file' ? 'change' : 'file'))
    } else if (e.key === '0') onFilter('all')
    else if (/^[1-7]$/.test(e.key)) onFilter(KINDS[Number(e.key) - 1])
  }

  const focusedEntry = entries?.find((e) => e.seq === focus) ?? null
  const fieldCount = new Map(plan.field_counts)

  const sideKv = (rows: [string, number][]) => (
    <div className="kv side-kv">
      {rows.map(([k, n]) => (
        <span key={k} style={{ display: 'contents' }}>
          <span>{k}</span>
          <span className="mono">{n.toLocaleString()}</span>
        </span>
      ))}
    </div>
  )
  const offEdits = plan.excluded_fields.length
  const changesTab: DockTab = {
    id: 'changes',
    label: t('panel.changes'),
    content: (
      <div className="pane-scroll">
        <div className="side-group">
          <div className="side-group-header">
            <span className="section-label">{t('preview.show_changes')}</span>
            {filter !== 'all' ? (
              <button className="link side-clear" onClick={() => onFilter('all')}>
                {t('preview.all')}
              </button>
            ) : null}
          </div>
          {KINDS.map((k, i) => {
            const n = c?.[k] ?? 0
            const review = REVIEW.includes(k) && n > 0
            return (
              <button key={k} className={`kind-row${filter === k ? ' on' : ''}`} onClick={() => onFilter(filter === k ? 'all' : k)} disabled={n === 0} title={`${i + 1}`}>
                <span className={`kind-glyph mono ${GLYPH_CLASS[k]}`}>{GLYPH[k]}</span>
                <span>{t(KIND_LABEL[k])}</span>
                <span className="mono secondary">{n.toLocaleString()}</span>
                <span
                  className={`review-mark${review ? (reviewed.has(k) ? ' done' : '') : ' none'}`}
                  title={review ? t(reviewed.has(k) ? 'preview.reviewed' : 'preview.not_reviewed') : undefined}
                >
                  {review ? (reviewed.has(k) ? '✓' : '○') : ''}
                </span>
              </button>
            )
          })}
        </div>
      </div>
    ),
  }
  const editsTab: DockTab = {
    id: 'edits',
    label: t('panel.edits'),
    badge: offEdits > 0 ? { text: t('panel.n_off', { n: offEdits }), tone: 'warn', title: t('preview.edits_in_plan') } : undefined,
    content: (
      <div className="pane-scroll">
        <div className="side-group">
          <div className="side-group-header">
            <span className="section-label">{t('preview.edits_in_plan')}</span>
          </div>
          {plan.fields.map((f) => {
            const off = plan.excluded_fields.includes(f)
            return (
              <label key={f} className="facet-row">
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={!off}
                  disabled={busy || plan.kind === 'undo'}
                  onChange={() => run(() => api.planExcludeField(plan.id, plan.version, null, f, !off))}
                />
                <span className={off ? 'secondary' : ''} style={off ? { textDecoration: 'line-through' } : undefined}>
                  {off ? '↺ ' : ''}
                  {fieldLabel(t, f)}
                </span>
                <span className="mono secondary count">{(fieldCount.get(f) ?? 0).toLocaleString()}</span>
              </label>
            )
          })}
          {plan.fields.length === 0 && <div className="side-empty muted">—</div>}
        </div>
      </div>
    ),
  }
  const targetsTab: DockTab = {
    id: 'targets',
    label: t('preview.write_targets'),
    content: (
      <div className="pane-scroll">
        <div className="side-group">
          {sideKv([
            [t('writes.in_file'), plan.summary.targets.in_file],
            [t('writes.sidecar'), plan.summary.targets.sidecar],
            [t('writes.new_sidecar'), plan.summary.targets.new_sidecar],
          ])}
          <p className="note side-note">{t('summary.where_note')}</p>
        </div>
      </div>
    ),
  }
  const excludedN = plan.summary.excluded + offEdits
  const excludedTab: DockTab = {
    id: 'excluded',
    label: t('preview.excluded'),
    badge: excludedN > 0 ? { text: `↺ ${excludedN.toLocaleString()}`, title: t('preview.excluded') } : undefined,
    content: (
      <div className="pane-scroll">
        <div className="side-group">
          {sideKv([
            [t('preview.excluded_files'), plan.summary.excluded],
            [t('preview.excluded_edits'), offEdits],
          ])}
          {(plan.summary.excluded > 0 || (c?.excluded ?? 0) > 0) && entries && (
            <button
              className="btn small side-restore"
              disabled={busy || plan.kind === 'undo'}
              onClick={() =>
                run(async () => {
                  let p = plan
                  const files = entries.filter((e) => e.excluded).map((e) => e.seq)
                  if (files.length) p = await api.planExclude(p.id, p.version, files, false)
                  for (const f of p.fields) {
                    p = await api.planExcludeField(p.id, p.version, null, f, false)
                  }
                  return p
                })
              }
            >
              {t('preview.restore_all')}
            </button>
          )}
        </div>
      </div>
    ),
  }
  const failing = preflight
    ? [preflight.backup, preflight.space, preflight.exiftool].filter(Boolean).length + (preflight.rescan.length > 0 ? 1 : 0)
    : 0
  const checksTab: DockTab = {
    id: 'checks',
    label: t('preview.checks'),
    badge: !preflight
      ? undefined
      : failing > 0
        ? { text: `× ${t('panel.failed_n', { n: failing })}`, tone: 'error', title: t('preview.preflight') }
        : { text: `✓ ${t('panel.passed')}`, tone: 'ok', title: t('preview.preflight') },
    content: (
      <div className="pane-scroll insp">
        <Checks preflight={preflight} plan={plan} />
      </div>
    ),
  }
  const detailTab: DockTab = {
    id: 'detail',
    label: t('preview.file_detail'),
    content: (
      <div className="pane-scroll insp">
        <FileDetail entry={focusedEntry} />
      </div>
    ),
  }

  return (
    <div className="preview" tabIndex={-1} onKeyDown={onKey} autoFocus>
      <div className="preview-body">
        <nav className="dock-col left" aria-label={t('preview.sidebar')}>
          <DockGroup label={t('panel.changes')} grow={6} tabs={[changesTab, editsTab]} />
          <DockGroup label={t('preview.write_targets')} grow={4} tabs={[targetsTab, excludedTab]} />
        </nav>
        <div className="pane-primary">
          <div className="summary-strip">
            <span className="mono strong">{t('preview.files', { n: plan.summary.files.toLocaleString() })}</span>
            <span className="mono">
              {plan.kind === 'undo'
                ? t('preview.to_restore', { n: plan.summary.ready.toLocaleString() })
                : t('preview.changes', { n: plan.summary.changes.toLocaleString() })}
            </span>
            <div className="toolbar-spacer" />
            <div className="segmented small" role="tablist" aria-label={t('preview.view')}>
              <button aria-pressed={view === 'file'} onClick={() => setView('file')}>
                {t('preview.by_file')}
              </button>
              <button aria-pressed={view === 'change'} onClick={() => setView('change')}>
                {t('preview.by_change')}
              </button>
            </div>
          </div>
          {!entries ? (
            <div className="table-empty muted">{t('preview.loading')}</div>
          ) : (
            <DiffTable
              plan={plan}
              entries={shown}
              view={view}
              filter={filter}
              focus={focus}
              busy={busy || plan.kind === 'undo'}
              rescan={preflight?.rescan ?? []}
              onFocus={(seq) => {
                setFocus(seq)
                setPane('detail')
              }}
              onExcludeFile={(seq, excluded) => run(() => api.planExclude(plan.id, plan.version, [seq], excluded))}
              onExcludeChange={(seq, field, excluded) => run(() => api.planExcludeField(plan.id, plan.version, [seq], field, excluded))}
            />
          )}
        </div>
        <aside className="dock-col right" aria-label={t('preview.checks')}>
          <DockGroup label={t('preview.checks')} value={pane} onValue={(v) => setPane(v as 'checks' | 'detail')} tabs={[checksTab, detailTab]} />
        </aside>
      </div>
      <div className="action-bar">
        <span className="secondary action-label">{t('preview.review_before')}</span>
        {needReview.length === 0 && <span className="secondary">{t('preview.nothing_to_review')}</span>}
        {needReview.map((k) => (
          <button key={k} className={`review-item${reviewed.has(k) ? ' done' : ''}`} onClick={() => onFilter(k)}>
            <span>{reviewed.has(k) ? '✓' : '○'}</span> {t(KIND_LABEL[k])} <span className="mono">{(c?.[k] ?? 0).toLocaleString()}</span>
          </button>
        ))}
        <div className="action-reason">
          {blocked && (
            <span className={`action-note${preflight && !pfOk ? ' blocked' : ''}`} title={blocked}>
              {preflight && !pfOk ? <span className="glyph-fail">× </span> : null}
              {blocked}
            </span>
          )}
        </div>
        {(preflight?.rescan.length ?? 0) > 0 && (
          <button className="btn accent" onClick={() => planAgain(stage.kind === 'preview' ? stage.origin : 'edit', plan)}>
            {t('preview.plan_again')}
          </button>
        )}
        <button className="btn" onClick={discardPlan}>
          {t('preview.discard')}
        </button>
        <button className="btn" onClick={backToEdit}>
          {t('preview.back_to_edit')} <span className="mono secondary">Esc</span>
        </button>
        <button className={`btn ${canApply ? 'primary' : ''}`} disabled={!canApply} onClick={doApply}>
          {plan.kind === 'undo' ? t('preview.apply_undo', { n: plan.summary.ready }) : t('preview.apply', { n: plan.summary.changes })}
          …
        </button>
      </div>
      {confirming && entries && (
        <ConfirmApply
          plan={plan}
          entries={entries}
          onCancel={() => setConfirming(false)}
          onConfirm={(acks) => {
            setConfirming(false)
            apply(plan, acks)
          }}
        />
      )}
    </div>
  )
}

function Checks({ preflight, plan }: { preflight: Preflight | null; plan: PlanView }) {
  const t = useT()
  const bt = useBT()
  const info = useApp((s) => s.info)
  if (!preflight) return <p className="note insp-section">{t('preview.checking')}</p>
  const row = (ok: boolean, label: string, detail: string | null) => (
    <div className="check-row">
      <span className={ok ? 'glyph-ok' : 'glyph-fail'}>{ok ? '✓' : '×'}</span>
      <span>{label}</span>
      {detail && <span className="check-detail selectable">{detail}</span>}
    </div>
  )
  return (
    <>
      <div className="insp-section">
        <div className="section-label">{t('preview.preflight')}</div>
        {row(!preflight.backup, t('preview.pf_backup'), preflight.backup ? bt(preflight.backup) : (info?.backup.root ?? null))}
        {row(!preflight.space, t('preview.pf_space'), preflight.space ? bt(preflight.space) : null)}
        {row(!preflight.exiftool, t('preview.pf_exiftool'), preflight.exiftool ?? (info?.exiftool.version ? `ExifTool ${info.exiftool.version}` : null))}
        {row(preflight.rescan.length === 0, t('preview.pf_rescan'), preflight.rescan.length ? t('preview.pf_rescan_n', { n: preflight.rescan.length }) : null)}
        {preflight.backup_warning && <div className="tone warn">{bt(preflight.backup_warning)}</div>}
      </div>
      <div className="insp-section">
        <div className="section-label">{t('preview.raw_safety')}</div>
        <p className="note">
          <span className="glyph-ok">●</span> {t('preview.raw_safety_note')}
        </p>
        {plan.summary.targets.new_sidecar > 0 && <p className="note">{t('preview.new_sidecars', { n: plan.summary.targets.new_sidecar })}</p>}
      </div>
      <div className="insp-section">
        <div className="section-label">{t('preview.backup_undo')}</div>
        <p className="note">{t('preview.backup_note')}</p>
        <p className="note">{t('preview.undo_note')}</p>
      </div>
    </>
  )
}

function FileDetail({ entry }: { entry: PlanEntry | null }) {
  const t = useT()
  const bt = useBT()
  if (!entry) return <p className="note insp-section">{t('preview.pick_file')}</p>
  const ops = entry.action && 'ops' in entry.action ? entry.action.ops : []
  return (
    <>
      <div className="insp-section">
        <div className="mono strong ellipsis" title={entry.path}>
          {entry.name}
        </div>
        <div className="code secondary ellipsis selectable" title={entry.path}>
          {entry.path}
        </div>
        <div className="secondary">{t(`writes.${entry.target}` as MessageKey)}</div>
        {entry.status.status !== 'ready' && entry.status.status !== 'no_change' && (
          <div className="tone neutral">
            <b>{entry.status.status === 'blocked' ? t('preview.blocked') : t('kind.unsupported')}</b>
            <div className="selectable">{bt(entry.status.reason)}</div>
          </div>
        )}
      </div>
      {ops.length > 0 && (
        <div className="insp-section">
          <div className="section-label">{t('preview.tags_written')}</div>
          {ops.map((o, i) => (
            <div key={i} className="tag-op">
              <span className={`mono ${o.op === 'delete' ? 'glyph-rem' : 'glyph-mod'}`}>{o.op === 'delete' ? '−' : '~'}</span>
              <span className="code ellipsis" title={'tag' in o ? o.tag : 'Photoshop:IPTCDigest'}>
                {'tag' in o ? o.tag : 'Photoshop:IPTCDigest'}
              </span>
              <span className="code ellipsis selectable" title={o.op === 'set' ? o.values.join('; ') : ''}>
                {o.op === 'set' ? o.values.join('; ') : o.op === 'delete' ? t('preview.deleted') : t('preview.updated')}
              </span>
            </div>
          ))}
        </div>
      )}
      {(entry.notes.length > 0 || entry.warnings.length > 0) && (
        <div className="insp-section">
          <div className="section-label">{t('preview.notes')}</div>
          {entry.notes.map((n, i) => {
            const warn = n.startsWith('warning: ')
            return (
              <p key={i} className={`note selectable${warn ? ' glyph-warn' : ''}`}>
                {warn ? `! ${bt(n.slice(9))}` : bt(n)}
              </p>
            )
          })}
        </div>
      )}
    </>
  )
}
