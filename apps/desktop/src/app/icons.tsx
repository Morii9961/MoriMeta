// SPDX-License-Identifier: GPL-3.0-or-later
// 16 px single-colour line icons for the app bar (direction 06). Inline SVG, drawn for this app.

const PATHS = {
  add: <path d="M8 3.5v9M3.5 8h9" />,
  time: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 4.8V8l2.2 1.4" />
    </>
  ),
  preset: (
    <>
      <path d="M2.5 5h6M11.5 5h2M2.5 11h2M7.5 11h6" />
      <circle cx="10" cy="5" r="1.5" />
      <circle cx="6" cy="11" r="1.5" />
    </>
  ),
  export: <path d="M8 10V2.8M5.2 5.4 8 2.6l2.8 2.8M3 9.5v3.5h10V9.5" />,
} as const

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="btn-icon" viewBox="0 0 16 16" aria-hidden="true">
      {PATHS[name]}
    </svg>
  )
}
