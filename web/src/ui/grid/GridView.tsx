import { type KeyboardEvent, type PointerEvent, type Ref, useMemo, useRef } from 'react'
import { type Area, areaSquares, stretch } from '../../core/grid/area.ts'
import {
  backspace,
  clear,
  currentSlot,
  type Editing,
  move,
  pick,
  redo,
  step,
  toEnd,
  toggleBlock,
  turn,
  type,
  undo,
} from '../../core/grid/editing.ts'
import { BLOCK, layoutOf, slotName } from '../../core/grid/grid.ts'

const SQUARE = 36

const KEYS: Record<string, (state: Editing) => Editing> = {
  ' ': turn,
  '.': (state) => toggleBlock(state),
  ArrowLeft: (state) => move(state, -1, 0),
  ArrowRight: (state) => move(state, 1, 0),
  ArrowUp: (state) => move(state, 0, -1),
  ArrowDown: (state) => move(state, 0, 1),
  Home: (state) => toEnd(state, 'first'),
  End: (state) => toEnd(state, 'last'),
  Backspace: backspace,
  Delete: clear,
}

const ARROWS: Record<string, [dx: number, dy: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** At or below these, a square is tinted: few letters are left that work there. */
export const TIGHT = 2
export const FEW = 5

interface Props {
  ref: Ref<SVGSVGElement>
  state: Editing
  /** Whether a click places blocks instead of selecting. */
  placingBlocks: boolean
  /** How many letters could go in each empty square, if known. */
  letters: readonly number[] | null
  /** Letters of a fill not yet accepted. */
  proposed: ReadonlyMap<number, string> | null
  area: Area | null
  apply: (edit: (state: Editing) => Editing) => void
  setArea: (area: Area | null) => void
  accept: () => void
  discard: () => void
}

export function GridView(props: Props) {
  const { ref, state, placingBlocks, letters, proposed, area, apply, setArea, accept, discard } = props
  const { grid, cursor } = state
  const { numbers } = layoutOf(grid)
  const slot = currentSlot(state)
  const inSlot = useMemo(() => new Set(slot?.cells), [slot])
  const inArea = useMemo(() => (area ? areaSquares(grid, area) : null), [grid, area])
  /** The square pressed, until release. `turns`: letting go there switches direction. */
  const press = useRef<{ from: number; turns: boolean } | null>(null)

  function onKeyDown(event: KeyboardEvent) {
    const key = event.key
    if (event.altKey) return
    if (event.ctrlKey || event.metaKey) {
      const lower = key.toLowerCase()
      if (lower === 'z') apply(event.shiftKey ? redo : undo)
      else if (lower === 'y' && event.ctrlKey) apply(redo)
      else return
    } else if (key === 'Tab') {
      // Past the last slot Tab goes on to the rest of the page, as usual.
      const next = step(state, event.shiftKey ? -1 : 1)
      if (!next) return
      apply(() => next)
    } else if (key === 'Escape') {
      if (proposed) discard()
      else if (area) setArea(null)
      else (event.currentTarget as SVGSVGElement).blur()
    } else if (key === 'Enter' && proposed) {
      accept()
    } else if (event.shiftKey && Object.hasOwn(ARROWS, key)) {
      setArea(stretch(grid, area ?? { from: cursor, to: cursor }, ...ARROWS[key]))
    } else if (/^[a-z]$/i.test(key)) {
      apply((current) => type(current, key.toUpperCase()))
    } else if (Object.hasOwn(KEYS, key)) {
      apply(KEYS[key])
    } else {
      return
    }
    event.preventDefault()
  }

  /** The square under the pointer, if any. */
  function squareAt({ clientX, clientY }: PointerEvent): number | null {
    const index = document.elementFromPoint(clientX, clientY)?.closest('.grid [data-index]')?.getAttribute('data-index')
    return index ? Number(index) : null
  }

  function onPointerDown(event: PointerEvent) {
    const index = squareAt(event)
    if (event.button !== 0 || index === null) return
    if (placingBlocks) return apply((current) => toggleBlock(current, index))
    if (inArea && !inArea.has(index)) setArea(null)
    press.current = { from: index, turns: index === cursor }
    if (index !== cursor) apply((current) => pick(current, index))
  }

  function onPointerUp() {
    // Not on the way down, or starting a drag here would switch direction too.
    if (press.current?.turns) apply(turn)
    press.current = null
  }

  /** Dragging marks an area. */
  function onPointerMove(event: PointerEvent) {
    if (!press.current || event.pointerType === 'touch') return
    if (event.buttons === 0) {
      press.current = null
      return
    }
    const { from } = press.current
    const to = squareAt(event)
    // Nothing until the pointer leaves the first square, so a click stays a click.
    if (to === null || to === (area?.from === from ? area.to : from)) return
    press.current.turns = false
    setArea({ from, to })
  }

  return (
    <>
      <svg
        ref={ref}
        className="grid"
        viewBox={`-1 -1 ${grid.width * SQUARE + 2} ${grid.height * SQUARE + 2}`}
        role="application"
        aria-label={`Crossword grid, ${grid.width} by ${grid.height}`}
        tabIndex={0}
        data-placing={placingBlocks || undefined}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (press.current = null)}
      >
        {grid.cells.map((cell, index) => {
          const kind = cell === BLOCK ? 'block' : inSlot.has(index) ? 'slot' : 'open'
          const letter = cell || proposed?.get(index)
          const fit = letter ? null : fitOf(letters?.[index])
          return (
            <g
              key={index}
              data-index={index}
              data-kind={kind}
              data-cursor={index === cursor || undefined}
              transform={`translate(${(index % grid.width) * SQUARE} ${Math.floor(index / grid.width) * SQUARE})`}
            >
              <rect width={SQUARE} height={SQUARE} />
              {fit && <rect className="fit" data-fit={fit} width={SQUARE} height={SQUARE} />}
              {fit === 'none' && <path className="dead" d="M12 14 24 26M24 14 12 26" />}
              {numbers[index] > 0 && (
                <text className="number" x={2.5} y={10}>
                  {numbers[index]}
                </text>
              )}
              {cell !== BLOCK && letter && (
                <text className="letter" data-proposed={cell === '' || undefined} x={SQUARE / 2} y={30}>
                  {letter}
                </text>
              )}
            </g>
          )
        })}
        {inArea && area && <AreaOutline squares={inArea} width={grid.width} />}
        {/* Drawn last so its outline is not covered by neighbouring squares. */}
        <rect
          className="cursor"
          x={(cursor % grid.width) * SQUARE + 1}
          y={Math.floor(cursor / grid.width) * SQUARE + 1}
          width={SQUARE - 2}
          height={SQUARE - 2}
        />
      </svg>
      <p className="visually-hidden" aria-live="polite">
        {describe(state)}
      </p>
    </>
  )
}

function describe(state: Editing): string {
  const { grid, cursor } = state
  const cell = grid.cells[cursor]
  const slot = currentSlot(state)
  const where = `Row ${Math.floor(cursor / grid.width) + 1}, column ${(cursor % grid.width) + 1}`
  return [where, cell === BLOCK ? 'block' : cell || 'empty', slot && slotName(slot)].filter(Boolean).join(', ')
}

function AreaOutline({ squares, width }: { squares: Set<number>; width: number }) {
  const all = [...squares]
  const [first, last] = [all[0], all[all.length - 1]]
  const [x, y] = [first % width, Math.floor(first / width)]
  return (
    <rect
      className="area"
      x={x * SQUARE}
      y={y * SQUARE}
      width={((last % width) - x + 1) * SQUARE}
      height={(Math.floor(last / width) - y + 1) * SQUARE}
    />
  )
}

export type Fit = 'none' | 'tight' | 'few'

function fitOf(letters: number | undefined): Fit | null {
  if (letters === undefined || letters > FEW) return null
  return letters === 0 ? 'none' : letters <= TIGHT ? 'tight' : 'few'
}
