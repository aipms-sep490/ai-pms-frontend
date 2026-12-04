export const FPT_DANANG_GEO_CENTER = {
  lat: 15.96889,
  lng: 108.26089,
  campusRadiusM: 320,
  googleMapsUrl: 'https://www.google.com/maps/dir/?api=1&destination=15.96889,108.26089&travelmode=driving',
}

export interface CampusGeoProjectionResult {
  insideCampus: boolean
  distanceToCampusM: number
  x: number
  z: number
  nearestAnchorId: string
  nearestAnchorLabel: string
}

const OUTDOOR_ANCHORS = [
  { id: 'nav-gate-main', label: 'Cổng chính Đại học FPT Đà Nẵng', x: 8, z: 34 },
  { id: 'nav-plaza-center', label: 'Quảng trường chữ FPT University', x: 0, z: 24 },
  { id: 'nav-alpha-entry', label: 'Sảnh chính Tòa Alpha', x: 24, z: 18 },
  { id: 'nav-gamma-entry', label: 'Sảnh chính Tòa Gamma', x: -24, z: 20 },
]

export function haversineDistanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2)
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

export function projectGpsToCampus3D(lat: number, lng: number): CampusGeoProjectionResult {
  const distM = haversineDistanceM(lat, lng, FPT_DANANG_GEO_CENTER.lat, FPT_DANANG_GEO_CENTER.lng)
  const metersPerDegLat = 111320
  const metersPerDegLng = 111320 * Math.cos((FPT_DANANG_GEO_CENTER.lat * Math.PI) / 180)

  const rawX = (lng - FPT_DANANG_GEO_CENTER.lng) * metersPerDegLng
  const rawZ = -(lat - FPT_DANANG_GEO_CENTER.lat) * metersPerDegLat
  const clampedX = Math.max(-55, Math.min(55, Math.round(rawX * 10) / 10))
  const clampedZ = Math.max(-35, Math.min(42, Math.round(rawZ * 10) / 10))
  const insideCampus = distM <= FPT_DANANG_GEO_CENTER.campusRadiusM

  let nearest = OUTDOOR_ANCHORS[0]
  let bestD = Infinity
  for (const a of OUTDOOR_ANCHORS) {
    const d = Math.hypot(a.x - clampedX, a.z - clampedZ)
    if (d < bestD) {
      bestD = d
      nearest = a
    }
  }

  return {
    insideCampus,
    distanceToCampusM: Math.round(distM),
    x: insideCampus ? clampedX : OUTDOOR_ANCHORS[0].x,
    z: insideCampus ? clampedZ : OUTDOOR_ANCHORS[0].z,
    nearestAnchorId: insideCampus ? nearest.id : OUTDOOR_ANCHORS[0].id,
    nearestAnchorLabel: insideCampus ? nearest.label : OUTDOOR_ANCHORS[0].label,
  }
}

export function formatDistanceVi(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${(meters / 1000).toFixed(1)} km`
}
