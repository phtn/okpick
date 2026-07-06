import { buildColorFormats, isColorFormatKey, type ColorFormatKey } from './color'
import type { PickSample, RuntimeMessage } from './messages'
import { AUTO_COPY_FORMAT_KEY } from './messages'

declare global {
  interface Window {
    __okpickPickerRuntime?: {
      activatePicker: (screenshotDataUrl: string | undefined, autoCopyFormat: ColorFormatKey) => void
    }
  }
}

type Snapshot = {
  image: HTMLImageElement
  readContext: CanvasRenderingContext2D
  scaleX: number
  scaleY: number
}

const lensSize = 78
const defaultMagnification = 6
const minMagnification = 2
const maxMagnification = 18
const magnificationStep = 1
const shapeSize = 30

if (!window.__okpickPickerRuntime) {
  window.__okpickPickerRuntime = createPickerRuntime()

  chrome.runtime.onMessage.addListener((message: RuntimeMessage) => {
    if (message.type === 'ACTIVATE_PICKER') {
      window.__okpickPickerRuntime?.activatePicker(message.screenshotDataUrl, message.autoCopyFormat)
    }
  })
}

function createPickerRuntime(): {
  activatePicker: (screenshotDataUrl: string | undefined, autoCopyFormat: ColorFormatKey) => void
} {
  let root: HTMLDivElement | null = null
  let pointer: HTMLDivElement | null = null
  let lensCanvas: HTMLCanvasElement | null = null
  let lensContext: CanvasRenderingContext2D | null = null
  let colorShape: HTMLDivElement | null = null
  let snapshot: Snapshot | null = null
  let lastPoint = { x: 0, y: 0 }
  let magnification = defaultMagnification
  let selectedAutoCopyFormat: ColorFormatKey = 'hex'
  let isStorageListenerActive = false

  function activatePicker(screenshotDataUrl: string | undefined, autoCopyFormat: ColorFormatKey): void {
    removePicker()
    magnification = defaultMagnification
    selectedAutoCopyFormat = autoCopyFormat
    addStorageListener()

    root = document.createElement('div')
    root.id = 'okpick-picker-root'
    root.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:2147483647',
      'cursor:none',
      'background:transparent',
      'pointer-events:auto',
      'user-select:none'
    ].join(';')

    pointer = document.createElement('div')
    pointer.style.cssText = [
      'position:fixed',
      `width:${lensSize}px`,
      `height:${lensSize}px`,
      `margin:-${lensSize / 2}px 0 0 -${lensSize / 2}px`,
      'pointer-events:none',
      'transform:translate(-100px,-100px)'
    ].join(';')

    const lens = document.createElement('div')
    lens.style.cssText = [
      'position:absolute',
      'inset:0',
      'overflow:hidden',
      'border:1px solid #ffffff',
      'border-radius:999px',
      'background:rgba(12, 18, 26, .74)',
      'box-shadow:0 0 0 .5px rgba(0,0,0,.45), 0 10px 28px rgba(0,0,0,.28)'
    ].join(';')

    lensCanvas = document.createElement('canvas')
    lensCanvas.width = Math.round(lensSize * window.devicePixelRatio)
    lensCanvas.height = Math.round(lensSize * window.devicePixelRatio)
    lensCanvas.style.cssText = ['display:block', 'width:100%', 'height:100%', 'image-rendering:pixelated'].join(';')
    lensContext = lensCanvas.getContext('2d')
    if (lensContext) {
      lensContext.imageSmoothingEnabled = false
    }

    colorShape = document.createElement('div')
    colorShape.style.cssText = [
      'position:absolute',
      'left:100%',
      `top:25%`,
      `width:${shapeSize * 2}px`,
      `height:${shapeSize * 2}px`,
      `margin-left:-${shapeSize / 2}px`,
      'background:#ffffff',
      'border:1px solid rgba(255,255,255,.9)',
      'box-shadow:0 0 0 .5px rgba(0,0,0,.5), 0 6px 16px rgba(0,0,0,.24)'
    ].join(';')
    applyRandomShape(colorShape)

    const dot = document.createElement('div')
    dot.style.cssText = [
      'position:absolute',
      'left:50%',
      'top:50%',
      'width:4px',
      'height:4px',
      'margin:-2px 0 0 -2px',
      'border-radius:999px',
      'background:#ffffff',
      'box-shadow:0 0 0 1px rgba(0,0,0,.72)'
    ].join(';')

    lens.append(lensCanvas)
    pointer.append(colorShape, lens, dot)
    root.append(pointer)
    document.documentElement.append(root)

    if (screenshotDataUrl) {
      void loadSnapshot(screenshotDataUrl).then((loadedSnapshot) => {
        snapshot = loadedSnapshot
        updatePointer(lastPoint.x, lastPoint.y)
      })
    }

    root.addEventListener('pointermove', onPointerMove, true)
    root.addEventListener('pointerdown', onPointerDown, true)
    root.addEventListener('wheel', onWheel, { capture: true, passive: false })
    window.addEventListener('keydown', onKeyDown, true)
  }

  function onPointerMove(event: PointerEvent): void {
    updatePointer(event.clientX, event.clientY)
  }

  function updatePointer(clientX: number, clientY: number): void {
    lastPoint = { x: clientX, y: clientY }

    if (!pointer) {
      return
    }

    pointer.style.transform = `translate(${clientX}px, ${clientY}px)`
    drawMagnifier(clientX, clientY)
    updateColorShape(clientX, clientY)
  }

  function drawMagnifier(clientX: number, clientY: number): void {
    if (!snapshot || !lensCanvas || !lensContext) {
      return
    }

    const pixel = viewportToImagePixel(clientX, clientY, snapshot)
    const sourceWidth = (lensSize / magnification) * snapshot.scaleX
    const sourceHeight = (lensSize / magnification) * snapshot.scaleY
    const sourceX = clamp(pixel.x - sourceWidth / 2, 0, snapshot.image.naturalWidth - sourceWidth)
    const sourceY = clamp(pixel.y - sourceHeight / 2, 0, snapshot.image.naturalHeight - sourceHeight)

    lensContext.clearRect(0, 0, lensCanvas.width, lensCanvas.height)
    lensContext.drawImage(
      snapshot.image,
      sourceX,
      sourceY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      lensCanvas.width,
      lensCanvas.height
    )
  }

  function updateColorShape(clientX: number, clientY: number): void {
    if (!snapshot || !colorShape) {
      return
    }

    const pixel = viewportToImagePixel(clientX, clientY, snapshot)
    const [r = 0, g = 0, b = 0, alpha = 255] = snapshot.readContext.getImageData(pixel.x, pixel.y, 1, 1).data
    colorShape.style.background = `rgba(${r}, ${g}, ${b}, ${Number((alpha / 255).toFixed(3))})`
  }

  function onPointerDown(event: PointerEvent): void {
    event.preventDefault()
    event.stopPropagation()

    const position = {
      clientX: event.clientX,
      clientY: event.clientY,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight
    }
    const sample = readPixelSample(event.clientX, event.clientY)
    const copiedText = sample ? buildColorFormats(sample.rgba)[selectedAutoCopyFormat] : undefined

    if (copiedText) {
      void copyTextToClipboard(copiedText)
    }

    void chrome.runtime.sendMessage({
      type: 'PICK_PIXEL',
      position,
      sample
    } satisfies RuntimeMessage)
  }

  function onWheel(event: WheelEvent): void {
    const scrollDelta = event.deltaY !== 0 ? event.deltaY : event.deltaX
    if (!event.shiftKey || scrollDelta === 0) {
      return
    }

    event.preventDefault()
    event.stopPropagation()
    adjustMagnification(scrollDelta > 0 ? magnificationStep : -magnificationStep)
  }

  function adjustMagnification(delta: number): void {
    const nextMagnification = clamp(magnification + delta, minMagnification, maxMagnification)
    if (nextMagnification === magnification) {
      return
    }

    magnification = nextMagnification
    drawMagnifier(lastPoint.x, lastPoint.y)
  }

  function readPixelSample(clientX: number, clientY: number): PickSample | undefined {
    if (!snapshot) {
      return undefined
    }

    const pixel = viewportToImagePixel(clientX, clientY, snapshot)
    const [r = 0, g = 0, b = 0, alpha = 255] = snapshot.readContext.getImageData(pixel.x, pixel.y, 1, 1).data

    return {
      rgba: { r, g, b, a: alpha / 255 },
      screenshot: {
        width: snapshot.image.naturalWidth,
        height: snapshot.image.naturalHeight,
        x: pixel.x,
        y: pixel.y
      }
    }
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.shiftKey && isMagnificationKey(event.key)) {
      event.preventDefault()
      event.stopPropagation()
      adjustMagnification(isMagnificationIncreaseKey(event.key) ? magnificationStep : -magnificationStep)
      return
    }

    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      removePicker()
      void chrome.runtime.sendMessage({ type: 'PICK_CANCELLED' } satisfies RuntimeMessage)
    }
  }

  function removePicker(): void {
    if (root) {
      root.removeEventListener('pointermove', onPointerMove, true)
      root.removeEventListener('pointerdown', onPointerDown, true)
      root.removeEventListener('wheel', onWheel, true)
      root.remove()
    }

    window.removeEventListener('keydown', onKeyDown, true)
    removeStorageListener()
    root = null
    pointer = null
    lensCanvas = null
    lensContext = null
    colorShape = null
    snapshot = null
  }

  return { activatePicker }

  function addStorageListener(): void {
    if (isStorageListenerActive) {
      return
    }

    chrome.storage.onChanged.addListener(onStorageChanged)
    isStorageListenerActive = true
  }

  function removeStorageListener(): void {
    if (!isStorageListenerActive) {
      return
    }

    chrome.storage.onChanged.removeListener(onStorageChanged)
    isStorageListenerActive = false
  }

  function onStorageChanged(changes: Record<string, chrome.storage.StorageChange>, areaName: string): void {
    if (areaName !== 'local') {
      return
    }

    const nextFormat = changes[AUTO_COPY_FORMAT_KEY]?.newValue
    if (isColorFormatKey(nextFormat)) {
      selectedAutoCopyFormat = nextFormat
    }
  }
}

