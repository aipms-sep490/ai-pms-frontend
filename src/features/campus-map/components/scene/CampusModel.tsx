import React, { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { Html, Text } from '@react-three/drei'
import { getCampusGrassTexture, getTerracottaPlazaTexture } from '../../utils/textures'

interface CampusModelProps {
  dimContext: boolean
  onBackgroundClick: () => void
}

const InstancedCampusTrees: React.FC = React.memo(() => {
  const palmTrunkRef = useRef<THREE.InstancedMesh>(null)
  const palmCrownRef = useRef<THREE.InstancedMesh>(null)
  const treeTrunkRef = useRef<THREE.InstancedMesh>(null)
  const treeCrownRef = useRef<THREE.InstancedMesh>(null)

  const palmPositions = useMemo<[number, number, number][]>(
    () => [
      [-23, 0, 24.5],
      [-18.5, 0, 24.5],
      [-14, 0, 24.5],
      [-9.5, 0, 24.5],
      [-5, 0, 24.5],
      [-0.5, 0, 24.5],
      [4, 0, 24.5],
      [8.5, 0, 24.5],
      [13, 0, 24.5],
      [17.5, 0, 24.5],
    ],
    [],
  )

  const treePositions = useMemo<[number, number, number, number][]>(
    () => [
      [-46, 0, 22, 1.2],
      [-46, 0, 12, 1.3],
      [-46, 0, 2, 1.1],
      [-46, 0, -10, 1.25],
      [-46, 0, -24, 1.15],
      [-36, 0, 29, 1.1],
      [-28, 0, 30, 1.0],
      [34, 0, 29, 1.2],
      [44, 0, 22, 1.3],
      [48, 0, 8, 1.2],
      [48, 0, -8, 1.25],
      [45, 0, -24, 1.15],
      [20, 0, -26, 1.1],
      [6, 0, -22, 1.3],
      [-4, 0, -18, 1.15],
      [12, 0, -34, 1.0],
      [28, 0, -36, 1.15],
      [-12, 0, -38, 1.2],
      [-34, 0, -40, 1.1],
      [50, 0, -36, 1.2],
    ],
    [],
  )

  useEffect(() => {
    const dummy = new THREE.Object3D()

    palmPositions.forEach(([x, y, z], i) => {
      dummy.position.set(x, y + 3.4, z)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      palmTrunkRef.current?.setMatrixAt(i, dummy.matrix)

      dummy.position.set(x, y + 6.9, z)
      dummy.scale.set(1.25, 0.75, 1.25)
      dummy.updateMatrix()
      palmCrownRef.current?.setMatrixAt(i, dummy.matrix)
    })
    if (palmTrunkRef.current) palmTrunkRef.current.instanceMatrix.needsUpdate = true
    if (palmCrownRef.current) palmCrownRef.current.instanceMatrix.needsUpdate = true

    treePositions.forEach(([x, y, z, s], i) => {
      dummy.position.set(x, y + 1.8 * s, z)
      dummy.scale.set(s, s, s)
      dummy.updateMatrix()
      treeTrunkRef.current?.setMatrixAt(i, dummy.matrix)

      dummy.position.set(x, y + 4.3 * s, z)
      dummy.scale.set(s * 1.15, s * 0.95, s * 1.15)
      dummy.updateMatrix()
      treeCrownRef.current?.setMatrixAt(i, dummy.matrix)
    })
    if (treeTrunkRef.current) treeTrunkRef.current.instanceMatrix.needsUpdate = true
    if (treeCrownRef.current) treeCrownRef.current.instanceMatrix.needsUpdate = true
  }, [palmPositions, treePositions])

  return (
    <group>
      <instancedMesh ref={palmTrunkRef} args={[undefined, undefined, palmPositions.length]} castShadow>
        <cylinderGeometry args={[0.18, 0.28, 6.8, 7]} />
        <meshStandardMaterial color="#8d6e63" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={palmCrownRef} args={[undefined, undefined, palmPositions.length]} castShadow>
        <dodecahedronGeometry args={[1.65, 1]} />
        <meshStandardMaterial color="#2e7d32" roughness={0.85} />
      </instancedMesh>

      <instancedMesh ref={treeTrunkRef} args={[undefined, undefined, treePositions.length]} castShadow>
        <cylinderGeometry args={[0.25, 0.36, 3.6, 6]} />
        <meshStandardMaterial color="#6d4c41" roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={treeCrownRef} args={[undefined, undefined, treePositions.length]} castShadow>
        <dodecahedronGeometry args={[2.35, 1]} />
        <meshStandardMaterial color="#388e3c" roughness={0.85} />
      </instancedMesh>
    </group>
  )
})

InstancedCampusTrees.displayName = 'InstancedCampusTrees'

export const CampusModel: React.FC<CampusModelProps> = React.memo(({ dimContext, onBackgroundClick }) => {
  const plazaTex = useMemo(() => getTerracottaPlazaTexture(), [])
  const grassTex = useMemo(() => getCampusGrassTexture(), [])

  return (
    <group>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -0.18, 0]}
        receiveShadow
        onClick={(e) => {
          e.stopPropagation()
          onBackgroundClick()
        }}
      >
        <planeGeometry args={[360, 360]} />
        <meshStandardMaterial color="#dbe4dc" roughness={0.95} />
      </mesh>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, -4]} receiveShadow>
        <planeGeometry args={[124, 108]} />
        <meshStandardMaterial map={grassTex} roughness={0.92} />
      </mesh>

      <mesh position={[0, 0.02, 16]} receiveShadow>
        <boxGeometry args={[94, 0.08, 22]} />
        <meshStandardMaterial map={plazaTex} roughness={0.82} />
      </mesh>
      <mesh position={[-43, 0.02, -4]} receiveShadow>
        <boxGeometry args={[6.5, 0.08, 56]} />
        <meshStandardMaterial map={plazaTex} roughness={0.82} />
      </mesh>
      <mesh position={[0, 0.02, -6]} receiveShadow>
        <boxGeometry args={[16, 0.08, 48]} />
        <meshStandardMaterial map={plazaTex} roughness={0.82} />
      </mesh>
      <mesh position={[26, 0.03, 35]} receiveShadow>
        <boxGeometry args={[42, 0.08, 16]} />
        <meshStandardMaterial color="#e2e8f0" roughness={0.85} />
      </mesh>
      <mesh position={[0, -0.05, 46]} receiveShadow>
        <boxGeometry args={[160, 0.06, 13]} />
        <meshStandardMaterial color="#4b5563" roughness={0.9} />
      </mesh>
      <mesh position={[0, -0.01, 46]}>
        <boxGeometry args={[150, 0.02, 0.35]} />
        <meshStandardMaterial color="#f8fafc" />
      </mesh>

      {/* FPT UNIVERSITY DA NANG Monument Sign */}
      <group position={[-4, 0, 29.5]}>
        <mesh position={[0, 0.65, 0]} castShadow receiveShadow>
          <boxGeometry args={[34, 1.3, 1.8]} />
          <meshStandardMaterial color="#ffffff" roughness={0.4} />
        </mesh>
        <Text
          position={[0, 2.35, 0.15]}
          fontSize={2.4}
          letterSpacing={0.14}
          color="#f36f21"
          anchorX="center"
          anchorY="middle"
          fontWeight={900}
          outlineWidth={0.08}
          outlineColor="#b45309"
        >
          FPT UNIVERSITY
        </Text>
        <Text
          position={[-9.2, 0.62, 0.94]}
          fontSize={0.56}
          letterSpacing={0.08}
          color="#1e293b"
          anchorX="center"
          anchorY="middle"
          fontWeight={800}
        >
          DA NANG CAMPUS
        </Text>
      </group>

      {/* Main Entrance Gate */}
      <group position={[23, 0, 31.5]}>
        <mesh position={[4.5, 1.6, 0]} castShadow receiveShadow>
          <boxGeometry args={[4.4, 3.2, 3.6]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.5} />
        </mesh>
        <mesh position={[4.5, 3.35, 0]} castShadow>
          <boxGeometry args={[5.8, 0.35, 4.8]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.4} />
        </mesh>
        <mesh position={[4.5, 1.75, 1.82]}>
          <boxGeometry args={[3.4, 1.8, 0.08]} />
          <meshStandardMaterial color="#38bdf8" transparent opacity={0.55} roughness={0.1} metalness={0.5} />
        </mesh>
        <mesh position={[-3.2, 1.1, 0]} castShadow>
          <boxGeometry args={[9.5, 2.1, 0.22]} />
          <meshStandardMaterial color="#64748b" metalness={0.6} roughness={0.4} />
        </mesh>
        <Html position={[4.5, 4.5, 0]} center distanceFactor={80} zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
          <span className="rounded-md bg-slate-900/80 px-2 py-0.5 text-xs font-semibold text-white whitespace-nowrap shadow">
            Cổng chính
          </span>
        </Html>
      </group>

      {/* Vivid Orange Skybridge (Gamma F3 <-> Alpha F3) */}
      <group position={[0.4, 8.9, 4.2]} rotation={[0, -0.15, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[18.8, 3.2, 3.6]} />
          <meshStandardMaterial color="#38bdf8" transparent opacity={0.45} roughness={0.15} metalness={0.45} />
        </mesh>
        <mesh position={[0, 1.68, 1.82]} castShadow>
          <boxGeometry args={[19.2, 0.32, 0.24]} />
          <meshStandardMaterial color="#f36f21" emissive="#ea580c" emissiveIntensity={0.18} roughness={0.35} />
        </mesh>
        <mesh position={[0, -1.68, 1.82]} castShadow>
          <boxGeometry args={[19.2, 0.32, 0.24]} />
          <meshStandardMaterial color="#f36f21" emissive="#ea580c" emissiveIntensity={0.18} roughness={0.35} />
        </mesh>
        <mesh position={[0, 1.68, -1.82]} castShadow>
          <boxGeometry args={[19.2, 0.32, 0.24]} />
          <meshStandardMaterial color="#f36f21" roughness={0.35} />
        </mesh>
        <mesh position={[0, -1.68, -1.82]} castShadow>
          <boxGeometry args={[19.2, 0.32, 0.24]} />
          <meshStandardMaterial color="#f36f21" roughness={0.35} />
        </mesh>
        {[-7.5, -4.5, -1.5, 1.5, 4.5, 7.5].map((sx, i) => (
          <group key={i} position={[sx, 0, 0]}>
            <mesh position={[0, 0, 1.82]} castShadow>
              <boxGeometry args={[0.24, 3.35, 0.22]} />
              <meshStandardMaterial color="#f36f21" roughness={0.35} />
            </mesh>
            <mesh position={[0, 0, -1.82]} castShadow>
              <boxGeometry args={[0.24, 3.35, 0.22]} />
              <meshStandardMaterial color="#f36f21" roughness={0.35} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, -1.52, 0]}>
          <boxGeometry args={[19.2, 0.24, 3.6]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.7} />
        </mesh>
      </group>

      {/* Rear Campus Context */}
      <group position={[-24, 0, -24]}>
        <mesh position={[0, 7.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[30, 15, 18]} />
          <meshStandardMaterial
            color="#e2e8f0"
            roughness={0.75}
            transparent={dimContext}
            opacity={dimContext ? 0.45 : 0.95}
          />
        </mesh>
        <mesh position={[0, 15.2, 0]}>
          <boxGeometry args={[30.4, 0.4, 18.4]} />
          <meshStandardMaterial
            color="#d97757"
            roughness={0.8}
            transparent={dimContext}
            opacity={dimContext ? 0.45 : 0.95}
          />
        </mesh>
      </group>

      {/* Lotus Pond */}
      <group position={[2, 0.04, -34]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[9.5, 28]} />
          <meshStandardMaterial color="#0284c7" roughness={0.18} metalness={0.35} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
          <ringGeometry args={[9.4, 10.6, 28]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.85} />
        </mesh>
      </group>

      {/* Sports Complex */}
      <group position={[34, 0.05, -34]}>
        <mesh receiveShadow>
          <boxGeometry args={[24, 0.12, 16]} />
          <meshStandardMaterial color="#15803d" roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.08, 0]}>
          <boxGeometry args={[21, 0.02, 13]} />
          <meshStandardMaterial color="#ea580c" roughness={0.8} />
        </mesh>
      </group>

      {/* Parking Canopy */}
      <group position={[47, 0, 16]}>
        <mesh position={[0, 2.8, 0]} castShadow receiveShadow>
          <boxGeometry args={[10, 0.25, 22]} />
          <meshStandardMaterial color="#334155" metalness={0.4} roughness={0.5} />
        </mesh>
        {[-8, 0, 8].map((pz, idx) => (
          <mesh key={idx} position={[0, 1.4, pz]} castShadow>
            <cylinderGeometry args={[0.18, 0.22, 2.8, 8]} />
            <meshStandardMaterial color="#94a3b8" />
          </mesh>
        ))}
      </group>

      <InstancedCampusTrees />
    </group>
  )
})

CampusModel.displayName = 'CampusModel'
