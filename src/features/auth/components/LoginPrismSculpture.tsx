/**
 * Architectural 5-prism glass light-sculpture echoing the slanted 5-tile rhythm of the AIPMS emblem.
 * Pure inline SVG using canonical CSS color tokens only (no raster assets, no fake in-app telemetry).
 */
interface PrismSpec {
  id: string
  x: number
  y: number
  height: number
  topToken: string
  bottomToken: string
  sideToken: string
  glowToken: string
  faceOpacityTop: number
  faceOpacityBottom: number
}

const SLAB_WIDTH = 132
const SLAB_RADIUS = 28
const EXTRUDE_X = 24
const EXTRUDE_Y = -20

// Exact tangent offsets on r=28 corner arcs perpendicular to extrusion vector (24, -20)
const TANGENT_X = 10.1
const TANGENT_Y = 6.5

const PRISMS: readonly PrismSpec[] = [
  {
    id: 'prism-1',
    x: 96,
    y: 252,
    height: 248,
    topToken: 'var(--color-primary)',
    bottomToken: 'var(--color-brand-navy)',
    sideToken: 'var(--color-primary-hover)',
    glowToken: 'var(--color-primary)',
    faceOpacityTop: 0.78,
    faceOpacityBottom: 0.42,
  },
  {
    id: 'prism-2',
    x: 252,
    y: 184,
    height: 292,
    topToken: 'var(--color-brand-orange)',
    bottomToken: 'var(--color-brand-navy)',
    sideToken: 'var(--color-brand-orange)',
    glowToken: 'var(--color-brand-orange)',
    faceOpacityTop: 0.88,
    faceOpacityBottom: 0.36,
  },
  {
    id: 'prism-3',
    x: 408,
    y: 108,
    height: 340,
    topToken: 'var(--color-assistant-accent)',
    bottomToken: 'var(--color-primary-hover)',
    sideToken: 'var(--color-primary)',
    glowToken: 'var(--color-assistant-accent)',
    faceOpacityTop: 0.9,
    faceOpacityBottom: 0.48,
  },
  {
    id: 'prism-4',
    x: 564,
    y: 184,
    height: 292,
    topToken: 'var(--color-brand-teal)',
    bottomToken: 'var(--color-chat-deep)',
    sideToken: 'var(--color-chat-primary)',
    glowToken: 'var(--color-brand-teal)',
    faceOpacityTop: 0.84,
    faceOpacityBottom: 0.42,
  },
  {
    id: 'prism-5',
    x: 720,
    y: 252,
    height: 248,
    topToken: 'var(--color-primary)',
    bottomToken: 'var(--color-brand-navy)',
    sideToken: 'var(--color-primary-hover)',
    glowToken: 'var(--color-primary)',
    faceOpacityTop: 0.78,
    faceOpacityBottom: 0.42,
  },
]

