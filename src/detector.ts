/** Détection d'un marqueur (bande) qui traverse une ROI caméra. */

export type RoiNorm = {
  /** Centre X normalisé 0–1 (repère vidéo) */
  x: number
  /** Centre Y normalisé 0–1 */
  y: number
  /** Largeur normalisée */
  w: number
  /** Hauteur normalisée */
  h: number
}

export type DetectorConfig = {
  /** Seuil absolu sur le signal 0–255 (luminosité ou canal) */
  threshold: number
  /** Mode de signal */
  mode: 'luma' | 'red' | 'green' | 'blue' | 'max'
  /** Inverser : détecter un marqueur sombre */
  invert: boolean
}

export type DetectorSample = {
  signal: number
  crossed: boolean
  armed: boolean
  driftX: number
  driftY: number
}

const DEFAULT_ROI: RoiNorm = { x: 0.5, y: 0.5, w: 0.12, h: 0.18 }

export class MarkerDetector {
  roi: RoiNorm = { ...DEFAULT_ROI }
  config: DetectorConfig = {
    threshold: 140,
    mode: 'luma',
    invert: false,
  }

  /** true tant qu'on est au-dessus du seuil (après un front) */
  private high = false
  /** Armé pour le prochain front montant */
  private armed = true

  private canvas = document.createElement('canvas')
  private ctx = this.canvas.getContext('2d', {
    willReadFrequently: true,
  })!

  reset(): void {
    this.high = false
    this.armed = true
  }

  sample(video: HTMLVideoElement): DetectorSample {
    const vw = video.videoWidth
    const vh = video.videoHeight
    if (!vw || !vh) {
      return { signal: 0, crossed: false, armed: this.armed, driftX: 0, driftY: 0 }
    }

    const rx = Math.max(0, Math.floor((this.roi.x - this.roi.w / 2) * vw))
    const ry = Math.max(0, Math.floor((this.roi.y - this.roi.h / 2) * vh))
    const rw = Math.max(2, Math.floor(this.roi.w * vw))
    const rh = Math.max(2, Math.floor(this.roi.h * vh))
    const maxW = Math.min(rw, vw - rx)
    const maxH = Math.min(rh, vh - ry)

    this.canvas.width = maxW
    this.canvas.height = maxH
    this.ctx.drawImage(video, rx, ry, maxW, maxH, 0, 0, maxW, maxH)

    const { data } = this.ctx.getImageData(0, 0, maxW, maxH)
    let sum = 0
    let weightedX = 0
    let weightedY = 0
    let weightedTotal = 0
    const pixels = maxW * maxH
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]!
      const g = data[i + 1]!
      const b = data[i + 2]!
      const c = channel(r, g, b, this.config.mode)
      sum += c
      const px = (i / 4) % maxW
      const py = Math.floor(i / 4 / maxW)
      weightedX += px * c
      weightedY += py * c
      weightedTotal += c
    }
    let signal = sum / pixels
    if (this.config.invert) signal = 255 - signal

    const above = signal >= this.config.threshold
    let crossed = false

    if (above && !this.high && this.armed) {
      crossed = true
      this.armed = false
    }
    if (!above) {
      this.armed = true
    }
    this.high = above

    let driftX = 0
    let driftY = 0
    if (weightedTotal > 0) {
      const cx = weightedX / weightedTotal
      const cy = weightedY / weightedTotal
      driftX = cx / maxW - 0.5
      driftY = cy / maxH - 0.5
    }

    return { signal, crossed, armed: this.armed, driftX, driftY }
  }
}

function channel(
  r: number,
  g: number,
  b: number,
  mode: DetectorConfig['mode'],
): number {
  switch (mode) {
    case 'red':
      return r
    case 'green':
      return g
    case 'blue':
      return b
    case 'max':
      return Math.max(r, g, b)
    case 'luma':
    default:
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
}
