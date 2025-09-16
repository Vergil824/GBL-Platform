/**
 * SelectedQuestionsPanel.tsx
 * -----------------------------------------------------------------------------
 * WHAT THIS FILE DOES
 * - Pure presentational component for the left column:
 *   - Renders the selected question list (expand/collapse, delete, reorder)
 *   - Provides Import (file input) / Export (button) UI
 * - All business logic is passed in via props (import handler, export handler, etc.).
 *
 * BACKEND-RELATED NOTES
 * - No direct backend calls here.
 * - Import/Export are UI triggers; actual JSON parsing/serialization follows the
 *   payload shape defined in useQuestions.ts and can be posted to backend elsewhere.
 * -----------------------------------------------------------------------------
 */

import DOMPurify from 'dompurify'
import { marked } from 'marked'
import React, { useRef, useState } from 'react'
import type { McqItem, PlainItem, SelectedQuestion } from './useQuestions'
import { labelForType } from './useQuestions'

type Props = {
  questions: SelectedQuestion[]
  expanded: Record<string, boolean>
  setExpanded: React.Dispatch<React.SetStateAction<Record<string, boolean>>>
  onRemove: (id: string) => void
  onImport: (file: File) => void
  onExport: () => void
  getFullText: (q: SelectedQuestion) => string
  /** Reorder handler (from index -> to index) */
  onReorder: (from: number, to: number) => void
  onEdit: (q: SelectedQuestion) => void
  editingId: string | null
}

