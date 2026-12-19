// SPDX-License-Identifier: GPL-3.0-or-later
// Library table data: columns, sort keys, search and facets (SCREEN_SPEC 1#filters, 1#sort;
// DESIGN_SYSTEM Sidebar: facets are OR within a group and AND across groups).

import type { Asset, Row } from '../../ipc/types'
import type { MessageKey, T } from '../../i18n'
import type { SortKey } from '../../state/store'

export interface Item {
  asset: Asset
  row: Row | undefined
}

export type ColumnGroup = 'file' | 'status' | 'time' | 'camera' | 'exposure' | 'image' | 'description' | 'rights' | 'location' | 'custom'

export interface Column {
  key: string
  /** A built-in column's label; a custom tag column has none and shows its tag (`title`). */
  label: MessageKey | null
  title?: string
  group: ColumnGroup
  width: number
  mono: boolean
  /** The value shown and searched; null = empty (—), undefined = not read yet (…). */
  value: (it: Item) => string | null | undefined
  align?: 'right'
  /** Tags this column reads from the scan, first present wins (`set_row_tags`). */
  tags?: string[]
}

const camera = (r: Row | undefined): string | null | undefined => {
  if (!r) return undefined
  if (!r.model && !r.make) return null
  // "NIKON CORPORATION NIKON Z 8" reads as "NIKON Z 8": the model usually carries the brand
  if (r.model && r.make && r.model.toLowerCase().startsWith(r.make.split(' ')[0].toLowerCase())) return r.model
  return [r.make, r.model].filter(Boolean).join(' ')
}

export function sizeText(bytes: number): string {
  if (bytes >= 1 << 30) return `${(bytes / (1 << 30)).toFixed(1)} GB`
  if (bytes >= 1 << 20) return `${(bytes / (1 << 20)).toFixed(1)} MB`
  if (bytes >= 1 << 10) return `${Math.round(bytes / (1 << 10))} KB`
  return `${bytes} B`
}

/** Flags shown in the Status column (DESIGN_SYSTEM MetadataTable). */
export function flagsOf(it: Item): { text: string; tone: 'warn' | 'error' | 'neutral' | 'info' }[] {
  const r = it.row
  const f: { text: string; tone: 'warn' | 'error' | 'neutral' | 'info' }[] = []
  if (!r) return f
  if (r.conflicts.length) f.push({ text: 'CONF', tone: 'warn' })
  if (r.not_downloaded) f.push({ text: 'CLOUD', tone: 'info' })
  if (r.error || r.invalid.length) f.push({ text: 'BAD META', tone: 'error' })
  return f
}

/** A column read from one or more scanned tags (the first the file has), optionally reformatted. */
function tagColumn(
  key: string,
  label: MessageKey,
  group: ColumnGroup,
  width: number,
  tags: string[],
  format: (v: string) => string = (v) => v,
  align?: 'right',
): Column {
  return {
    key,
    label,
    group,
    width,
    mono: true,
    tags,
    align,
    value: (it) => {
      if (!it.row) return undefined
      for (const t of tags) {
        const v = it.row.tags?.[t]
        if (v !== undefined && v !== '') return format(v)
      }
      return null
    },
  }
}

const fNumber = (v: string) => `f/${Number(v) ? String(Number(v)) : v}`
const stars = (v: string) => {
  const n = Math.round(Number(v))
  if (!Number.isFinite(n)) return v
  return n < 0 ? '✕' : n === 0 ? '—' : '★'.repeat(Math.min(5, n))
}
const ev = (v: string) => {
  const n = Number(v)
  return Number.isFinite(n) ? `${n > 0 ? '+' : ''}${n} EV` : v
}

/**
 * Every built-in column: the fixed ones the scan always fills, then the EXIF catalog (read
 * through `set_row_tags`). Custom tag columns (`tag:<Group:Tag>`) come from `columnOf`.
 */
