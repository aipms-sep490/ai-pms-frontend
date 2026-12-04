import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { AlertTriangle, ArrowLeft, Compass, Eye, Layers, Loader2, Maximize2, RefreshCw } from 'lucide-react'
import type { CampusRoomDetailDto } from '../types/campus-map.types'

type InteriorCameraMode = 'orbit' | 'top' | 'cutaway' | 'eye'

const CAMERA_PRESETS: Record<InteriorCameraMode, { pos: [number, number, number]; target: [number, number, number] }> = {
  orbit: { pos: [7.8, 6.2, 8.2], target: [0, 1.0, 0] },
  top: { pos: [0.01, 13.5, 0.2], target: [0, 0.5, 0] },
  cutaway: { pos: [8.8, 4.4, 7.6], target: [-0.6, 1.1, -0.8] },
  eye: { pos: [2.4, 1.62, 3.0], target: [-0.8, 1.35, -3.2] },
}

const InteriorCameraRig: React.FC<{ mode: InteriorCameraMode; resetTick: number }> = ({ mode, resetTick }) => {
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null)
  const { camera } = useThree()
  const animRef = useRef<{ active: boolean; pos: THREE.Vector3; target: THREE.Vector3 }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.orbit.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.orbit.target),
  })

  useEffect(() => {
    const p = CAMERA_PRESETS[mode]
    animRef.current = {
      active: true,
      pos: new THREE.Vector3(...p.pos),
      target: new THREE.Vector3(...p.target),
    }
  }, [mode, resetTick])

  useFrame((_, delta) => {
    const ctrl = controlsRef.current
    if (!ctrl || !animRef.current.active) return
    const alpha = Math.min(1, delta * 7)
    camera.position.lerp(animRef.current.pos, alpha)
    ctrl.target.lerp(animRef.current.target, alpha)
    if (
      camera.position.distanceTo(animRef.current.pos) < 0.08 &&
      ctrl.target.distanceTo(animRef.current.target) < 0.08
    ) {
      camera.position.copy(animRef.current.pos)
      ctrl.target.copy(animRef.current.target)
      animRef.current.active = false
    }
    ctrl.update()
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={1.5}
      maxDistance={22}
      maxPolarAngle={Math.PI / 2 - 0.03}
      onStart={() => {
        animRef.current.active = false
      }}
    />
  )
}

interface LoadedGlbSceneProps {
  url: string
  onLoaded: () => void
  onError: (msg: string) => void
}

const LoadedGlbScene: React.FC<LoadedGlbSceneProps> = ({ url, onLoaded, onError }) => {
  const [sceneObj, setSceneObj] = useState<THREE.Group | null>(null)

  useEffect(() => {
    let active = true
    const loader = new GLTFLoader()
    let loadedRoot: THREE.Group | null = null
    const createdMaterials: THREE.Material[] = []

    loader.load(
      url,
      (gltf) => {
        if (!active) return
        const root = gltf.scene

        root.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const geom = child.geometry as THREE.BufferGeometry
            if (!geom.attributes.normal) {
              geom.computeVertexNormals()
            }
            const hasVertexColors = Boolean(geom.attributes.color)
            const mat = new THREE.MeshStandardMaterial({
              vertexColors: hasVertexColors,
              color: hasVertexColors ? '#ffffff' : '#e2e8f0',
              roughness: 0.62,
              metalness: 0.06,
              side: THREE.DoubleSide,
            })
            createdMaterials.push(mat)
            child.material = mat
            child.castShadow = true
            child.receiveShadow = true
          }
        })

        loadedRoot = root
        setSceneObj(root)
        onLoaded()
      },
      undefined,
      (err) => {
        if (!active) return
        onError(err instanceof Error ? err.message : 'Không thể tải tệp mô hình GLB nội thất.')
      },
    )

    return () => {
      active = false
      if (loadedRoot) {
        loadedRoot.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.geometry?.dispose()
          }
        })
      }
      createdMaterials.forEach((m) => m.dispose())
    }
  }, [url, onLoaded, onError])

  if (!sceneObj) return null
  return <primitive object={sceneObj} />
}

interface CampusRoomInteriorViewerProps {
  detail: CampusRoomDetailDto
  onClose: () => void
  onSwitchTo2D: () => void
}

