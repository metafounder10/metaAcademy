import React from 'react'

const PATHS = {
  play: 'M8 5v14l11-7z',
  read: 'M4 5h7a3 3 0 0 1 3 3v11a2 2 0 0 0-2-2H4zM20 5h-4a3 3 0 0 0-3 3',
  do: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  quiz: 'M9 9a3 3 0 1 1 4.2 2.7c-.8.4-1.2 1-1.2 1.8V14M12 18h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  back: 'M19 12H5M11 6l-6 6 6 6',
  home: 'M3 11l9-7 9 7v9h-6v-6H9v6H3z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M22 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8',
  layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  award: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM8.5 14L7 22l5-3 5 3-1.5-8',
  git: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  out: 'M15 4h4v16h-4M10 17l-5-5 5-5M5 12h11',
  card: 'M2 6h20v12H2zM2 10h20',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  x: 'M6 6l12 12M18 6L6 18',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  key: 'M8 19a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM10.8 12.2L20 3M16 7l3 3M18.5 4.5l2 2',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4',
  list: 'M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01',
}
export function Icon({ n, s = 18, w = 2 }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[n]} fill={n === 'play' ? 'currentColor' : 'none'} />
    </svg>
  )
}

export function Logo({ sub }) {
  return (
    <span className="logo">
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill="#4fb3e8" />
        <path d="M8 22V11l8 6 8-6v11" fill="none" stroke="#10223a" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24" cy="9" r="3" fill="#ff7a1a" />
      </svg>
      <span>meta<b>Academy</b>{sub && <em>{sub}</em>}</span>
    </span>
  )
}

export function Ring({ value, size = 120, stroke = 12, label }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--track)" strokeWidth={stroke} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--accent)" strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <div><strong>{value}%</strong>{label && <small>{label}</small>}</div>
    </div>
  )
}

export const Bar = ({ value, color }) => (
  <div className="bar"><span style={{ width: `${Math.max(value, 0)}%`, background: color }} /></div>
)

const HUES = ['#4fb3e8', '#16a3a0', '#ff7a1a', '#7c6cf0', '#e0457b', '#e8a21a']
export function Avatar({ name, s = 34 }) {
  const ini = name.split(' ').map(w => w[0]).slice(0, 2).join('')
  const h = HUES[[...name].reduce((a, ch) => a + ch.charCodeAt(0), 0) % HUES.length]
  return <span className="avatar" style={{ width: s, height: s, background: h, fontSize: s * 0.38 }}>{ini}</span>
}

export const Pill = ({ tone = 'muted', children }) => <span className={`pill ${tone}`}>{children}</span>

export const KIND = { read: 'Read', watch: 'Watch', do: 'Hands-on', quiz: 'Quiz' }
export const kindIcon = k => (k === 'watch' ? 'play' : k)

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="scrim" onClick={onClose}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-label={title} onClick={e => e.stopPropagation()}>
        <header><h3>{title}</h3><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon n="x" /></button></header>
        {children}
      </div>
    </div>
  )
}

export const ago = iso => {
  if (!iso) return 'Not yet'
  const [y, m, dd] = iso.split('-').map(Number)
  const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(y, m - 1, dd)) / 864e5)
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`
}