export const COLUMNS: Column[] = [
  { key: 'name', label: 'col.name', group: 'file', width: 230, mono: true, value: (it) => it.asset.name },
  {
    key: 'flags',
    label: 'col.flags',
    group: 'status',
    width: 96,
    mono: false,
    value: (it) => (it.row ? flagsOf(it).map((f) => f.text).join(' ') || null : undefined),
  },
  { key: 'type', label: 'col.type', group: 'file', width: 56, mono: true, value: (it) => it.asset.ext },
  {
    key: 'writes_to',
    label: 'col.writes_to',
    group: 'status',
    width: 104,
    mono: false,
    value: (it) => (it.asset.writable ? (it.row ? it.row.writes_to : undefined) : 'read_only'),
  },
  { key: 'capture_time', label: 'col.capture_time', group: 'time', width: 176, mono: true, value: (it) => (it.row ? it.row.capture_time : undefined) },
  { key: 'camera', label: 'col.camera', group: 'camera', width: 140, mono: true, value: (it) => camera(it.row) },
  { key: 'lens', label: 'col.lens', group: 'camera', width: 190, mono: true, value: (it) => (it.row ? it.row.lens : undefined) },
  { key: 'creator', label: 'col.creator', group: 'rights', width: 140, mono: true, value: (it) => (it.row ? it.row.creator : undefined) },
  { key: 'copyright', label: 'col.copyright', group: 'rights', width: 170, mono: true, value: (it) => (it.row ? it.row.copyright : undefined) },
  { key: 'gps', label: 'col.gps', group: 'location', width: 170, mono: true, value: (it) => (it.row ? it.row.gps : undefined) },
  { key: 'size', label: 'col.size', group: 'file', width: 76, mono: true, value: (it) => sizeText(it.asset.size), align: 'right' },
  { key: 'folder', label: 'col.folder', group: 'file', width: 260, mono: true, value: (it) => it.asset.folder },
  // --- the EXIF catalog
  tagColumn('file_modified', 'col.file_modified', 'time', 176, ['System:FileModifyDate']),
  tagColumn('file_created', 'col.file_created', 'time', 176, ['System:FileCreateDate']),
  tagColumn('digitized', 'col.digitized', 'time', 176, ['Composite:SubSecCreateDate', 'ExifIFD:CreateDate', 'XMP-xmp:CreateDate']),
  tagColumn('modify_date', 'col.modify_date', 'time', 176, ['Composite:SubSecModifyDate', 'IFD0:ModifyDate', 'XMP-xmp:ModifyDate']),
  tagColumn('metadata_date', 'col.metadata_date', 'time', 176, ['XMP-xmp:MetadataDate']),
  tagColumn('offset_time', 'col.offset_time', 'time', 80, ['ExifIFD:OffsetTimeOriginal', 'ExifIFD:OffsetTime']),
  tagColumn('make', 'col.make', 'camera', 150, ['IFD0:Make']),
  tagColumn('model', 'col.model', 'camera', 120, ['IFD0:Model']),
  tagColumn('lens_make', 'col.lens_make', 'camera', 100, ['ExifIFD:LensMake']),
  tagColumn('lens_info', 'col.lens_info', 'camera', 120, ['ExifIFD:LensInfo', 'XMP-aux:LensInfo']),
  tagColumn('serial', 'col.serial', 'camera', 100, ['ExifIFD:SerialNumber', 'XMP-aux:SerialNumber']),
  tagColumn('software', 'col.software', 'camera', 200, ['IFD0:Software', 'XMP-xmp:CreatorTool']),
  tagColumn('aperture', 'col.aperture', 'exposure', 64, ['ExifIFD:FNumber', 'Composite:Aperture'], fNumber, 'right'),
  tagColumn('shutter', 'col.shutter', 'exposure', 76, ['ExifIFD:ExposureTime', 'Composite:ShutterSpeed'], (v) => `${v} s`, 'right'),
  tagColumn('iso', 'col.iso', 'exposure', 60, ['ExifIFD:ISO'], (v) => v, 'right'),
  tagColumn('exposure_comp', 'col.exposure_comp', 'exposure', 76, ['ExifIFD:ExposureCompensation'], ev, 'right'),
  tagColumn('focal_length', 'col.focal_length', 'exposure', 80, ['ExifIFD:FocalLength'], (v) => v, 'right'),
  tagColumn('focal_35', 'col.focal_35', 'exposure', 80, ['ExifIFD:FocalLengthIn35mmFormat'], (v) => v, 'right'),
  tagColumn('program', 'col.program', 'exposure', 110, ['ExifIFD:ExposureProgram']),
  tagColumn('metering', 'col.metering', 'exposure', 100, ['ExifIFD:MeteringMode']),
  tagColumn('flash', 'col.flash', 'exposure', 120, ['ExifIFD:Flash']),
  tagColumn('white_balance', 'col.white_balance', 'exposure', 90, ['ExifIFD:WhiteBalance']),
  tagColumn('dimensions', 'col.dimensions', 'image', 110, ['Composite:ImageSize'], (v) => v.replace('x', ' × ')),
  tagColumn('megapixels', 'col.megapixels', 'image', 64, ['Composite:Megapixels'], (v) => `${v} MP`, 'right'),
  tagColumn('orientation', 'col.orientation', 'image', 150, ['IFD0:Orientation']),
  tagColumn('color_space', 'col.color_space', 'image', 100, ['ExifIFD:ColorSpace']),
  tagColumn('rating', 'col.rating', 'description', 76, ['XMP-xmp:Rating', 'IFD0:Rating'], stars),
  tagColumn('label', 'col.label', 'description', 80, ['XMP-xmp:Label']),
  tagColumn('title', 'col.title', 'description', 180, ['XMP-dc:Title', 'IPTC:ObjectName']),
  tagColumn('description', 'col.description', 'description', 220, ['XMP-dc:Description', 'IFD0:ImageDescription', 'IPTC:Caption-Abstract']),
  tagColumn('keywords', 'col.keywords', 'description', 220, ['XMP-dc:Subject', 'IPTC:Keywords']),
  tagColumn('city', 'col.city', 'location', 110, ['XMP-photoshop:City', 'IPTC:City']),
  tagColumn('country', 'col.country', 'location', 110, ['XMP-photoshop:Country', 'IPTC:Country-PrimaryLocationName']),
]

