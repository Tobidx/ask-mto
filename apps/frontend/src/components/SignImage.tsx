import React from 'react'

// Drawn versions of common Ontario road signs, keyed to the sign bank
// the backend quiz generator uses. Each is a simple SVG in the sign's
// official shape and colours, sized by the w-28 h-28 class.

function Diamond({ children }: { children: React.ReactNode }) {
  return (
    <>
      <polygon points="50,4 96,50 50,96 4,50" fill="#FFD23F" stroke="#1D1F22" strokeWidth="3" />
      {children}
    </>
  )
}

function StickFigure({
  x,
  y,
  scale = 1,
  color = '#1D1F22',
}: {
  x: number
  y: number
  scale?: number
  color?: string
}) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} stroke={color} strokeWidth="4.5" strokeLinecap="round" fill="none">
      <circle cx="0" cy="-14" r="5" fill={color} stroke="none" />
      <path d="M0 -8 L-2 8" />
      <path d="M-2 8 L-11 24" />
      <path d="M-2 8 L10 20" />
      <path d="M-1 -4 L-12 3" />
      <path d="M-1 -4 L11 0" />
    </g>
  )
}

const SIGNS: Record<string, React.ReactNode> = {
  stop: (
    <>
      <polygon
        points="31,7 69,7 93,31 93,69 69,93 31,93 7,69 7,31"
        fill="#C8102E"
        stroke="#FFFFFF"
        strokeWidth="3"
      />
      <text x="50" y="60" textAnchor="middle" fontSize="21" fontWeight="bold" fill="#FFFFFF" fontFamily="Arial, sans-serif">
        STOP
      </text>
    </>
  ),
  yield: (
    <>
      <polygon points="50,90 8,16 92,16" fill="#FFFFFF" stroke="#C8102E" strokeWidth="7" strokeLinejoin="round" />
      <polygon points="50,70 28,30 72,30" fill="none" stroke="#C8102E" strokeWidth="2.5" strokeLinejoin="round" />
    </>
  ),
  do_not_enter: (
    <>
      <circle cx="50" cy="50" r="43" fill="#C8102E" />
      <rect x="20" y="41" width="60" height="18" fill="#FFFFFF" />
    </>
  ),
  speed_limit_50: (
    <>
      <rect x="23" y="8" width="54" height="84" fill="#FFFFFF" stroke="#1D1F22" strokeWidth="3" />
      <text x="50" y="30" textAnchor="middle" fontSize="10.5" fontWeight="bold" fill="#1D1F22" fontFamily="Arial, sans-serif">
        MAXIMUM
      </text>
      <text x="50" y="66" textAnchor="middle" fontSize="34" fontWeight="bold" fill="#1D1F22" fontFamily="Arial, sans-serif">
        50
      </text>
      <text x="50" y="84" textAnchor="middle" fontSize="10" fill="#1D1F22" fontFamily="Arial, sans-serif">
        km/h
      </text>
    </>
  ),
  no_parking: (
    <>
      <circle cx="50" cy="50" r="41" fill="#FFFFFF" stroke="#C8102E" strokeWidth="6" />
      <text x="50" y="67" textAnchor="middle" fontSize="44" fontWeight="bold" fill="#1D1F22" fontFamily="Arial, sans-serif">
        P
      </text>
      <line x1="23" y1="77" x2="77" y2="23" stroke="#C8102E" strokeWidth="6" />
    </>
  ),
  parking: (
    <>
      <circle cx="50" cy="50" r="41" fill="#FFFFFF" stroke="#0A7A42" strokeWidth="6" />
      <text x="50" y="67" textAnchor="middle" fontSize="44" fontWeight="bold" fill="#0A7A42" fontFamily="Arial, sans-serif">
        P
      </text>
    </>
  ),
  one_way: (
    <>
      <rect x="6" y="29" width="88" height="42" fill="#1D1F22" />
      <polygon points="18,41 57,41 57,32 84,50 57,68 57,59 18,59" fill="#FFFFFF" />
    </>
  ),
  keep_right: (
    <Diamond>
      <ellipse cx="50" cy="38" rx="6" ry="12" fill="#1D1F22" />
      <path d="M60 26 C74 36 76 56 64 76" fill="none" stroke="#1D1F22" strokeWidth="5" strokeLinecap="round" />
      <polygon points="64,80 57,66 71,66" fill="#1D1F22" />
      <path d="M50 52 L50 78" stroke="#1D1F22" strokeWidth="5" strokeLinecap="round" />
    </Diamond>
  ),
  two_way_traffic: (
    <Diamond>
      <line x1="39" y1="72" x2="39" y2="34" stroke="#1D1F22" strokeWidth="5" />
      <polygon points="39,22 31,37 47,37" fill="#1D1F22" />
      <line x1="61" y1="28" x2="61" y2="66" stroke="#1D1F22" strokeWidth="5" />
      <polygon points="61,78 53,63 69,63" fill="#1D1F22" />
    </Diamond>
  ),
  curve_ahead: (
    <Diamond>
      <path d="M36 80 C36 56 50 52 63 39" fill="none" stroke="#1D1F22" strokeWidth="6" strokeLinecap="round" />
      <polygon points="66,36 52,35 60,23" fill="#1D1F22" />
    </Diamond>
  ),
  sharp_turn: (
    <Diamond>
      <path d="M34 22 L34 56 L64 56" fill="none" stroke="#1D1F22" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <polygon points="76,56 61,47 61,65" fill="#1D1F22" />
    </Diamond>
  ),
  winding_road: (
    <Diamond>
      <path d="M40 82 C64 68 28 56 52 40 C62 33 60 26 57 19" fill="none" stroke="#1D1F22" strokeWidth="6" strokeLinecap="round" />
      <polygon points="57,15 49,27 65,27" fill="#1D1F22" />
    </Diamond>
  ),
  merge: (
    <Diamond>
      <line x1="41" y1="82" x2="41" y2="32" stroke="#1D1F22" strokeWidth="5" />
      <polygon points="41,19 33,33 49,33" fill="#1D1F22" />
      <path d="M63 82 C63 63 53 56 46 45" fill="none" stroke="#1D1F22" strokeWidth="5" strokeLinecap="round" />
    </Diamond>
  ),
  traffic_signal_ahead: (
    <Diamond>
      <rect x="41" y="24" width="18" height="48" rx="5" fill="#1D1F22" />
      <circle cx="50" cy="35" r="4.6" fill="#E03A31" />
      <circle cx="50" cy="48" r="4.6" fill="#F2C200" />
      <circle cx="50" cy="61" r="4.6" fill="#2E9E4F" />
    </Diamond>
  ),
  no_left_turn: (
    <>
      <rect x="10" y="10" width="80" height="80" rx="6" fill="#FFFFFF" stroke="#1D1F22" strokeWidth="3" />
      <path d="M64 74 L64 50 Q64 38 52 38 L40 38" fill="none" stroke="#1D1F22" strokeWidth="7" />
      <polygon points="40,38 52,30 52,46" fill="#1D1F22" transform="translate(-6 0)" />
      <circle cx="50" cy="50" r="35" fill="none" stroke="#C8102E" strokeWidth="6" />
      <line x1="25" y1="75" x2="75" y2="25" stroke="#C8102E" strokeWidth="6" />
    </>
  ),
  no_right_turn: (
    <>
      <rect x="10" y="10" width="80" height="80" rx="6" fill="#FFFFFF" stroke="#1D1F22" strokeWidth="3" />
      <path d="M36 74 L36 50 Q36 38 48 38 L60 38" fill="none" stroke="#1D1F22" strokeWidth="7" />
      <polygon points="60,38 48,30 48,46" fill="#1D1F22" transform="translate(6 0)" />
      <circle cx="50" cy="50" r="35" fill="none" stroke="#C8102E" strokeWidth="6" />
      <line x1="25" y1="75" x2="75" y2="25" stroke="#C8102E" strokeWidth="6" />
    </>
  ),
  no_u_turn: (
    <>
      <rect x="10" y="10" width="80" height="80" rx="6" fill="#FFFFFF" stroke="#1D1F22" strokeWidth="3" />
      <path d="M38 80 L38 42 Q38 30 50 30 Q62 30 62 42 L62 58" fill="none" stroke="#1D1F22" strokeWidth="7" />
      <polygon points="62,70 53,56 71,56" fill="#1D1F22" />
      <circle cx="50" cy="50" r="35" fill="none" stroke="#C8102E" strokeWidth="6" />
      <line x1="25" y1="75" x2="75" y2="25" stroke="#C8102E" strokeWidth="6" />
    </>
  ),
  traffic_light: (
    <>
      <rect x="36" y="6" width="28" height="66" rx="7" fill="#1D1F22" />
      <circle cx="50" cy="20" r="7" fill="#E03A31" />
      <circle cx="50" cy="39" r="7" fill="#F2C200" />
      <circle cx="50" cy="58" r="7" fill="#2E9E4F" />
      <rect x="46" y="72" width="8" height="22" fill="#1D1F22" />
    </>
  ),
  stop_sign_ahead: (
    <Diamond>
      <polygon
        points="42,31 58,31 69,42 69,58 58,69 42,69 31,58 31,42"
        fill="#C8102E"
        stroke="#FFFFFF"
        strokeWidth="2.5"
      />
    </Diamond>
  ),
  pedestrian_crossing: (
    <Diamond>
      <StickFigure x={48} y={42} scale={1.05} />
    </Diamond>
  ),
  school_crossing: (
    <>
      <polygon points="50,6 92,37 77,90 23,90 8,37" fill="#FFD23F" stroke="#1D1F22" strokeWidth="3" strokeLinejoin="round" />
      <StickFigure x={40} y={48} scale={0.82} />
      <StickFigure x={62} y={52} scale={0.6} />
    </>
  ),
  deer_crossing: (
    <Diamond>
      <path
        d="M26 62 L38 47 L55 44 L63 33 L64 24 L68 22 L69 29 L73 26 L74 32 L68 37 L66 45 L72 60 L65 60 L58 51 L43 53 L40 68 L33 68 L35 54 L27 62 Z"
        fill="#1D1F22"
      />
      <path d="M64 24 L58 16 M68 22 L66 13" stroke="#1D1F22" strokeWidth="3" strokeLinecap="round" />
    </Diamond>
  ),
  slippery_when_wet: (
    <Diamond>
      <path d="M27 55 L34 42 L66 42 L73 55 L73 63 L27 63 Z" fill="#1D1F22" />
      <circle cx="38" cy="65" r="5" fill="#1D1F22" />
      <circle cx="62" cy="65" r="5" fill="#1D1F22" />
      <path d="M20 78 q6 -6 12 0 t12 0" fill="none" stroke="#1D1F22" strokeWidth="3" strokeLinecap="round" />
      <path d="M48 84 q6 -6 12 0 t12 0" fill="none" stroke="#1D1F22" strokeWidth="3" strokeLinecap="round" />
    </Diamond>
  ),
  hill_ahead: (
    <Diamond>
      <polygon points="18,72 82,72 82,30" fill="#1D1F22" />
      <path d="M26 64 L76 36" stroke="#FFD23F" strokeWidth="3" strokeLinecap="round" />
    </Diamond>
  ),
  lane_ends: (
    <Diamond>
      <line x1="39" y1="20" x2="39" y2="80" stroke="#1D1F22" strokeWidth="5" />
      <path d="M62 20 L62 46 L45 80" fill="none" stroke="#1D1F22" strokeWidth="5" strokeLinecap="round" />
    </Diamond>
  ),
  railway_crossing: (
    <>
      <g transform="rotate(45 50 50)">
        <rect x="43" y="10" width="14" height="80" fill="#FFFFFF" stroke="#1D1F22" strokeWidth="2.5" />
      </g>
      <g transform="rotate(-45 50 50)">
        <rect x="43" y="10" width="14" height="80" fill="#FFFFFF" stroke="#1D1F22" strokeWidth="2.5" />
      </g>
    </>
  ),
  bicycle_crossing: (
    <Diamond>
      <circle cx="35" cy="65" r="9.5" fill="none" stroke="#1D1F22" strokeWidth="4" />
      <circle cx="65" cy="65" r="9.5" fill="none" stroke="#1D1F22" strokeWidth="4" />
      <path d="M35 65 L47 45 L65 65 M47 45 L59 45 M47 45 L53 65" fill="none" stroke="#1D1F22" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </Diamond>
  ),
  school_zone: (
    <>
      <polygon points="50,6 92,37 77,90 23,90 8,37" fill="#00563E" stroke="#1D1F22" strokeWidth="3" strokeLinejoin="round" />
      <StickFigure x={40} y={48} scale={0.82} color="#FFFFFF" />
      <StickFigure x={62} y={52} scale={0.6} color="#FFFFFF" />
    </>
  ),
}

export default function SignImage({ signKey }: { signKey: string }) {
  const content = SIGNS[signKey]
  if (!content) return null
  return (
    <svg viewBox="0 0 100 100" className="w-28 h-28" role="img" aria-label={`Road sign: ${signKey.replace(/_/g, ' ')}`}>
      {content}
    </svg>
  )
}
