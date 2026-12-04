import React, { useEffect, useState } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Camera, Compass, Eye, ImageOff, Info, X } from 'lucide-react'
import type { CampusRoomImageDto } from '../types/campus-map.types'

const EquirectangularSphere: React.FC<{ url: string }> = ({ url }) => {
  const [texture, setTexture] = useState<THREE.Texture | null>(null)

  useEffect(() => {
    const loader = new THREE.TextureLoader()
    let tex: THREE.Texture | null = null
    loader.load(url, (loaded) => {
      loaded.colorSpace = THREE.SRGBColorSpace
      tex = loaded
      setTexture(loaded)
    })
    return () => {
      tex?.dispose()
    }
  }, [url])

  if (!texture) return null
  return (
    <mesh scale={[-1, 1, 1]}>
      <sphereGeometry args={[20, 48, 32]} />
      <meshBasicMaterial map={texture} side={THREE.BackSide} />
    </mesh>
  )
}

interface CampusRoomImageGalleryProps {
  roomCode: string
  images: CampusRoomImageDto[]
  onOpenCampusReferences: () => void
}

export const CampusRoomImageGallery: React.FC<CampusRoomImageGalleryProps> = ({
  roomCode,
  images,
  onOpenCampusReferences,
}) => {
  const [lightboxImage, setLightboxImage] = useState<CampusRoomImageDto | null>(null)
  const [panoramaImage, setPanoramaImage] = useState<CampusRoomImageDto | null>(null)
  const [brokenIds, setBrokenIds] = useState<Record<number, boolean>>({})

  if (images.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 text-center">
        <ImageOff className="mx-auto h-5 w-5 text-slate-400" />
        <p className="mt-1 text-xs font-bold text-slate-700">Chưa có ảnh thực tế cho phòng {roomCode}</p>
        <button
          type="button"
          onClick={onOpenCampusReferences}
          className="mt-2 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-orange-300 hover:text-orange-600 cursor-pointer"
        >
          <Info className="h-3 w-3" />
          Xem ảnh khuôn viên trường
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {images.map((img) => {
          const isBroken = Boolean(brokenIds[img.id])
          return (
            <div key={img.id} className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              {isBroken ? (
                <div className="flex h-24 flex-col items-center justify-center p-2 text-center text-xs text-slate-500">
                  <ImageOff className="h-4 w-4 text-slate-400 mb-1" />
                  Lỗi tải ảnh
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => (img.is360Equirectangular ? setPanoramaImage(img) : setLightboxImage(img))}
                  className="block w-full text-left cursor-pointer"
                >
                  <img
                    src={img.url}
                    alt={img.caption || `Ảnh phòng ${roomCode}`}
                    onError={() => setBrokenIds((prev) => ({ ...prev, [img.id]: true }))}
                    className="h-24 w-full object-cover transition group-hover:scale-105"
                  />
                </button>
              )}

              <div className="p-1.5 bg-white">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate text-xs font-bold text-slate-800">{img.caption}</span>
                  {img.is360Equirectangular && (
                    <button
                      type="button"
                      onClick={() => setPanoramaImage(img)}
                      className="shrink-0 inline-flex items-center gap-0.5 rounded bg-orange-500 px-1.5 py-0.5 text-xs font-bold text-white cursor-pointer"
                    >
                      <Compass className="h-2.5 w-2.5" /> 360°
                    </button>
                  )}
                </div>
                <div className="mt-0.5 flex items-center justify-between text-xs text-slate-500">
                  <span className="inline-flex items-center gap-0.5">
                    <Camera className="h-2.5 w-2.5" /> {img.cameraAngle}
                  </span>
                  <span className="rounded border border-emerald-200 bg-emerald-50 px-1 text-emerald-700">
                    {img.verificationStatus === 'verified' ? 'Thực tế' : 'Tham khảo'}
                  </span>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-3xl w-full overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">{lightboxImage.caption}</h4>
                <p className="text-xs text-slate-500">
                  Góc chụp: {lightboxImage.cameraAngle} • Nguồn: {lightboxImage.sourceReference}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.caption}
              className="max-h-[70vh] w-full object-contain bg-slate-900"
            />
          </div>
        </div>
      )}

      {panoramaImage && (
        <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-white">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-orange-400" />
              <span className="text-sm font-bold">Ảnh Panorama 360° — {panoramaImage.caption}</span>
            </div>
            <button
              type="button"
              onClick={() => setPanoramaImage(null)}
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold hover:bg-slate-700 cursor-pointer"
            >
              Đóng 360°
            </button>
          </div>
          <div className="flex-1">
            <Canvas camera={{ position: [0, 0, 0.1], fov: 75 }}>
              <EquirectangularSphere url={panoramaImage.url} />
              <OrbitControls enableZoom={false} enablePan={false} rotateSpeed={-0.5} />
            </Canvas>
          </div>
        </div>
      )}
    </div>
  )
}