/** Columns shown when nothing has been chosen yet (the rest of the catalog starts hidden). */
export const DEFAULT_VISIBLE = new Set(['name', 'flags', 'type', 'writes_to', 'capture_time', 'camera', 'lens', 'creator', 'copyright', 'gps', 'size', 'folder'])

export const CUSTOM_PREFIX = 'tag:'

/** A built-in column, or a custom one for `tag:<Group:Tag>` (any tag the user picked). */
export function columnOf(key: string): Column | undefined {
  const c = COLUMNS.find((x) => x.key === key)
  if (c || !key.startsWith(CUSTOM_PREFIX)) return c
  const tag = key.slice(CUSTOM_PREFIX.length)
  if (!tag) return undefined
  return {
    key,
    label: null,
    title: tag,
    group: 'custom',
    width: 160,
    mono: true,
    tags: [tag],
    value: (it) => (it.row ? (it.row.tags?.[tag] ?? null) : undefined),
  }
}

/** What a column is called: its label, or the tag a custom column shows. */
export function columnLabel(t: T, key: string): string {
  const c = columnOf(key)
  if (!c) return key
  return c.label ? t(c.label) : (c.title ?? key)
}

/** Every tag the scan must read for these column keys. */
export function tagsFor(keys: string[]): string[] {
  const out = new Set<string>()
  for (const k of keys) for (const t of columnOf(k)?.tags ?? []) out.add(t)
  return [...out].sort()
}

/** Natural order: "IMG_2" before "IMG_10". */
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

function sortValue(it: Item, key: string): string | number | null | undefined {
  if (key === 'size') return it.asset.size
  const c = columnOf(key)
  return c ? c.value(it) : null
}

