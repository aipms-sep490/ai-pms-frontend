import './brand-logo.css'

/** Transparent, tightly cropped AIPMS wordmark rendered at native aspect ratio. */
export function BrandLogo({ className = '' }: { className?: string }) {
  return (
    <img
      src="/aipms-logo.png"
      alt="AIPMS"
      width={146}
      height={33}
      decoding="async"
      draggable={false}
      className={`aipms-brand-logo ${className}`.trim()}
    />
  )
}
