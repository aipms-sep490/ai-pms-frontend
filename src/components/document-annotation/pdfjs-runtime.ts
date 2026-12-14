import * as pdfjsLib from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

let configured = false

/**
 * Ensures PDF.js uses our self-hosted Vite worker asset (zero external CDN calls).
 */
export function ensurePdfJsWorker(): typeof pdfjsLib {
  if (!configured && typeof window !== 'undefined') {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
    configured = true
  }
  return pdfjsLib
}
