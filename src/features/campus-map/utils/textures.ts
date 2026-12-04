import * as THREE from 'three'

const textureCache = new Map<string, THREE.CanvasTexture>()

function makeCachedTexture(
  key: string,
  builder: () => HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const existing = textureCache.get(key)
  if (existing) return existing

  const canvas = builder()
  const tex = new THREE.CanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.needsUpdate = true
  textureCache.set(key, tex)
  return tex
}

export function getPenroseFacadeTexture(): THREE.CanvasTexture {
  return makeCachedTexture(
    'alpha-penrose-v1',
    () => {
      const canvas = document.createElement('canvas')
      canvas.width = 512
      canvas.height = 256
      const ctx = canvas.getContext('2d')!

      ctx.fillStyle = '#334155'
      ctx.fillRect(0, 0, 512, 256)

      const grad = ctx.createLinearGradient(0, 0, 512, 256)
      grad.addColorStop(0, 'rgba(248, 250, 252, 0.14)')
      grad.addColorStop(0.5, 'rgba(243, 111, 33, 0.08)')
      grad.addColorStop(1, 'rgba(15, 23, 42, 0.2)')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, 512, 256)

      ctx.strokeStyle = '#f8fafc'
      ctx.lineWidth = 3.2
      const cell = 32
      for (let y = -cell; y < 256 + cell; y += cell) {
        for (let x = -cell; x < 512 + cell; x += cell) {
          const odd = ((Math.floor(x / cell) + Math.floor(y / cell)) & 1) === 1
          ctx.beginPath()
          if (odd) {
            ctx.moveTo(x + cell * 0.5, y)
            ctx.lineTo(x + cell, y + cell * 0.38)
            ctx.lineTo(x + cell * 0.81, y + cell)
            ctx.lineTo(x + cell * 0.19, y + cell)
            ctx.lineTo(x, y + cell * 0.38)
            ctx.closePath()
            ctx.moveTo(x + cell * 0.5, y)
            ctx.lineTo(x + cell * 0.5, y + cell * 0.52)
            ctx.lineTo(x + cell, y + cell * 0.38)
            ctx.moveTo(x + cell * 0.5, y + cell * 0.52)
            ctx.lineTo(x + cell * 0.19, y + cell)
          } else {
            ctx.moveTo(x, y + cell * 0.5)
            ctx.lineTo(x + cell * 0.5, y)
            ctx.lineTo(x + cell, y + cell * 0.5)
            ctx.lineTo(x + cell * 0.5, y + cell)
            ctx.closePath()
            ctx.moveTo(x + cell * 0.22, y + cell * 0.28)
            ctx.lineTo(x + cell * 0.78, y + cell * 0.72)
          }
          ctx.stroke()
        }
      }

      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 10
      ctx.strokeRect(5, 5, 502, 246)
      return canvas
    },
    2,
    1,
  )
}

export function getVerticalLouverTexture(): THREE.CanvasTexture {
  return makeCachedTexture(
    'alpha-louvers-v1',
    () => {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 128
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#4b5563'
      ctx.fillRect(0, 0, 256, 128)
      for (let x = 0; x < 256; x += 10) {
        ctx.fillStyle = '#f8fafc'
        ctx.fillRect(x, 6, 4.5, 116)
        ctx.fillStyle = '#cbd5e1'
        ctx.fillRect(x + 4.5, 6, 1.5, 116)
      }
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, 256, 8)
      ctx.fillRect(0, 120, 256, 8)
      return canvas
    },
    3,
    1,
  )
}

export function getCurtainGlassTexture(): THREE.CanvasTexture {
  return makeCachedTexture(
    'curtain-glass-v1',
    () => {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 128
      const ctx = canvas.getContext('2d')!
      const g = ctx.createLinearGradient(0, 0, 0, 128)
      g.addColorStop(0, '#1e3a5f')
      g.addColorStop(0.55, '#335c81')
      g.addColorStop(1, '#1e293b')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 256, 128)

      ctx.fillStyle = 'rgba(255,255,255,0.12)'
      ctx.beginPath()
      ctx.moveTo(40, 0)
      ctx.lineTo(105, 0)
      ctx.lineTo(55, 128)
      ctx.lineTo(-10, 128)
      ctx.closePath()
      ctx.fill()

      ctx.strokeStyle = '#111827'
      ctx.lineWidth = 3
      for (let x = 0; x <= 256; x += 32) {
        ctx.beginPath()
        ctx.moveTo(x, 0)
        ctx.lineTo(x, 128)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.moveTo(0, 64)
      ctx.lineTo(256, 64)
      ctx.stroke()
      return canvas
    },
    3,
    1,
  )
}

export function getTerracottaPlazaTexture(): THREE.CanvasTexture {
  return makeCachedTexture(
    'fpt-terracotta-plaza-v1',
    () => {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 256
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#cf7259'
      ctx.fillRect(0, 0, 256, 256)

      const tile = 32
      for (let y = 0; y < 256; y += tile) {
        for (let x = 0; x < 256; x += tile) {
          const tone = ((x * 7 + y * 13) % 19) - 9
          ctx.fillStyle = `rgb(${210 + tone}, ${116 + Math.round(tone * 0.6)}, ${91 + Math.round(tone * 0.5)})`
          ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2)
        }
      }
      return canvas
    },
    18,
    14,
  )
}

export function getCampusGrassTexture(): THREE.CanvasTexture {
  return makeCachedTexture(
    'fpt-campus-grass-v1',
    () => {
      const canvas = document.createElement('canvas')
      canvas.width = 256
      canvas.height = 256
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#5c9c49'
      ctx.fillRect(0, 0, 256, 256)
      for (let i = 0; i < 900; i++) {
        const x = (i * 53) % 256
        const y = (i * 97) % 256
        ctx.fillStyle = i % 2 === 0 ? 'rgba(134, 210, 96, 0.25)' : 'rgba(56, 118, 45, 0.25)'
        ctx.fillRect(x, y, 4, 4)
      }
      return canvas
    },
    14,
    14,
  )
}

export function disposeProceduralTextures(): void {
  for (const tex of textureCache.values()) {
    tex.dispose()
  }
  textureCache.clear()
}
