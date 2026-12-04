import React from 'react'
import { Html } from '@react-three/drei'
import type { CampusRoomSummaryDto } from '../../types/campus-map.types'
import { resolveRoomVisualStyle } from '../../utils/room-colors'

interface RoomLabelProps {
  room: CampusRoomSummaryDto
  isSelected: boolean
  isHovered: boolean
  canViewConflicts: boolean
  position: [number, number, number]
  onSelect: () => void
}

export const RoomLabel: React.FC<RoomLabelProps> = React.memo(
  ({ room, isSelected, isHovered, canViewConflicts, position, onSelect }) => {
    const showConflict = canViewConflicts && Boolean(room.status?.hasConflict)
    const visual = resolveRoomVisualStyle(room.status ? { ...room.status, hasConflict: showConflict } : undefined)
    const isMyRoom = room.status?.assignmentState === 'ASSIGNED_TO_ME'

    return (
      <Html
        position={position}
        center
        distanceFactor={32}
        zIndexRange={isSelected || isHovered ? [40, 20] : [15, 0]}
        style={{ pointerEvents: 'auto' }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onSelect()
          }}
          title={`${room.code} — ${room.name} (${visual.labelVi})`}
          className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-bold shadow-md transition-transform whitespace-nowrap border cursor-pointer select-none ${
            isSelected
              ? 'scale-110 ring-2 ring-orange-500 bg-slate-900 text-white border-orange-400'
              : isHovered
                ? 'scale-105 bg-white text-slate-900 border-orange-400'
                : isMyRoom
                  ? 'bg-blue-600 text-white border-blue-200'
                  : 'bg-white/95 text-slate-800 border-slate-300'
          }`}
        >
          <span
            className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full text-xs font-extrabold text-white shrink-0"
            style={{ backgroundColor: visual.fillHex }}
          >
            {visual.shortIcon}
          </span>
          <span>{room.code}</span>
          {showConflict && (
            <span className="text-amber-400 font-black" aria-label="Xung đột lịch">
              !
            </span>
          )}
        </button>
      </Html>
    )
  },
)

RoomLabel.displayName = 'RoomLabel'