async function copyTextToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    copyTextWithTextarea(text)
  }
}

function copyTextWithTextarea(text: string): void {
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', 'true')
  textarea.style.cssText = ['position:fixed', 'left:-9999px', 'top:0', 'width:1px', 'height:1px', 'opacity:0'].join(';')

  document.documentElement.append(textarea)
  textarea.select()
  document.execCommand('copy')
  textarea.remove()
}

async function loadSnapshot(dataUrl: string): Promise<Snapshot> {
  const image = await loadImage(dataUrl)
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  const readContext = canvas.getContext('2d', { willReadFrequently: true })

  if (!readContext) {
    throw new Error('Could not read the captured tab image.')
  }

  readContext.drawImage(image, 0, 0)

  return {
    image,
    readContext,
    scaleX: image.naturalWidth / window.innerWidth,
    scaleY: image.naturalHeight / window.innerHeight
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.addEventListener('load', () => resolve(image), { once: true })
    image.addEventListener('error', () => reject(new Error('Could not load the captured tab image.')), {
      once: true
    })
    image.src = src
  })
}

function viewportToImagePixel(clientX: number, clientY: number, snapshot: Snapshot): { x: number; y: number } {
  return {
    x: clamp(Math.floor(clientX * snapshot.scaleX), 0, snapshot.image.naturalWidth - 1),
    y: clamp(Math.floor(clientY * snapshot.scaleY), 0, snapshot.image.naturalHeight - 1)
  }
}

function applyRandomShape(shape: HTMLDivElement): void {
  const variants: Array<{ borderRadius?: string; clipPath?: string }> = [
    { borderRadius: '999px' },
    { borderRadius: '8px' }
    // { clipPath: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' },
    // { clipPath: 'polygon(25% 4%, 75% 4%, 100% 50%, 75% 96%, 25% 96%, 0 50%)' },
    // { clipPath: 'polygon(50% 0, 95% 35%, 78% 100%, 22% 100%, 5% 35%)' }
  ]
  const variant = variants[Math.floor(Math.random() * variants.length)] ?? { borderRadius: '999px' }

  if (variant.borderRadius) {
    shape.style.borderRadius = variant.borderRadius
  }

  if (variant.clipPath) {
    shape.style.clipPath = variant.clipPath
  }
}

function isMagnificationKey(key: string): boolean {
  return key === 'ArrowDown' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowLeft'
}

function isMagnificationIncreaseKey(key: string): boolean {
  return key === 'ArrowDown' || key === 'ArrowRight'
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}
