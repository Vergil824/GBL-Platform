/**
 * SelectedQuestionsPanel.tsx
 * -----------------------------------------------------------------------------
 * WHAT THIS FILE DOES
 * - Pure presentational component for the left column:
 *   - Renders the selected question list (expand/collapse, delete)
 *   - Provides Import (file input) / Export (button) UI
 * - All business logic is passed in via props (import handler, export handler, etc.).
 *
 * BACKEND-RELATED NOTES
 * - No direct backend calls here.
 * - Import/Export are UI triggers; actual JSON parsing/serialization follows the
 *   payload shape defined in useQuestions.ts and can be posted to backend elsewhere.
 * -----------------------------------------------------------------------------
 */

import { TrashIcon } from '@radix-ui/react-icons'
import React, { useRef } from 'react'
import type { McqItem, SelectedQuestion } from './useQuestions'


type Props = {
  questions: SelectedQuestion[]
  expanded: Record<string, boolean>
  setExpanded: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
  onRemove: (id: string) => void
  onImport: (file: File) => void
  onExport: () => void
  getFullText: (q: SelectedQuestion) => string
}

export default function SelectedQuestionsPanel({
  questions,
  expanded,
  setExpanded,
  onRemove,
  onImport,
  onExport,
  getFullText,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  function triggerImport() {
    fileInputRef.current?.click()
  }

  function handleImportChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.currentTarget.value = ''
    if (file) onImport(file)
  }

  return (
    <section className="w-full h-full bg-amber-100 p-4 md:p-6 flex flex-col justify-between border-2 border-black rounded-lg">
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between mb-4">
        <div className="text-2xl md:text-3xl font-bold uppercase tracking-widest">
          Selected Questions
        </div>

        {/* Import / Export buttons */}
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleImportChange}
          />
          <button
            onClick={triggerImport}
            className="font-bold border-2 border-black px-4 py-2 bg-sky-300 t-bold uppercase text-sm transition-all shadow-[4px_4px_0px_#000] 
            hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md"
            title="Import questions from a JSON file"
          >
            Import
          </button>
          <button
            onClick={onExport}
            className="font-bold border-2 border-black px-4 py-2 bg-sky-300 t-bold uppercase text-sm transition-all shadow-[4px_4px_0px_#000] 
            hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md"
            title="Export current questions as JSON"
          >
            Export
          </button>
        </div>
      </div>
      {questions.length === 0 ? (
        <div className="overflow-y-auto px-20 flex-none h-72 rounded-xl border border-dashed border-gray-300 items-center justify-center text-gray-400 text-sm">
          No questions yet
        </div>
      ) : (
        <ul className="flex flex-col space-y-4 max-h-[70vh] overflow-auto pr-1">
          {questions.map((q, idx) => (
            <li key={q.id} className="flex flex-col gap-4 p-3 border-2 border-black bg-sky-200 transition-all shadow-[4px_4px_0px_#000] 
            rounded-md">
              <div className="flex items-start justify-between w-full">
              {/* Header row */}
                <div className="min-w-0">
                  <div className="flex font-mono text-sm text-gray-900 break-words line-clamp-2">
                    <span className="font-bold pt-px mr-2">{`${idx + 1}.  `}</span>
                    <p className="break-words line-clamp-1">{q.content}</p>
                  </div>
                  <div className="text-xs font-bold uppercase text-sky-800 bg-sky-300 px-2 py-0.5 rounded-full self-start mt-2 ml-6 max-w-25">
                    {q.type.toUpperCase()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setExpanded(s => ({ ...s, [q.id]: !s[q.id] }))}
                    className="w-20 h-8 border-2 border-black bg-blue-500 text-white font-bold text-lg hover:bg-blue-600 active:bg-blue-700 transition-all 
                    rounded-md"
                  >
                    {expanded[q.id] ? 'Collapse' : 'Show'}
                  </button>
                  <button
                    onClick={() => onRemove(q.id)}
                    className="flex-shrink-0 w-8 h-8 border-2 border-black bg-pink-500 text-white font-bold text-lg hover:bg-pink-600 active:bg-pink-700
                    transition-all rounded-md flex items-center justify-center"
                    title="Delete"
                  >
                    X
                  </button>
                </div>
              </div>

              {/* Expanded body */}
              {expanded[q.id] && (
                <div className="mt-3 text-sm text-gray-700 whitespace-pre-wrap break-words">
                  {q.type === 'mcq' ? (
                    <div>
                      <p className="font-bold text-gray-900">{(q.payload as McqItem).question}</p>
                      <ul className="mt-2 space-y-1">
                        {(q.payload as McqItem).options.map((option, optionIndex) => (
                          <li
                            key={optionIndex}
                            className={`p-2 rounded-md ${optionIndex === (q.payload as McqItem).answerIndex ? 'bg-green-100 text-green-800' : ''}`}
                          >
                            {String.fromCharCode(65 + optionIndex)}. {option}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    getFullText(q)
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
    </section>
  )
}