export const CampusRoomInteriorViewer: React.FC<CampusRoomInteriorViewerProps> = ({
  detail,
  onClose,
  onSwitchTo2D,
}) => {
  const room = detail.summary
  const [camMode, setCamMode] = useState<InteriorCameraMode>('orbit')
  const [resetTick, setResetTick] = useState(0)
  const [loading, setLoading] = useState(Boolean(room.modelAssetUrl))
  const [loadError, setLoadError] = useState<string | null>(null)
  const [retryKey, setRetryKey] = useState(0)

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 text-white backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`Nội thất 3D phòng ${room.code}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-4 py-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-white shadow hover:bg-orange-600 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại tầng {room.floorNumber} ({room.buildingCode})
          </button>
          <div>
            <h2 className="text-sm font-extrabold">
              Nội thất 3D — {room.code} • {room.name}
            </h2>
            <p className="text-xs text-slate-400">
              Sức chứa {room.capacity} chỗ • Tầng {room.floorNumber} ({detail.buildingName})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'orbit', label: 'Xoay 360°', icon: Compass },
              { id: 'top', label: 'Nhìn từ trên', icon: Layers },
              { id: 'cutaway', label: 'Góc mặt cắt', icon: Maximize2 },
              { id: 'eye', label: 'Góc tầm mắt', icon: Eye },
            ] as const
          ).map((btn) => {
            const Icon = btn.icon
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  setCamMode(btn.id)
                  setResetTick((t) => t + 1)
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  camMode === btn.id
                    ? 'bg-orange-500 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {btn.label}
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => setResetTick((t) => t + 1)}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Đặt lại
          </button>
        </div>
      </div>

      <div className="relative flex-1 overflow-hidden">
        {!room.modelAssetUrl ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-xl">
              <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
              <h3 className="mt-3 text-base font-bold text-white">Phòng chưa gắn mô hình nội thất 3D</h3>
              <p className="mt-2 text-xs text-slate-300 leading-relaxed">
                Phòng <strong>{room.code}</strong> hiện chưa được liên kết tệp GLB nội thất. Bạn có thể xem sơ đồ mặt
                bằng 2D của tầng {room.floorNumber} hoặc quay lại mô hình tòa nhà.
              </p>
              <div className="mt-5 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onSwitchTo2D()
                  }}
                  className="rounded-lg bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
                >
                  Mở sơ đồ mặt bằng 2D
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg border border-slate-600 bg-slate-800 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  Quay lại tầng {room.floorNumber}
                </button>
              </div>
            </div>
          </div>
        ) : loadError ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <div className="max-w-md rounded-2xl border border-rose-500/40 bg-slate-900 p-6">
              <AlertTriangle className="mx-auto h-9 w-9 text-rose-400" />
              <h3 className="mt-3 text-sm font-bold">Tải mô hình GLB thất bại</h3>
              <p className="mt-1.5 text-xs text-slate-400">{loadError}</p>
              <div className="mt-4 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setLoadError(null)
                    setLoading(true)
                    setRetryKey((k) => k + 1)
                  }}
                  className="rounded-lg bg-orange-500 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-orange-600 cursor-pointer"
                >
                  Thử tải lại
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {loading && (
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-slate-950/75">
                <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
                <p className="mt-2 text-xs font-semibold text-slate-200">
                  Đang tải mô hình nội thất 3D ({room.modelAssetCode})...
                </p>
              </div>
            )}

            <Canvas
              key={`${room.modelAssetUrl}-${retryKey}`}
              shadows
              dpr={[1, 1.75]}
              camera={{ position: CAMERA_PRESETS.orbit.pos, fov: 45, near: 0.1, far: 120 }}
            >
              <color attach="background" args={['#111827']} />
              <ambientLight intensity={0.75} />
              <hemisphereLight args={['#f8fafc', '#334155', 0.65]} />
              <directionalLight position={[6, 12, 8]} intensity={1.35} castShadow shadow-mapSize={[1024, 1024]} />
              <directionalLight position={[-6, 8, -5]} intensity={0.45} color="#fed7aa" />

              <gridHelper args={[18, 18, '#334155', '#1e293b']} position={[0, -0.2, 0]} />

              <LoadedGlbScene
                url={room.modelAssetUrl}
                onLoaded={() => setLoading(false)}
                onError={(msg) => {
                  setLoadError(msg)
                  setLoading(false)
                }}
              />

              <InteriorCameraRig mode={camMode} resetTick={resetTick} />
            </Canvas>

            <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
              <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-2 text-xs backdrop-blur">
                <span className="font-bold text-orange-400">Trang thiết bị phòng:</span>
                {detail.equipment.slice(0, 4).map((eq) => (
                  <span key={eq.id} className="rounded bg-slate-800 px-2 py-0.5 text-slate-200">
                    {eq.name} (×{eq.quantity})
                  </span>
                ))}
              </div>
              <div className="rounded-xl border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-300 backdrop-blur">
                Kéo để xoay 360° • Cuộn để Zoom • Giữ chuột phải để Pan
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