export function sortItems(items: Item[], sort: SortKey[]): Item[] {
  const keys = sort.length ? sort : [{ key: 'name', dir: 1 as const }]
  return [...items].sort((a, b) => {
    for (const k of keys) {
      const va = sortValue(a, k.key)
      const vb = sortValue(b, k.key)
      // empty and unread values sort last in either direction
      const ea = va === null || va === undefined || va === ''
      const eb = vb === null || vb === undefined || vb === ''
      if (ea !== eb) return ea ? 1 : -1
      if (ea && eb) continue
      const d =
        typeof va === 'number' && typeof vb === 'number' ? va - vb : collator.compare(String(va), String(vb))
      if (d !== 0) return d * k.dir
    }
    return collator.compare(a.asset.name, b.asset.name)
  })
}

export interface FacetGroup {
  key: string
  label: MessageKey
  values: { value: string; label: string; count: number; attention?: boolean }[]
}

/** The facet value(s) of an item in a group; undefined when not read yet. */
function facetValues(it: Item, group: string): string[] | undefined {
  const r = it.row
  switch (group) {
    case 'type':
      return [it.asset.ext]
    case 'writes_to':
      return [it.asset.writable ? (r ? r.writes_to : 'pending') : 'read_only']
    case 'camera': {
      const c = camera(r)
      return c === undefined ? undefined : [c ?? '']
    }
    case 'lens':
      return r ? [r.lens ?? ''] : undefined
    case 'gps':
      return r ? [r.gps ? 'present' : 'empty'] : undefined
    case 'copyright':
      return r ? [r.copyright ? 'present' : 'empty'] : undefined
    case 'creator':
      return r ? [r.creator ? 'present' : 'empty'] : undefined
    case 'attention': {
      if (!r) return undefined
      const v: string[] = []
      if (r.conflicts.length) v.push('conflict')
      if (r.not_downloaded) v.push('cloud')
      if (r.error || r.invalid.length) v.push('bad_meta')
      return v
    }
    default:
      return []
  }
}

export const FACET_GROUPS: { key: string; label: MessageKey }[] = [
  { key: 'attention', label: 'facet.attention' },
  { key: 'type', label: 'facet.type' },
  { key: 'writes_to', label: 'facet.writes_to' },
  { key: 'camera', label: 'facet.camera' },
  { key: 'lens', label: 'facet.lens' },
  { key: 'creator', label: 'facet.creator' },
  { key: 'copyright', label: 'facet.copyright' },
  { key: 'gps', label: 'facet.gps' },
]

export function facetGroups(items: Item[]): { key: string; counts: Map<string, number> }[] {
  return FACET_GROUPS.map((g) => {
    const counts = new Map<string, number>()
    for (const it of items) {
      for (const v of facetValues(it, g.key) ?? []) counts.set(v, (counts.get(v) ?? 0) + 1)
    }
    return { key: g.key, counts }
  })
}

export function filterItems(items: Item[], search: string, facets: Record<string, Set<string>>): Item[] {
  const q = search.trim().toLowerCase()
  const active = Object.entries(facets).filter(([, v]) => v.size > 0)
  return items.filter((it) => {
    for (const [group, values] of active) {
      const fv = facetValues(it, group)
      if (!fv || !fv.some((v) => values.has(v))) return false
    }
    if (!q) return true
    return COLUMNS.some((c) => {
      const v = c.value(it)
      return typeof v === 'string' && v.toLowerCase().includes(q)
    })
  })
}

/** Middle truncation that keeps the end (number + extension; DESIGN_SYSTEM MetadataTable Names). */
export function middleTruncate(name: string, max: number): string {
  let width = 0
  for (const ch of name) width += ch.charCodeAt(0) > 0x2e80 ? 2 : 1
  if (width <= max) return name
  const chars = [...name]
  const keepEnd = Math.floor(max * 0.45)
  const keepStart = max - keepEnd - 1
  const take = (arr: string[], w: number) => {
    const out: string[] = []
    let used = 0
    for (const ch of arr) {
      const cw = ch.charCodeAt(0) > 0x2e80 ? 2 : 1
      if (used + cw > w) break
      out.push(ch)
      used += cw
    }
    return out
  }
  const start = take(chars, keepStart).join('')
  const end = take([...chars].reverse(), keepEnd).reverse().join('')
  return `${start}…${end}`
}
