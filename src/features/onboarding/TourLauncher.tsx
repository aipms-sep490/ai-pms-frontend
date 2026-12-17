import { TOUR_ANCHOR } from './tour-anchors'
import { useTour } from './tour-context'

/** Header control that (re)opens the guided tour. Anchors the tour's own
 * "replay" step via data-tour={TOUR_ANCHOR.help}. Renders nothing for roles without a script. */
export function TourLauncher() {
  const { hasTour, startTour, isActive, label, guideId } = useTour()
  if (!hasTour) return null
  return (
    <button
      type="button"
      data-tour={TOUR_ANCHOR.help}
      data-guide-id={guideId ?? undefined}
      onClick={() => startTour('manual')}
      aria-haspopup="dialog"
      aria-expanded={isActive}
      aria-label={label ? `Mở ${label.toLowerCase()}` : 'Hướng dẫn'}
      title="Hướng dẫn"
      className="tour-launcher ws-icon-btn"
    >
      <span className="material-symbols-outlined text-[19px] shrink-0" aria-hidden="true">help</span>
      <span className="sr-only">Hướng dẫn</span>
    </button>
  )
}
