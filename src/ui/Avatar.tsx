import type { ReactNode } from 'react'
import { avatarKey, type avatars, type Portrait } from '../../shared/avatars.ts'

// The silhouettes are drawn on the same grid so they also read at comment size.
const ink = '#17172d'
const paper = '#fff9ef'
const eyes = <path strokeWidth="5" d="M29 40v3m22-3v3" />
const smile = <path fill="none" d="M35 51q5 5 10 0" />
const cheeks = <path stroke="#f59b98" strokeWidth="4" d="M20 49h4m32 0h4" />
const drawings: Record<Exclude<keyof typeof avatars, 'initial'>, ReactNode> = {
  orbit: (
    <>
      <path d="M8 84q1-25 32-25t32 25" fill={paper} />
      <rect x="7" y="31" width="66" height="20" rx="6" fill="#9283da" />
      <path d="M11 40C11-1 67-5 69 37q2 29-29 29T11 40" fill={paper} />
      <path d="M17 40c0-23 41-29 46-3q4 21-23 21T17 40" fill="#28234e" />
      <path d="M22 39q6-19 31-10L24 48q-2-2-2-9" fill="#8070d0" stroke="none" />
      <path d="M26 36q3-5 10-6" fill="none" stroke={paper} strokeWidth="4" />
      <path d="M44 51l6-10 2 4-3 6zm6 0 6-12 6 12h-4l-2-4-2 4" stroke="none" fill="#c6bcff" />
      <path d="M23 70q17 7 34 0" fill="none" />
    </>
  ),
  fox: (
    <>
      <path
        d="M11 36 9 10q0-5 5-2l18 13q8-2 16 0L66 8q5-3 5 2l-2 26 6 14q-1 4-12 6L46 69q-6 4-12 0L17 56Q6 54 5 50Z"
        fill="#ff865b"
      />
      <path
        fill={paper}
        stroke="none"
        d="m14 15 3 17 9-7zm52 0-3 17-9-7zM8 49q14-5 32 7 18-12 32-7L45 67q-5 4-10 0Z"
      />
      <path d="M22 40q5 6 9 2m18 0q4 4 9-2" fill="none" />
      <path d="M35 53q5-2 10 0l-5 5Z" />
    </>
  ),
  cat: (
    <>
      <path
        d="M14 34 14 9q0-3 4-1l16 14q6-2 12 0L62 8q4-2 4 2v24C79 65 57 70 40 70S1 65 14 34Z"
        fill="#343250"
      />
      <path d="m20 19 8 7-8 3zm40 0-8 7 8 3z" fill="#f3a5bb" stroke="none" />
      <g fill="#e1ff81">
        <ellipse cx="27" cy="43" rx="8" ry="10" />
        <ellipse cx="53" cy="43" rx="8" ry="10" />
      </g>
      <path d="M29 41v4m26-4v4" strokeWidth="4" />
      <path d="M36 55q4-2 8 0l-4 4Z" fill="#ffc2d2" stroke="none" />
      <path d="m4 49 12 3M5 59l11-2m60-8-12 3m11 7-11-2" strokeWidth="2.4" />
    </>
  ),
  robot: (
    <>
      <path d="M40 11v16" strokeWidth="5" />
      <circle cx="40" cy="11" r="6" fill="#ff789e" />
      <rect x="5" y="33" width="70" height="20" rx="5" fill="#7567c7" />
      <rect x="12" y="20" width="56" height="46" rx="15" fill="#e5e3ff" />
      <rect x="18" y="30" width="44" height="24" rx="9" />
      <path stroke="#70fce4" strokeWidth="5" d="M30 39v6m20-6v6" />
      <path d="M35 60h10" stroke="#847ab4" />
    </>
  ),
  ghost: (
    <>
      <path
        d="M13 44C13 2 66-1 66 40q0 17 7 21c-6 13-16-3-22 4q-9 10-18 0c-6-7-16 9-26-1q6-7 6-20Z"
        fill={paper}
      />
      <path
        d="M9 64q7 1 11-15l5 8q13-5 16 1 7 5 13-1 8-4 15 5-6 1-13 0-9 0-12 5-4 3-10-3-5-7-17 0Z"
        fill="#c4b8ff"
        stroke="none"
      />
      <path d="M23 34v5m21-5v5" strokeWidth="6" />
      <path d="M30 45q5 6 10-1" fill="none" />
      <path stroke="#f8a5ba" strokeWidth="4" d="M19 44h3m25-1h4" />
    </>
  ),
  frog: (
    <>
      <path d="M11 36C1 13 29 5 36 25h8c7-20 35-12 25 11 19 29-15 33-29 33S-8 65 11 36" fill="#84de89" />
      <circle cx="23" cy="28" r="9" fill={paper} />
      <circle cx="57" cy="28" r="9" fill={paper} />
      <path d="M24 28h.1m32 0h.1" strokeWidth="7" />
      <path d="M17 48q24 10 46 0-23 30-46 0" fill="#f89f9e" />
      <path stroke="#fb927d" strokeWidth="4" d="M13 43h6m42 0h6" />
    </>
  ),
  popcorn: (
    <>
      <path fill="#ffe584" d="M14 37Q3 23 16 21q0-12 13-8 10-16 20-1 11-4 14 8 14 4 4 18Z" />
      <path d="m12 32 55-2-7 47H21Z" fill="#ff647f" />
      <path d="m23 39 5 37 6 1-3-39m18 0-3 39 6-1 5-37" fill={paper} stroke="none" />
      <path d="M30 23q4-6 10-2m5-6q1 7 7 7" fill="none" stroke="#e7ae4c" />
      <path d="M13 35l23-1v16H18q-5 0-5-6Zm30-1h23v10q0 6-6 6H43Z" fill="#6edcfe" strokeWidth="4" />
      <path d="M15 37h19v11H19q-4 0-4-4Z" fill="#e64369" stroke="none" />
      <path d="M36 39h7M34 59q6 6 12 0" fill="none" />
    </>
  ),
  rabbit: (
    <>
      <path d="M22 32C2 4 27-9 34 26h11C55-9 77 5 58 32c25 23 7 38-18 38S-3 56 22 32Z" fill={paper} />
      <path d="M23 14l5 12m29-12-5 12" stroke="#f0a2be" strokeWidth="5" />
      <g transform="translate(0 3)">
        {eyes}
        {cheeks}
      </g>
      <path d="M34 57q3 3 6-2 3 5 6 2" fill="none" strokeWidth="2.4" />
      <path d="M38 52h4l-2 2Z" />
    </>
  ),
  owl: (
    <>
      <path d="M11 30 9 11l19 9q12-4 24 0l19-9-2 19c13 43-47 55-58 21q-4-10 0-21" fill="#8b78df" />
      <circle cx="25" cy="39" r="15" fill={paper} />
      <circle cx="55" cy="39" r="15" fill={paper} />
      <circle cx="27" cy="39" r="7" />
      <circle cx="53" cy="39" r="7" />
      <path d="M28 37h.3m26 0h.3" stroke="white" strokeWidth="4" />
      <path d="m34 50 6-5 6 5-6 8Z" fill="#ffe27d" />
      <path d="m28 60 3 3 2-2m14 0 2 2 3-3" stroke="#e1d6ff" fill="none" />
    </>
  ),
  alien: (
    <>
      <path d="M10 36C10 2 70 2 70 36q0 16-22 33-8 6-16 0Q10 52 10 36" fill="#adf194" />
      <path d="M18 33q15 0 16 18-16-1-16-18Zm44 0q-15 0-16 18 16-1 16-18Z" />
      <path d="M23 38l4 4m30-4-4 4" stroke={paper} />
      <g transform="translate(0 6)">{smile}</g>
      <path d="m25 24 7-4" stroke="#f4ffce" strokeWidth="5" />
    </>
  ),
  panda: (
    <>
      <circle cx="19" cy="23" r="13" />
      <circle cx="61" cy="23" r="13" />
      <path d="M11 40C19 7 61 7 69 40q9 31-29 31T11 40" fill={paper} />
      <ellipse cx="25" cy="43" rx="8" ry="11" transform="rotate(32 25 43)" />
      <ellipse cx="55" cy="43" rx="8" ry="11" transform="rotate(-32 55 43)" />
      <path d="M27 41h.2M52 41h.2" stroke={paper} strokeWidth="5" />
      <path d="M36 51h8l-4 4Z" />
      <path d="M35 59q5 5 10 0" fill="none" />
    </>
  ),
}
export function Avatar({ person }: { person: Portrait }) {
  const key = avatarKey(person.avatar)
  return (
    <span className="socialAvatar" data-tone={person.tint} aria-hidden="true">
      {key === 'initial' ? (
        person.handle.slice(0, 1).toUpperCase()
      ) : (
        <svg
          viewBox="0 0 80 80"
          fill={ink}
          stroke={ink}
          strokeWidth="3"
          strokeLinejoin="round"
          strokeLinecap="round"
          focusable="false"
        >
          {drawings[key]}
        </svg>
      )}
    </span>
  )
}
