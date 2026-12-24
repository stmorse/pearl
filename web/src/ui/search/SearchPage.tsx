import { useEffect } from 'react'
import { pack } from '../../core/pack/service.ts'
import { search } from '../../core/search.ts'
import { words } from '../../core/words/service.ts'
import { useStore } from '../useStore.ts'
import { AnswerPanel } from './AnswerPanel.tsx'
import { ClueSearch } from './ClueSearch.tsx'
import { Choice } from './fields.tsx'
import { WordSearch } from './WordSearch.tsx'

export function SearchPage() {
  const { mode, selected } = useStore(search)

  useEffect(() => {
    words.start()
    pack.start()
  }, [])

  return (
    <div className="search-page" data-panel={selected !== null || undefined}>
      <section className="search-main">
        <h1 className="visually-hidden">Search</h1>
        <Choice
          label="What to search"
          options={[
            { value: 'words', label: 'Words' },
            { value: 'clues', label: 'Clues' },
          ]}
          value={mode}
          onChange={(next) => search.set((state) => ({ ...state, mode: next }))}
        />
        {mode === 'words' ? <WordSearch /> : <ClueSearch />}
      </section>
      {selected !== null && <AnswerPanel key={selected} answer={selected} />}
    </div>
  )
}
