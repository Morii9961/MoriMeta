// SPDX-License-Identifier: GPL-3.0-or-later
// Development-only scenes for the mock backend, chosen in the dev URL so screens can be looked at
// in a known state: `?files=5000` imports a large mixed Session at start (long names, Chinese and
// Japanese folders, read-only formats, mixed values, cloud placeholders, unreadable files);
// `?scene=backup` makes the backup location unavailable; `?scene=interrupted` leaves an
// interrupted Operation for the recovery dialog. All names and paths are invented.

import type { Asset, RecoverySummary, Row } from './types'

const query = (() => {
  try {
    return new URLSearchParams(window.location.search)
  } catch {
    return new URLSearchParams()
  }
})()

export const scene = {
  /** Files imported at start (0: none, the Session starts empty). */
  files: Math.min(20000, Math.max(0, Number(query.get('files')) || 0)),
  name: query.get('scene') ?? '',
  /** First launch is skipped when a scene asks for a Session. */
  setupDone: query.has('files') || query.get('setup') === 'done',
}

const FOLDERS = [
  'D:\\Photos\\2026-09 Hokkaido',
  'D:\\Photos\\2026-09 京都 嵐山・祇園',
  'D:\\Photos\\2026-10 北海道 美瑛・富良野 秋の撮影旅行',
  'E:\\Clients\\Wedding — Huang & Lin\\Ceremony',
  'D:\\Photos\\2026-08 東京 夜景',
]

/** The k-th file of a mock folder: mostly DSC_nnnn, with long, Chinese and Japanese names and read-only formats. */
export function mockAsset(k: number, folderSize: number): Asset {
  const n = String(4100 + k).padStart(4, '0')
  const folder = folderSize > 240 ? FOLDERS[Math.floor(k / 7) % FOLDERS.length] : k % 2 ? FOLDERS[1] : FOLDERS[0]
  let ext = k % 3 === 0 ? 'NEF' : 'JPG'
  if (folderSize > 240 && k % 41 === 9) ext = 'HEIC'
  if (folderSize > 240 && k % 43 === 11) ext = 'DNG'
  let stem = `DSC_${n}`
  if (k % 23 === 4) stem = `2026-09-14_美瑛の青い池_早朝ブラケット_HDR素材_DSC_${n}`
  else if (k % 29 === 6) stem = `Huang-Lin_wedding_ceremony_second-shooter_selects_final_v3_DSC_${n}`
  else if (k % 31 === 8) stem = `京都・嵐山 竹林の小径 夕方 (${n})`
  else if (k % 37 === 10) stem = `婚礼跟拍_黄林_仪式_双机位_精选_${n}`
  const name = `${stem}.${ext}`
  const writable = (ext === 'JPG' || ext === 'NEF') && k % 17 !== 5
  const size = ext === 'NEF' ? 45_000_000 + (k % 9) * 310_000 : ext === 'JPG' ? 9_800_000 + (k % 13) * 120_000 : 24_000_000
  return { id: k + 1, path: `${folder}\\${name}`, name, folder, ext, writable, size }
}

const CAMERAS = [
  ['NIKON CORPORATION', 'NIKON Z 8', 'NIKKOR Z 24-120mm f/4 S'],
  ['NIKON CORPORATION', 'NIKON Z f', 'NIKKOR Z 40mm f/2'],
  ['NIKON CORPORATION', 'NIKON D850', 'AF-S NIKKOR 70-200mm f/2.8E FL ED VR'],
  ['Apple', 'iPhone 16 Pro', 'iPhone 16 Pro back triple camera 6.765mm f/1.78'],
]

/** The values the mock reads for a file: a few creators and copyrights, so batch fields are mixed. */
export function mockRow(a: Asset, large: boolean): Row {
  const k = a.id
  const cam = a.ext === 'HEIC' ? CAMERAS[3] : CAMERAS[k % 3]
  const cloud = large && k % 97 === 3
  const broken = large && k % 151 === 7
  const creator = k % 4 === 0 ? null : k % 7 === 0 ? 'M. Mori' : large && k % 13 === 0 ? '森井 真' : 'Morii'
  const copyright = k % 3 === 1 ? null : large && k % 10 === 2 ? '© 2025 Morii. All rights reserved.' : '© 2026 Morii'
  return {
    id: a.id,
    writes_to: !a.writable ? 'read_only' : a.ext === 'NEF' ? (k % 2 ? 'sidecar' : 'new_sidecar') : 'in_file',
    creator: cloud || broken ? null : creator,
    copyright: cloud || broken ? null : copyright,
    capture_time: cloud || broken ? null : `2026:09:${String(10 + (k % 5)).padStart(2, '0')} 1${k % 9}:${String((k * 7) % 60).padStart(2, '0')}:${String((k * 13) % 60).padStart(2, '0')}+09:00`,
    gps: cloud || broken || k % 5 === 0 ? null : `${(43.06 + k / 1000).toFixed(5)}, ${(141.35 + k / 1000).toFixed(5)}`,
    conflicts: k % 11 === 0 ? ['creator'] : [],
    invalid: [],
    make: cloud ? null : cam[0],
    model: cloud ? null : cam[1],
    lens: cloud ? null : cam[2],
    not_downloaded: cloud,
    error: broken ? 'metadata could not be read: the EXIF block ends early' : null,
    tags: {},
  }
}

export const BACKUP_PROBLEM = 'the backup location E:\\MoriMeta Backups is not available: the drive is not connected'

/** An Operation stopped by a crash, waiting for the recovery dialog (`?scene=interrupted`). */
export function interruptedOps(): RecoverySummary[] {
  if (scene.name !== 'interrupted') return []
  return [{ op_id: 'op-mock-interrupted', title: 'Set Creator · Set Copyright', status: 'interrupted', done: 1204, remaining: 912, attention: 3, other: 0 }]
}
