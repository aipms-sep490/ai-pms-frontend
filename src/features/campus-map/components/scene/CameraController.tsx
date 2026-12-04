import React, { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { useCampusMapStore } from '../../store/useCampusMapStore'

const DEFAULT_POS = new THREE.Vector3(8, 62, 118)
const DEFAULT_TARGET = new THREE.Vector3(2, 16, 2)

export const CameraController: React.FC = () => {
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null)
  const { camera } = useThree()

  const cameraCommand = useCampusMapStore((s) => s.cameraCommand)
  const autoRotate = useCampusMapStore((s) => s.autoRotate)
  const reducedMotion = useCampusMapStore((s) => s.reducedMotion)
  const setCompassAngleDeg = useCampusMapStore((s) => s.setCompassAngleDeg)

  const animRef = useRef<{
    active: boolean
    goalPos: THREE.Vector3
    goalTarget: THREE.Vector3
  }>({
    active: false,
    goalPos: DEFAULT_POS.clone(),
    goalTarget: DEFAULT_TARGET.clone(),
  })

  const lastCompassRef = useRef(0)

  useEffect(() => {
    if (!cameraCommand || !controlsRef.current) return
    const ctrl = controlsRef.current

    if (cameraCommand.type === 'reset') {
      animRef.current = { active: true, goalPos: DEFAULT_POS.clone(), goalTarget: DEFAULT_TARGET.clone() }
    } else if (cameraCommand.type === 'focus' && cameraCommand.target && cameraCommand.position) {
      animRef.current = {
        active: true,
        goalPos: new THREE.Vector3(...cameraCommand.position),
        goalTarget: new THREE.Vector3(...cameraCommand.target),
      }
    } else if (cameraCommand.type === 'preset') {
      const t = ctrl.target.clone()
      if (cameraCommand.preset === 'top') {
        animRef.current = {
          active: true,
          goalPos: new THREE.Vector3(t.x, Math.max(t.y + 88, 95), t.z + 2),
          goalTarget: t,
        }
      } else if (cameraCommand.preset === 'isometric') {
        animRef.current = {
          active: true,
          goalPos: new THREE.Vector3(t.x + 64, t.y + 64, t.z + 64),
          goalTarget: t,
        }
      } else {
        animRef.current = {
          active: true,
          goalPos: DEFAULT_POS.clone(),
          goalTarget: DEFAULT_TARGET.clone(),
        }
      }
    } else if (cameraCommand.type === 'zoomIn' || cameraCommand.type === 'zoomOut') {
      const dir = camera.position.clone().sub(ctrl.target)
      const factor = cameraCommand.type === 'zoomIn' ? 0.78 : 1.26
      const len = THREE.MathUtils.clamp(dir.length() * factor, 14, 175)
      dir.setLength(len)
      animRef.current = {
        active: true,
        goalPos: ctrl.target.clone().add(dir),
        goalTarget: ctrl.target.clone(),
      }
    } else if (cameraCommand.type === 'rotateStep') {
      const offset = camera.position.clone().sub(ctrl.target)
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4)
      animRef.current = {
        active: true,
        goalPos: ctrl.target.clone().add(offset),
        goalTarget: ctrl.target.clone(),
      }
    }

    if (reducedMotion && animRef.current.active) {
      camera.position.copy(animRef.current.goalPos)
      ctrl.target.copy(animRef.current.goalTarget)
      ctrl.update()
      animRef.current.active = false
    }
  }, [cameraCommand, camera, reducedMotion])

  useFrame((_, delta) => {
    const ctrl = controlsRef.current
    if (!ctrl) return

    if (animRef.current.active) {
      const alpha = Math.min(1, delta * 6.0)
      camera.position.lerp(animRef.current.goalPos, alpha)
      ctrl.target.lerp(animRef.current.goalTarget, alpha)
      if (
        camera.position.distanceTo(animRef.current.goalPos) < 0.25 &&
        ctrl.target.distanceTo(animRef.current.goalTarget) < 0.2
      ) {
        camera.position.copy(animRef.current.goalPos)
        ctrl.target.copy(animRef.current.goalTarget)
        animRef.current.active = false
      }
      ctrl.update()
    }

    if (camera.position.y < 1.8) camera.position.y = 1.8
    ctrl.target.x = THREE.MathUtils.clamp(ctrl.target.x, -65, 65)
    ctrl.target.y = THREE.MathUtils.clamp(ctrl.target.y, 0, 72)
    ctrl.target.z = THREE.MathUtils.clamp(ctrl.target.z, -65, 65)

    const azDeg = Math.round(THREE.MathUtils.radToDeg(ctrl.getAzimuthalAngle()))
    if (Math.abs(azDeg - lastCompassRef.current) >= 2) {
      lastCompassRef.current = azDeg
      setCompassAngleDeg(azDeg)
    }
  })

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping={!reducedMotion}
      dampingFactor={0.07}
      enablePan
      enableZoom
      enableRotate
      autoRotate={autoRotate && !reducedMotion}
      autoRotateSpeed={0.9}
      minDistance={12}
      maxDistance={185}
      minPolarAngle={0.08}
      maxPolarAngle={Math.PI / 2 - 0.05}
      target={[DEFAULT_TARGET.x, DEFAULT_TARGET.y, DEFAULT_TARGET.z]}
      onStart={() => {
        animRef.current.active = false
      }}
    />
  )
}
