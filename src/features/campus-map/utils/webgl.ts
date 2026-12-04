export interface WebGLCapability {
  supported: boolean
  version: 'webgl2' | 'webgl1' | 'none'
  renderer: string
  isLowEnd: boolean
}

export function detectWebGLCapability(): WebGLCapability {
  try {
    const canvas = document.createElement('canvas')
    const gl2 = canvas.getContext('webgl2')
    if (gl2) {
      const dbg = gl2.getExtension('WEBGL_debug_renderer_info')
      const renderer = dbg ? String(gl2.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'WebGL2 Renderer'
      const isLowEnd = /swiftshader|llvmpipe|software|mali-4/i.test(renderer)
      return { supported: true, version: 'webgl2', renderer, isLowEnd }
    }
    const gl1 = canvas.getContext('webgl')
    if (gl1) {
      return { supported: true, version: 'webgl1', renderer: 'WebGL1 Renderer', isLowEnd: true }
    }
  } catch {
    // ignore WebGL detection failure
  }
  return { supported: false, version: 'none', renderer: 'Unavailable', isLowEnd: true }
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