export function LoginPrismSculpture() {
  return (
    <svg
      className="login-prism-svg"
      viewBox="0 0 980 620"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {/* Soft radial backlight behind the sculpture (zero clipped hard edges) */}
        <radialGradient id="login-stage-aura" cx="50%" cy="48%" r="48%">
          <stop offset="0%" style={{ stopColor: 'var(--color-assistant-accent)' }} stopOpacity={0.22} />
          <stop offset="45%" style={{ stopColor: 'var(--color-primary)' }} stopOpacity={0.1} />
          <stop offset="100%" style={{ stopColor: 'var(--color-brand-navy)' }} stopOpacity={0} />
        </radialGradient>

        {/* Crisp glass specular rim gradient (bright upper-left catching light, fading to lower-right) */}
        <linearGradient id="login-glass-rim" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" style={{ stopColor: 'var(--color-on-navy)' }} stopOpacity={0.68} />
          <stop offset="35%" style={{ stopColor: 'var(--color-on-navy)' }} stopOpacity={0.2} />
          <stop offset="100%" style={{ stopColor: 'var(--color-on-navy)' }} stopOpacity={0.04} />
        </linearGradient>

        {/* Internal frosted sheen sweep */}
        <linearGradient id="login-glass-sheen" x1="0%" y1="0%" x2="85%" y2="75%">
          <stop offset="0%" style={{ stopColor: 'var(--color-on-navy)' }} stopOpacity={0.24} />
          <stop offset="45%" style={{ stopColor: 'var(--color-on-navy)' }} stopOpacity={0.05} />
          <stop offset="100%" style={{ stopColor: 'var(--color-on-navy)' }} stopOpacity={0} />
        </linearGradient>

        {/* Ground plane hairline fade */}
        <linearGradient id="login-horizon-line" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" style={{ stopColor: 'var(--color-on-navy)' }} stopOpacity={0} />
          <stop offset="22%" style={{ stopColor: 'var(--color-on-navy)' }} stopOpacity={0.14} />
          <stop offset="50%" style={{ stopColor: 'var(--color-assistant-accent)' }} stopOpacity={0.28} />
          <stop offset="78%" style={{ stopColor: 'var(--color-on-navy)' }} stopOpacity={0.14} />
          <stop offset="100%" style={{ stopColor: 'var(--color-on-navy)' }} stopOpacity={0} />
        </linearGradient>

        {/* Soft blur filters for grounded light pools and atmospheric glow */}
        <filter id="login-glow-blur" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="28" />
        </filter>
        <filter id="login-shadow-blur" x="-30%" y="-60%" width="160%" height="220%">
          <feGaussianBlur stdDeviation="16" />
        </filter>

        {PRISMS.map((prism) => (
          <g key={`defs-${prism.id}`}>
            <linearGradient id={`${prism.id}-face`} x1="10%" y1="0%" x2="90%" y2="100%">
              <stop offset="0%" style={{ stopColor: prism.topToken }} stopOpacity={prism.faceOpacityTop} />
              <stop offset="58%" style={{ stopColor: prism.sideToken }} stopOpacity={0.58} />
              <stop offset="100%" style={{ stopColor: prism.bottomToken }} stopOpacity={prism.faceOpacityBottom} />
            </linearGradient>

            <linearGradient id={`${prism.id}-side`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" style={{ stopColor: prism.topToken }} stopOpacity={0.42} />
              <stop offset="50%" style={{ stopColor: prism.sideToken }} stopOpacity={0.26} />
              <stop offset="100%" style={{ stopColor: 'var(--color-brand-navy)' }} stopOpacity={0.68} />
            </linearGradient>

            <clipPath id={`${prism.id}-clip`}>
              <rect x={0} y={0} width={SLAB_WIDTH} height={prism.height} rx={SLAB_RADIUS} />
            </clipPath>
          </g>
        ))}
      </defs>

      {/* Soft diffused radial backlight behind the 5 glass monoliths */}
      <ellipse cx="490" cy="308" rx="430" ry="270" fill="url(#login-stage-aura)" />

      {/* Subtle architectural horizon lines */}
      <line x1="60" y1="546" x2="920" y2="546" stroke="url(#login-horizon-line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <line x1="130" y1="576" x2="850" y2="576" stroke="url(#login-horizon-line)" strokeWidth="1" opacity="0.4" vectorEffect="non-scaling-stroke" />

      {/* Grounded colored light reflections beneath the 5 suspended prisms */}
      <g filter="url(#login-glow-blur)" opacity="0.52">
        {PRISMS.map((prism) => (
          <ellipse
            key={`glow-${prism.id}`}
            cx={prism.x + SLAB_WIDTH * 0.42}
            cy={536}
            rx={74}
            ry={22}
            style={{ fill: prism.glowToken }}
          />
        ))}
      </g>

      {/* Crisp elongated cast shadows on the architectural floor */}
      <g filter="url(#login-shadow-blur)" opacity="0.6">
        {PRISMS.map((prism) => (
          <ellipse
            key={`shadow-${prism.id}`}
            cx={prism.x + SLAB_WIDTH * 0.44}
            cy={548}
            rx={62}
            ry={11}
            style={{ fill: 'var(--color-brand-navy)' }}
          />
        ))}
      </g>

      {/* Five suspended 3D extruded glass prisms (back-to-front order) */}
      <g transform="translate(48, 0) skewX(-10)">
        {PRISMS.map((prism) => {
          const bridgePath = [
            `M ${TANGENT_X} ${TANGENT_Y}`,
            `L ${TANGENT_X + EXTRUDE_X} ${TANGENT_Y + EXTRUDE_Y}`,
            `L ${SLAB_WIDTH - TANGENT_X + EXTRUDE_X} ${prism.height - TANGENT_Y + EXTRUDE_Y}`,
            `L ${SLAB_WIDTH - TANGENT_X} ${prism.height - TANGENT_Y}`,
            'Z',
          ].join(' ')

          return (
            <g key={prism.id} transform={`translate(${prism.x}, ${prism.y})`}>
              {/* 3D extruded back plate + tangent bridge wall */}
              <rect
                x={EXTRUDE_X}
                y={EXTRUDE_Y}
                width={SLAB_WIDTH}
                height={prism.height}
                rx={SLAB_RADIUS}
                fill={`url(#${prism.id}-side)`}
                stroke="url(#login-glass-rim)"
                strokeWidth="1"
                strokeOpacity="0.32"
                vectorEffect="non-scaling-stroke"
              />
              <path d={bridgePath} fill={`url(#${prism.id}-side)`} />

              {/* Darkened glass core backing so translucent front feels substantial */}
              <rect
                x={0}
                y={0}
                width={SLAB_WIDTH}
                height={prism.height}
                rx={SLAB_RADIUS}
                style={{ fill: 'var(--color-brand-navy)' }}
                fillOpacity={0.72}
              />

              {/* Front luminous glass face */}
              <rect
                x={0}
                y={0}
                width={SLAB_WIDTH}
                height={prism.height}
                rx={SLAB_RADIUS}
                fill={`url(#${prism.id}-face)`}
              />

              {/* Clipped internal diagonal glass reflection & subtle vertical refraction rib */}
              <g clipPath={`url(#${prism.id}-clip)`}>
                <polygon
                  points={`-10,-10 ${SLAB_WIDTH + 10},-10 ${SLAB_WIDTH + 10},${prism.height * 0.34} -10,${prism.height * 0.62}`}
                  fill="url(#login-glass-sheen)"
                />
                <rect
                  x={14}
                  y={16}
                  width={3}
                  height={prism.height - 32}
                  rx={1.5}
                  style={{ fill: 'var(--color-on-navy)' }}
                  fillOpacity={0.14}
                />
              </g>

              {/* Precision beveled glass edge stroke */}
              <rect
                x={0.5}
                y={0.5}
                width={SLAB_WIDTH - 1}
                height={prism.height - 1}
                rx={SLAB_RADIUS}
                fill="none"
                stroke="url(#login-glass-rim)"
                strokeWidth="1.25"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )
        })}
      </g>
    </svg>
  )
}
