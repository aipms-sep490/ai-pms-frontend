import React, { useEffect, useRef, useState } from 'react'
import { Loader2, MapPin, Search, X } from 'lucide-react'
import { campusMapApi } from '../api/campus-map.api'
import { useCampusMapStore } from '../store/useCampusMapStore'
import type { CampusSearchRoomHitDto } from '../types/campus-map.types'
import { resolveRoomVisualStyle } from '../utils/room-colors'

export const CampusRoomSearch: React.FC = () => {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<CampusSearchRoomHitDto[]>([])
  const [activeIdx, setActiveIdx] = useState(0)
  const containerRef = useRef<HTMLDivElement>(null)

  const date = useCampusMapStore((s) => s.date)
  const semesterId = useCampusMapStore((s) => s.semesterId)
  const periodId = useCampusMapStore((s) => s.periodId)
  const focusRoomHierarchy = useCampusMapStore((s) => s.focusRoomHierarchy)

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  useEffect(() => {
    const trimmed = query.trim()
    if (!trimmed) {
      setResults([])
      return
    }
    const timer = setTimeout(() => {
      setLoading(true)
      campusMapApi
        .searchRooms({ q: trimmed, date, semesterId, periodId })
        .then((hits) => {
          setResults(hits.slice(0, 12))
          setActiveIdx(0)
        })
        .catch(() => {
          setResults([])
        })
        .finally(() => {
          setLoading(false)
        })
    }, 180)
    return () => clearTimeout(timer)
  }, [query, date, semesterId, periodId])

  const handleSelectResult = async (item: CampusSearchRoomHitDto) => {
    setOpen(false)
    setQuery(item.code)
    await focusRoomHierarchy(item.buildingId, item.floorId, item.id)
  }

  return (
    <div ref={containerRef} className="relative w-full max-w-xs">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
        <input
          type="text"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActiveIdx((i) => Math.min(results.length - 1, i + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActiveIdx((i) => Math.max(0, i - 1))
            } else if (e.key === 'Enter' && results[activeIdx]) {
              e.preventDefault()
              void handleSelectResult(results[activeIdx])
            } else if (e.key === 'Escape') {
              setOpen(false)
            }
          }}
          placeholder="Tìm mã phòng, tên phòng (VD: AL-401, GM-202)..."
          aria-label="Tìm kiếm phòng"
          className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-7 text-xs text-slate-900 placeholder:text-slate-400 focus:border-orange-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-orange-500/20"
        />
        {loading ? (
          <Loader2 className="absolute right-2.5 h-3.5 w-3.5 animate-spin text-orange-500" />
        ) : (
          query && (
            <button
              type="button"
              onClick={() => {
                setQuery('')
                setResults([])
              }}
              aria-label="Xóa tìm kiếm"
              className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )
        )}
      </div>

      {open && query.trim().length > 0 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
          {results.length === 0 && !loading ? (
            <div className="px-3 py-4 text-center text-xs text-slate-500">
              Không tìm thấy phòng phù hợp với &ldquo;{query}&rdquo;.
            </div>
          ) : (
            results.map((r, idx) => {
              const visual = resolveRoomVisualStyle(r.status)
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    void handleSelectResult(r)
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition cursor-pointer ${
                    idx === activeIdx ? 'bg-orange-50' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-xs font-bold text-white"
                        style={{ backgroundColor: visual.fillHex }}
                      >
                        {visual.shortIcon}
                      </span>
                      <span className="text-xs font-extrabold text-slate-900">{r.code}</span>
                      <span className="truncate text-xs text-slate-600">{r.name}</span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-0.5">
                        <MapPin className="h-2.5 w-2.5" /> {r.buildingCode} • Tầng {r.floorNumber}
                      </span>
                      <span>• {r.capacity} chỗ</span>
                      <span>• {visual.labelVi}</span>
                    </div>
                  </div>
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}
