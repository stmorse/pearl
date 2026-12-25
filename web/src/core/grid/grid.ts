// The grid itself: squares, blocks, numbering and slots. A grid is never
// changed in place; every edit makes a new one, which is what makes undo cheap.

/** What a black square holds. */
export const BLOCK = '#'

export type Direction = 'across' | 'down'

export interface Grid {
  readonly width: number
  readonly height: number
  /** Row by row: BLOCK, '' for an empty square, or its letter. */
  readonly cells: readonly string[]
}

/** A place an entry goes: two or more open squares in a row. */
export interface Slot {
  readonly number: number
  readonly direction: Direction
  /** Where its squares are in `Grid.cells`, in reading order. */
  readonly cells: readonly number[]
}

export interface Layout {
  /** The number printed in each square, or 0 for none. */
  readonly numbers: readonly number[]
  /** Across slots, then down slots, each in number order. */
  readonly slots: readonly Slot[]
  /** The slot running through each square, in each direction. */
  readonly slotAt: Readonly<Record<Direction, readonly (Slot | undefined)[]>>
}

export function emptyGrid(width: number, height = width): Grid {
  return { width, height, cells: Array.from({ length: width * height }, () => '') }
}

export function withCells(grid: Grid, changes: Iterable<readonly [index: number, value: string]>): Grid {
  const cells = [...grid.cells]
  for (const [index, value] of changes) cells[index] = value
  return { ...grid, cells }
}

/** The square that mirrors this one when the grid is turned upside down. */
export function mirrored(grid: Grid, index: number): number {
  return grid.cells.length - 1 - index
}

export function isSymmetric(grid: Grid): boolean {
  return grid.cells.every((cell, index) => (cell === BLOCK) === (grid.cells[mirrored(grid, index)] === BLOCK))
}

const layouts = new WeakMap<Grid, Layout>()

/** Numbers and slots for a grid. Worked out once per grid. */
export function layoutOf(grid: Grid): Layout {
  let layout = layouts.get(grid)
  if (!layout) {
    layout = computeLayout(grid)
    layouts.set(grid, layout)
  }
  return layout
}

function computeLayout({ width, height, cells }: Grid): Layout {
  const numbers = cells.map(() => 0)
  const across: Slot[] = []
  const down: Slot[] = []
  const slotAt = {
    across: cells.map((): Slot | undefined => undefined),
    down: cells.map((): Slot | undefined => undefined),
  }
  const isOpen = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && cells[y * width + x] !== BLOCK

  let number = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isOpen(x, y)) continue
      const startsAcross = !isOpen(x - 1, y) && isOpen(x + 1, y)
      const startsDown = !isOpen(x, y - 1) && isOpen(x, y + 1)
      if (!startsAcross && !startsDown) continue
      numbers[y * width + x] = ++number
      if (startsAcross) across.push(run('across', x, y, 1, 0))
      if (startsDown) down.push(run('down', x, y, 0, 1))
    }
  }
  return { numbers, slots: [...across, ...down], slotAt }

  function run(direction: Direction, x: number, y: number, dx: number, dy: number): Slot {
    const squares: number[] = []
    for (; isOpen(x, y); x += dx, y += dy) squares.push(y * width + x)
    const slot: Slot = { number, direction, cells: squares }
    for (const index of squares) slotAt[direction][index] = slot
    return slot
  }
}

/** What is in a slot so far, with `?` for each empty square: `C?T`. */
export function slotText(grid: Grid, slot: Slot): string {
  return slot.cells.map((index) => grid.cells[index] || '?').join('')
}

export function slotName(slot: Slot): string {
  return `${slot.number} ${slot.direction === 'across' ? 'Across' : 'Down'}`
}
