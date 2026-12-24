import { expect, it } from 'vitest'
import { editWords, FIRST_PAGE, search, sortWords } from './search.ts'

it('goes back to the first page unless more rows were asked for', () => {
  editWords({ limit: 700 })
  expect(search.get().words.limit).toBe(700)
  editWords({ pattern: 'A*' })
  expect(search.get().words).toMatchObject({ pattern: 'A*', limit: FIRST_PAGE.words })
})

it('picks a sensible direction for a new column and reverses a repeated one', () => {
  sortWords('uses')
  expect(search.get().words).toMatchObject({ sort: 'uses', descending: true })
  sortWords('uses')
  expect(search.get().words.descending).toBe(false)
  sortWords('word')
  expect(search.get().words).toMatchObject({ sort: 'word', descending: false })
})
