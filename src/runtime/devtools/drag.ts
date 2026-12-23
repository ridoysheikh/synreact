export const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const
export type Corner = (typeof corners)[number]
export type Point = { x: number; y: number }
type Sample = Point & { t: number }

// How far a thing let go at this speed, in pixels a second, slides before it stops.
const slide = (speed: number) => ((speed / 1000) * 0.999) / (1 - 0.999)

export function speed(samples: Sample[]): Point {
  const [first, last] = [samples[0], samples.at(-1)]
  const seconds = first && last ? (last.t - first.t) / 1000 : 0
  return seconds > 0 ? { x: (last!.x - first!.x) / seconds, y: (last!.y - first!.y) / seconds } : { x: 0, y: 0 }
}

// Where each corner is, as a move from the one the badge is in.
export function cornerMoves(from: Corner, room: Point): Record<Corner, Point> {
  const at = (corner: Corner) => ({ x: corner.endsWith('right') ? room.x : 0, y: corner.startsWith('bottom') ? room.y : 0 })
  const here = at(from)
  const move = (corner: Corner) => [corner, { x: at(corner).x - here.x, y: at(corner).y - here.y }]
  return Object.fromEntries(corners.map(move))
}

export function nearestCorner(moved: Point, thrown: Point, moves: Record<Corner, Point>) {
  const end = { x: moved.x + slide(thrown.x), y: moved.y + slide(thrown.y) }
  const away = (corner: Corner) => Math.hypot(end.x - moves[corner].x, end.y - moves[corner].y)
  return corners.reduce((best, corner) => (away(corner) < away(best) ? corner : best))
}

type Options = { gap: number; corner(): Corner; locked(): boolean; drop(corner: Corner): void }

const threshold = 5
const settleTime = 491

export function draggable(element: HTMLElement, { gap, corner, locked, drop }: Options) {
  let settling = false
  let dragged = false
  const place = ({ x, y }: Point) => (element.style.translate = `${x}px ${y}px`)

  function settle(moved: Point, thrown: Point) {
    const { clientWidth, clientHeight } = document.documentElement
    const room = { x: clientWidth - gap * 2 - element.offsetWidth, y: clientHeight - gap * 2 - element.offsetHeight }
    const moves = cornerMoves(corner(), room)
    const target = nearestCorner(moved, thrown, moves)
    settling = true
    element.classList.add('settling')
    place(moves[target])
    setTimeout(() => {
      element.classList.remove('settling')
      element.style.translate = ''
      settling = false
      drop(target)
    }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : settleTime)
  }

  element.addEventListener('pointerdown', (down) => {
    dragged = false
    if (down.button !== 0 || settling || locked()) return
    const samples: Sample[] = []
    const moved = (event: PointerEvent) => ({ x: event.clientX - down.clientX, y: event.clientY - down.clientY })
    const move = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return
      const by = moved(event)
      if (!dragged) {
        if (Math.hypot(by.x, by.y) < threshold) return
        dragged = true
        element.setPointerCapture(down.pointerId)
        element.classList.add('grabbed')
      }
      place(by)
      const t = performance.now()
      if (t - (samples.at(-1)?.t ?? 0) >= 10) samples.push({ ...by, t })
      if (samples.length > 6) samples.shift()
    }
    const end = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return
      stop.abort()
      element.classList.remove('grabbed')
      if (!dragged) return
      // Held still before it was let go, so it was not thrown.
      const still = performance.now() - (samples.at(-1)?.t ?? 0) > 100
      settle(event.type === 'pointerup' ? moved(event) : { x: 0, y: 0 }, still ? { x: 0, y: 0 } : speed(samples))
    }
    const stop = new AbortController()
    addEventListener('pointermove', move, stop)
    addEventListener('pointerup', end, stop)
    addEventListener('pointercancel', end, stop)
  })
  // The click that ends a drag is not one on the button under it. One from the keyboard has no `detail`.
  element.addEventListener('click', (event) => dragged && event.detail && (event.preventDefault(), event.stopPropagation()), true)
}
