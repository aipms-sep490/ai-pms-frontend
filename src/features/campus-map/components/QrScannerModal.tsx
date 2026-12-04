import React, { useEffect, useRef, useState } from 'react'
import { Camera, CheckCircle2, QrCode, X } from 'lucide-react'

interface QrScannerModalProps {
  open: boolean
  onClose: () => void
  onDetected: (qrCode: string) => void
}

const SAMPLE_CAMPUS_QRS = [
  { code: 'FPTDN-GATE-01', label: 'Cổng chính FPT Đà Nẵng' },
  { code: 'FPTDN-ALPHA-00', label: 'Sảnh chính Tòa Alpha (T1)' },
  { code: 'FPTDN-AL-F3-E', label: 'Thang máy Tòa Alpha (Tầng 3)' },
  { code: 'FPTDN-BRIDGE-AL', label: 'Đầu Cầu nối cam (Alpha T3)' },
  { code: 'FPTDN-GAMMA-00', label: 'Sảnh chính Tòa Gamma (T1)' },
  { code: 'FPTDN-GM-F2-E', label: 'Thang máy Tòa Gamma (Tầng 2)' },
]

export const QrScannerModal: React.FC<QrScannerModalProps> = ({ open, onClose, onDetected }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [manualCode, setManualCode] = useState('')

  useEffect(() => {
    if (!open) return

    let stream: MediaStream | null = null
    let rafId = 0
    let stopped = false

    const startCamera = async () => {
      setCameraError(null)
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Trình duyệt không hỗ trợ mở Camera. Bạn có thể nhập hoặc chọn điểm QR bên dưới.')
        return
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        })
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
          setCameraActive(true)
        }

        const DetectorCtor = (
          window as unknown as {
            BarcodeDetector?: new (opts?: { formats?: string[] }) => {
              detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>
            }
          }
        ).BarcodeDetector

        if (!DetectorCtor) {
          setCameraError(
            'Camera đã bật nhưng trình duyệt chưa hỗ trợ tự giải mã QR — hãy chọn nhanh mốc QR hoặc nhập mã bên dưới.',
          )
          return
        }

        const detector = new DetectorCtor({ formats: ['qr_code'] })
        const scanLoop = async () => {
          if (stopped || !videoRef.current) return
          try {
            const codes = await detector.detect(videoRef.current)
            if (codes.length > 0 && codes[0].rawValue) {
              const raw = codes[0].rawValue.trim()
              let extracted = raw
              try {
                const u = new URL(raw)
                const param = u.searchParams.get('startQr')
                if (param) extracted = param
              } catch {
                // raw code
              }
              onDetected(extracted)
              onClose()
              return
            }
          } catch {
            // ignore transient frame error
          }
          rafId = requestAnimationFrame(() => {
            void scanLoop()
          })
        }
        rafId = requestAnimationFrame(() => {
          void scanLoop()
        })
      } catch {
        setCameraError(
          'Không thể truy cập Camera (chưa cấp quyền hoặc máy tính không có webcam). Chọn điểm QR bên dưới để khóa vị trí ngay.',
        )
      }
    }

    void startCamera()

    return () => {
      stopped = true
      setCameraActive(false)
      if (rafId) cancelAnimationFrame(rafId)
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
      }
    }
  }, [open, onClose, onDetected])

  if (!open) return null

  const submitManual = (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualCode.trim()) return
    onDetected(manualCode.trim())
    setManualCode('')
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-orange-600" />
            <div>
              <h3 className="text-xs font-extrabold text-slate-900">Quét mã QR định vị tầng & hành lang</h3>
              <p className="text-xs text-slate-500">Đưa camera tới tem QR tại sảnh, cửa thang máy hoặc cửa phòng</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 cursor-pointer"
            aria-label="Đóng quét QR"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <div className="relative overflow-hidden rounded-xl bg-slate-900 aspect-video flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />
            {cameraActive ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-36 w-36 rounded-2xl border-2 border-orange-400 shadow-[0_0_0_9999px_rgba(15,23,42,0.35)]" />
              </div>
            ) : (
              <div className="p-4 text-center text-slate-300 space-y-1.5">
                <Camera className="mx-auto h-7 w-7 text-slate-400" />
                <p className="text-xs font-medium leading-snug">
                  {cameraError ?? 'Đang khởi động Camera quét QR...'}
                </p>
              </div>
            )}
          </div>

          {cameraActive && cameraError && (
            <p className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-xs text-amber-800">
              {cameraError}
            </p>
          )}

          <form onSubmit={submitManual} className="flex gap-1.5">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Nhập mã tem QR (VD: FPTDN-AL-F3-E, FPTDN-RM-AL-201)"
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs focus:border-orange-500 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-40 cursor-pointer"
            >
              Xác nhận
            </button>
          </form>

          <div>
            <div className="mb-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Hoặc chọn nhanh mốc QR phổ biến trong trường:
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {SAMPLE_CAMPUS_QRS.map((q) => (
                <button
                  key={q.code}
                  type="button"
                  onClick={() => {
                    onDetected(q.code)
                    onClose()
                  }}
                  className="flex items-start gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-left hover:border-orange-400 hover:bg-orange-50/50 transition cursor-pointer"
                >
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-800 truncate">{q.label}</div>
                    <div className="font-mono text-xs text-slate-500">{q.code}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