export default function SelectedQuestionsPanel({
  questions,
  expanded,
  setExpanded,
  onRemove,
  onImport,
  onExport,
  getFullText,
  onReorder,
  onEdit,
  editingId,
}: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // --- Drag & Drop state ---
  const dragIndexRef = useRef<number | null>(null)
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)

  /** Trigger hidden file input */
  function triggerImport() {
    fileInputRef.current?.click()
  }

  /** Handle file selection */
  function handleImportChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.currentTarget.value = ''
    if (file) onImport(file)
  }

  /** Start dragging */
  function handleDragStart(e: React.DragEvent<HTMLLIElement>, idx: number) {
    dragIndexRef.current = idx
    setDraggingIndex(idx)
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move'
      // Set a tiny drag image to avoid browser default snapshot
      const img = new Image()
      img.src =
        'data:image/svg+xml;charset=utf-8,' +
        encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>')
      e.dataTransfer.setDragImage(img, 0, 0)
    }
  }

  /** While dragging over a target */
  function handleDragOver(e: React.DragEvent<HTMLLIElement>, idx: number) {
    e.preventDefault()
    setOverIndex(idx)
  }

  /** Entering a new target */
  function handleDragEnter(idx: number) {
    setOverIndex(idx)
  }

  /** Leaving a target (we keep highlight until drop for better UX) */
  function handleDragLeave(_e: React.DragEvent<HTMLLIElement>, _idx: number) {
    // optional: could reset highlight here
  }

  /** Dropping onto a target */
  function handleDrop(idx: number) {
    const from = dragIndexRef.current
    if (from !== null && from !== idx) onReorder(from, idx)
    dragIndexRef.current = null
    setDraggingIndex(null)
    setOverIndex(null)
  }

  /** End of drag (clean up state) */
  function handleDragEnd() {
    dragIndexRef.current = null
    setDraggingIndex(null)
    setOverIndex(null)
  }

  /** Visual drop indicator shown above the hovered card */
  function DropIndicator() {
    return (
      <div className="h-3 -mb-3 px-1">
        <div className="h-2 w-full rounded-full bg-blue-400/80 animate-pulse shadow-[0_0_0_2px_rgba(59,130,246,0.35)]" />
      </div>
    )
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
          <div className="overflow-y-auto px-20 flex-none h-72 rounded-xl border border-dashed border-gray-500 flex items-center justify-center text-gray-400 text-sm">
            No questions yet
          </div>
        ) : (
          <ul className="flex flex-col space-y-4 max-h-[70vh] overflow-auto pr-1 pb-3">
            {questions.map((q, idx) => {
              const isDragging = draggingIndex === idx
              const isOver = overIndex === idx

              return (
                <React.Fragment key={q.id}>
                  {/* Drop indicator appears above the hovered card */}
                  {isOver && <DropIndicator />}

                  <li
                    draggable
                    onDragStart={(e) => handleDragStart(e, idx)}
                    onDragOver={(e) => handleDragOver(e, idx)}
                    onDragEnter={() => handleDragEnter(idx)}
                    onDragLeave={(e) => handleDragLeave(e, idx)}
                    onDrop={() => handleDrop(idx)}
                    onDragEnd={handleDragEnd}
                    className={[
                      'flex flex-col gap-4 p-3 border-2 border-black bg-sky-200 rounded-md transition-all duration-150',
                      'shadow-[4px_4px_0px_#000]',
                      'select-none',
                      isDragging ? 'opacity-60 rotate-[-1.5deg] scale-[0.985] cursor-grabbing shadow-[8px_8px_0px_#000]' : 'cursor-grab',
                      isOver ? 'ring-4 ring-offset-2 ring-blue-400' : '',
                    ].join(' ')}
                    title="Drag to reorder"
                  >
                    <div className="flex items-start justify-between w-full">
                      {/* Header row */}
                      <div className="min-w-0">
                        <div className="flex font-mono text-sm text-gray-900 break-words line-clamp-2 items-start">
                          {/* Drag handle */}
                          <span
                            className="font-bold pt-px mr-2 cursor-grab select-none"
                            aria-label="Drag handle"
                          >
                            ≡
                          </span>
                          <span className="font-bold pt-px mr-2">{`${idx + 1}.  `}</span>
                          <p className="break-words line-clamp-1">{q.content}</p>
                        </div>
                        <div className="text-xs font-bold uppercase text-sky-800 bg-sky-300 px-2 py-0.5 rounded-full self-start mt-2 ml-6 max-w-32 text-center flex items-center justify-center">
                          {labelForType(q.type)}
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
                          onClick={() => onEdit(q)}
                          className="w-16 h-8 border-2 border-black bg-yellow-400 text-black font-bold text-lg hover:bg-yellow-500 active:bg-yellow-600 transition-all rounded-md"
                          title="Edit"
                        >
                          Edit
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
                        ) : q.type === 'plain' ? (
                          <div>
                            <div className="mt-3">
                                <div className="font-semibold text-gray-800">Title: {(q.payload as PlainItem).title || 'Untitled'}</div>
                            </div>
                            {(() => {
                              const p = q.payload as PlainItem
                              const rawScenario = p.scenario || ''
                              const htmlScenario = DOMPurify.sanitize(marked.parse(rawScenario) as string)
                              return (rawScenario) ? (
                                <div className="mt-3">
                                    <div className="font-semibold text-gray-800">Scenario:</div>
                                    <div className="prose prose-sm max-w-none mt-2" dangerouslySetInnerHTML={{ __html: htmlScenario }} />
                                </div>
                              ) : null
                            })()}
                            {(() => {
                              const p = q.payload as PlainItem
                              const rawQuestionText = p.questionText || ''
                              const htmlQuestionText = DOMPurify.sanitize(marked.parse(rawQuestionText) as string)
                              return (rawQuestionText) ? (
                                <div className="mt-3">
                                    <div className="font-semibold text-gray-800">Question:</div>
                                    <div className="prose prose-sm max-w-none mt-2" dangerouslySetInnerHTML={{ __html: htmlQuestionText }} />
                                </div>
                              ) : null
                            })()}
                            {!!(q.payload as PlainItem).marking_criteria?.length && (
                              <div className="mt-3">
                                <div className="font-semibold text-gray-800">Marking Rubric:</div>
                                <ul className="list-disc ml-5 mt-1 space-y-1">
                                  {(q.payload as PlainItem).marking_criteria!.map((c, idx) => (
                                    <li key={idx}>
                                      <span className="font-medium">[{c.points} pts]</span> {c.criterion}
                                      {c.details && (
                                        <div className="text-xs text-gray-600 mt-1">{c.details}</div>
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}
                          </div>
                        ) : (
                          getFullText(q)
                        )}
                      </div>
                    )}

                    {/* Small label when dragging this item */}
                    {isDragging && (
                      <div className="self-start mt-1 text-[10px] font-bold uppercase bg-blue-500 text-white px-2 py-0.5 rounded">
                        dragging…
                      </div>
                    )}
                    {editingId === q.id && (
                      <div className="self-start mt-1 text-[10px] font-bld uppercase bg-yellow-400 text-black px-2 py-0.5 rounded">
                        editing...
                      </div>
                    )}
                  </li>
                </React.Fragment>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
