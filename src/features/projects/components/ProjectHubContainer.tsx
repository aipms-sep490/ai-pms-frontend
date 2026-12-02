import { useCallback, useEffect, useState } from 'react'
import {
  addPinnedResource,
  getInternalHeatmap,
  getProjectHealthPulse,
  listAnchoredComments,
  listPinnedResources,
  resolveAnchoredComment,
  type AnchoredComment,
  type InternalContributionHeatmap,
  type PinnedResource,
  type ProjectHealthPulse,
} from '../api/project-hub-api'
import { ProjectHubPanel } from './ProjectHubPanel'

export function ProjectHubContainer({
  projectId,
  gateCode = 'G1',
  canPin = false,
  canResolve = false,
}: {
  projectId: number
  gateCode?: string
  canPin?: boolean
  canResolve?: boolean
}) {
  const [pinnedResources, setPinnedResources] = useState<PinnedResource[]>([])
  const [anchoredComments, setAnchoredComments] = useState<AnchoredComment[]>([])
  const [heatmap, setHeatmap] = useState<InternalContributionHeatmap | null>(null)
  const [healthPulse, setHealthPulse] = useState<ProjectHealthPulse | null>(null)
  const [loaded, setLoaded] = useState(false)

  const load = useCallback(async (signal?: AbortSignal) => {
    const [pins, comments, map, pulse] = await Promise.all([
      listPinnedResources(projectId, signal).catch(() => null),
      listAnchoredComments(projectId, gateCode, signal).catch(() => null),
      getInternalHeatmap(projectId, 4, signal).catch(() => null),
      getProjectHealthPulse(projectId, signal).catch(() => null),
    ])
    if (signal?.aborted) return
    if (pins) setPinnedResources(pins)
    if (comments) setAnchoredComments(comments)
    if (map) setHeatmap(map)
    if (pulse) setHealthPulse(pulse)
    setLoaded(Boolean(pins || comments || map || pulse))
  }, [projectId, gateCode])

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => { controller.abort() }
  }, [load])

  if (!loaded || !heatmap) return null

  return (
    <ProjectHubPanel
      pinnedResources={pinnedResources}
      anchoredComments={anchoredComments}
      heatmap={heatmap}
      healthPulse={healthPulse}
      onAddPinnedResource={canPin ? async (input) => {
        const added = await addPinnedResource(projectId, input)
        setPinnedResources((prev) => [added, ...prev])
      } : undefined}
      onResolveComment={canResolve ? async (commentId) => {
        const updated = await resolveAnchoredComment(projectId, gateCode, commentId)
        setAnchoredComments((prev) => prev.map((c) => (c.id === commentId ? updated : c)))
      } : undefined}
    />
  )
}

export function ProjectHeatmapCompact({ projectId }: { projectId: number }) {
  const [heatmap, setHeatmap] = useState<InternalContributionHeatmap | null>(null)

  useEffect(() => {
    let active = true
    void getInternalHeatmap(projectId, 4)
      .then((res) => { if (active) setHeatmap(res) })
      .catch(() => { /* optional reference */ })
    return () => { active = false }
  }, [projectId])

  if (!heatmap || heatmap.members.length === 0) return null

  return (
    <div className="space-y-2 rounded-lg border border-hairline bg-canvas p-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <h4 className="text-xs font-bold text-ink">Nhịp độ đóng góp ({heatmap.weeks} tuần gần nhất)</h4>
        {heatmap.silentMemberIds.length > 0 && (
          <span className="rounded border border-status-warning-border bg-status-warning-bg px-2 py-0.5 text-xs font-semibold text-status-warning-text">
            {heatmap.silentMemberIds.length} thành viên chưa có hoạt động &gt; 10 ngày
          </span>
        )}
      </div>
      <div className="space-y-1.5">
        {heatmap.members.map((m) => (
          <div key={m.userId} className="rounded border border-hairline bg-card px-2.5 py-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <strong className="truncate text-ink">{m.fullName}</strong>
              <span className="font-mono font-semibold text-primary">Tổng: {m.totalActions}</span>
            </div>
            {m.isSilentMember && (
              <p className="mt-0.5 text-xs font-semibold text-status-warning-text">
                Cần hỗ trợ — chưa có hoạt động &gt; 10 ngày
              </p>
            )}
            <div className="mt-1 flex flex-wrap gap-1">
              {m.weeklyCounts.map((count, idx) => (
                <span key={idx} className="rounded border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-xs text-ink-soft">
                  T{idx + 1}: {count}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
