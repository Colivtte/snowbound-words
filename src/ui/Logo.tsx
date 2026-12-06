export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="mark">
      {/* Outer double stamp ring (from H.z Observer seal) */}
      <circle cx="32" cy="32" r="30.2" fill="none" stroke="currentColor" strokeWidth="1.9" />
      <circle cx="32" cy="32" r="27.3" fill="none" stroke="currentColor" strokeWidth="0.9" opacity=".6" />

      {/* Camera aperture / iris blades ring (counter-rotates gently on hover) */}
      <g className="mark-iris" fill="none" stroke="var(--sage)" strokeLinecap="round">
        <circle cx="32" cy="32" r="24.6" strokeWidth="1.15" opacity=".82" />
        <path
          d="M56.6 32 44.4 44.4M49.4 49.4 32 49.6M32 56.6 19.6 44.4M14.6 49.4 14.4 32M7.4 32 19.6 19.6M14.6 14.6 32 14.4M32 7.4 44.4 19.6M49.4 14.6 49.6 32"
          strokeWidth="1.25"
          opacity=".85"
        />
      </g>

      {/* Compass subtle east-west cross axis & dotted dial */}
      <path d="M8.5 32 32 29 55.5 32 32 35Z" fill="currentColor" opacity=".24" />
      <circle cx="32" cy="32" r="18.2" fill="none" stroke="currentColor" strokeWidth="0.9" strokeDasharray="1.4 3.1" opacity=".48" />

      {/* Original animated compass needle (preserves spring hover & boot seek animation) */}
      <g className="mark-needle">
        <path d="M32 4.2 37.2 32 32 59.8 26.8 32Z" fill="currentColor" opacity=".92" />
        <path d="M32 4.2 37.2 32H26.8Z" fill="var(--terra)" />
      </g>

      {/* Center medallion framing the HZ Observer & Record-Keeper monogram */}
      <circle cx="32" cy="32" r="14.5" fill="var(--paper)" stroke="var(--sage)" strokeWidth="1.3" />

      {/* HZ Monogram: filmstrip/ladder H + flowing curve + Z with envelope motif */}
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        {/* H left rail-ladder stem */}
        <path d="M21.2 24.4V39.6M23.8 24.4V39.6" strokeWidth="1.35" />
        <path d="M21.2 27.2H23.8M21.2 30.2H23.8M21.2 36.8H23.8" strokeWidth="1.05" opacity=".85" />
        {/* H flowing ribbon crossbar into right stem */}
        <path d="M21.8 34.4C24.4 31.8 27.2 32.6 29.4 26.8V39.6" strokeWidth="1.7" />
        {/* Z letterform */}
        <path d="M32.4 28.2H41.6L32.6 39.2H42.2" strokeWidth="1.75" />
        {/* Miniature envelope tucked under Z */}
        <path d="M35.6 34.6H42.4V39.2H35.6Z" strokeWidth="1.05" opacity=".78" />
        <path d="M35.8 34.8 39 37.2 42.2 34.8" strokeWidth="1.05" opacity=".78" />
      </g>

      {/* Signature 4-point golden sparkle star above Z */}
      <path
        className="mark-star"
        d="M39.4 19.6 40.3 22.3 43 23.2 40.3 24.1 39.4 26.8 38.5 24.1 35.8 23.2 38.5 22.3Z"
        fill="var(--ochre)"
      />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="logo">
      <Mark size={compact ? 30 : 36} />
      <span className="logo-text">
        <b>雪笺</b>
        {!compact && <small>Snowbound Words</small>}
      </span>
    </span>
  );
}
