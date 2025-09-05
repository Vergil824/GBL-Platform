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
    <section className="bg-gray-50 border rounded-3xl p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="text-center text-base font-semibold text-gray-800">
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
            className="text-xs px-3 py-1 rounded-md border border-gray-300 hover:bg-blue-700 text-white bg-blue-600"
            title="Import questions from a JSON file"
          >
            Import
          </button>
          <button
            onClick={onExport}
            className="text-xs px-3 py-1 rounded-md border border-gray-300 hover:bg-green-700 text-white bg-green-600"
            title="Export current questions as JSON"
          >
            Export
          </button>
        </div>
      </div>

      {questions.length === 0 ? (
        <div className="h-72 rounded-xl border border-dashed border-gray-300 flex items-center justify-center text-gray-400 text-sm">
          No questions yet
        </div>
      ) : (
        <ul className="space-y-4 max-h-[70vh] overflow-auto pr-1">
          {questions.map((q, idx) => (
            <li key={q.id} className="rounded-2xl border bg-white px-5 py-4 shadow-sm">
              {/* Header row */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-gray-900">
                    {`Question ${idx + 1}`}
                  </div>
                  <div className="mt-1 text-xs font-medium text-blue-600 tracking-wide">
                    {q.type.toUpperCase()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setExpanded(s => ({ ...s, [q.id]: !s[q.id] }))}
                    className="text-xs px-3 py-1 rounded-md border border-gray-300 hover:bg-gray-500 text-white bg-gray-400"
                  >
                    {expanded[q.id] ? 'Collapse' : 'Show full'}
                  </button>
                  <button
                    onClick={() => onRemove(q.id)}
                    className="text-xs px-3 py-1 rounded-md border border-red-400 hover:bg-red-600 text-wite bg-red-500"
                    title="Delete"
                  >
                    <TrashIcon className="w-3.5 h-3.5" />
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
    </section>
  )
}
