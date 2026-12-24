import type { Grid } from './grid.ts'

/** A rectangle of squares, given by two opposite corners. */
export interface Area {
  from: number
  to: number
}

export function areaSquares({ width }: Grid, { from, to }: Area): Set<number> {
  const [left, right] = [from % width, to % width].sort((a, b) => a - b)
  const [top, bottom] = [Math.floor(from / width), Math.floor(to / width)].sort((a, b) => a - b)
  const squares = new Set<number>()
  for (let y = top; y <= bottom; y++) for (let x = left; x <= right; x++) squares.add(y * width + x)
  return squares
}

/** Move the far corner one square, stopping at the grid's edges. */
export function stretch({ width, height }: Grid, { from, to }: Area, dx: number, dy: number): Area {
  const x = Math.min(Math.max((to % width) + dx, 0), width - 1)
  const y = Math.min(Math.max(Math.floor(to / width) + dy, 0), height - 1)
  return { from, to: y * width + x }
}
