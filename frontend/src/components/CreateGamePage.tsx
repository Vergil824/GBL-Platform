/**
 * CreateGamePage.tsx
 * -----------------------------------------------------------------------------
 * WHAT THIS FILE DOES
 * - Page container that wires UI + business logic:
 *   - Shows top banner (success/info/error) with 3s auto-dismiss
 *   - Hosts right-side editor (free text + add-from-bank menu)
 *   - Uses SelectedQuestionsPanel for the left-side list & import/export
 *   - On "Start Session" navigates to /game-lobby with payload in router state
 *
 * BACKEND-RELATED NOTES
 * - No backend calls here by default.
 * - To integrate with backend, replace/augment `startSession()` to POST the
 *   `buildSessionPayload()` result to your API, or pass via router state as now.
 * - Contract for backend payload is defined in useQuestions.ts (`SessionPayload`).
 *   If backend changes, update useQuestions.ts and keep navigation/export in sync.
 * -----------------------------------------------------------------------------
 */

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import SelectedQuestionsPanel from './SelectedQuestionsPanel'
import { useQuestions, type Banner, type QType } from './useQuestions'

/** Simple 6-digit PIN generator */
function genPin(): string {
  const n = Math.floor(100000 + Math.random() * 900000)
  return String(n)
}

/** Compose banner classes by tone */
function bannerClasses(tone: Banner['tone']) {
  if (tone === 'success') return 'border-green-200 bg-green-50 text-green-700'
  if (tone === 'error') return 'border-red-200 bg-red-50 text-red-700'
  return 'border-blue-200 bg-blue-50 text-blue-700' // info
}

interface CreateGamePageProps {
  onLogout?: () => void
}

export default function CreateGamePage({onLogout}: CreateGamePageProps) {
  const navigate = useNavigate()

  // Logout handler
  const handleLogout = () => {
    localStorage.removeItem('tutor_token')
    if (onLogout) {
      onLogout() // Update the auth state in App.tsx
    } else { // fallback: force a full page reload
      localStorage.removeItem('tutor_token')
      window.location.href = '/tutor'
    }
  }

  /** Banner (auto dismiss in 3s) */
  const [banner, setBanner] = useState<Banner | null>(null)
  useEffect(() => {
    if (!banner) return
    const t = setTimeout(() => setBanner(null), 3000)
    return () => clearTimeout(t)
  }, [banner])

  /** UI local states */
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [showPicker, setShowPicker] = useState(false)
  const [freeText, setFreeText] = useState('')
  const [selectedQuestionType, setSelectedQuestionType] = useState<QType>('plain') // New state for selected question type
  const [mcqOptions, setMcqOptions] = useState<string[]>(['', '']) // New state for MCQ options
  const [correctAnswerIndex, setCorrectAnswerIndex] = useState<number>(0) // New state for correct answer index

  /** Hook with all question logic; show errors/success via onBanner */
  const {
    banks,
    questions,
    addFromBank,
    addManualPlain,
    addManualMcq,
    removeSelected,
    getFullText,
    buildSessionPayload,
    importFromFile,
    exportCurrent,
  } = useQuestions({ onBanner: setBanner })

  /** Start session with payload (router state) */
  async function startSession() {
    const sessionPayload = buildSessionPayload()

    // generate the unique 6-char hex-like pin
    const hex = '0123456789ABCDEF'
    let pin = ''
    for (let i = 0; i < 6; i++) pin += hex[Math.floor(Math.random() * hex.length)]

    try {
      const token = localStorage.getItem('tutor_token') || ''
      const res = await fetch('/api/tutor/session/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` })
        },
        body: JSON.stringify({pin})
      })
      if (!res.ok) {
        throw new Error("Failed to start session")
      }
      navigate('/game-lobby', { state: { pin, sessionPayload } })
    } catch (e) {
      setBanner({ text: 'Failed to start session. Try again.', tone: 'error' })
    }
  }

  /** Add from bank with banner */
  function onAddFromBank(type: QType) {
    if (!banks) {
      setBanner({ text: 'Question banks are not loaded yet.', tone: 'info' })
      return
    }
    addFromBank(type)
    setShowPicker(false)
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="bg-white border-b px-8 py-6 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <h1 className="text-4xl font-extrabold tracking-tight text-gray-900">Create Game</h1>
          <div className="flex items-center gap-4">
            <button
              onClick={handleLogout}
              className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors"
            >
              Logout
            </button>
            <button
              onClick={() => navigate('/tutor')}
              className="px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 transition-colors text-sm"
            >
              Dashboard
            </button>
          </div>
        </div>
      </header>

      {/* Info banner */}
      {banner && (
        <div className="max-w-7xl mx-auto mt-4 px-6">
          <div className={`rounded-xl border px-4 py-3 text-sm ${bannerClasses(banner.tone)}`}>
            {banner.text}
          </div>
        </div>
      )}

      {/* Main */}
      <main className="max-w-7xl mx-auto p-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Left: Selected Questions (list + import/export) */}
          <SelectedQuestionsPanel
            questions={questions}
            expanded={expanded}
            setExpanded={setExpanded}
            onRemove={removeSelected}
            onImport={importFromFile}
            onExport={exportCurrent}
            getFullText={getFullText}
          />

          {/* Right: Editor + Add flow + Start Session */}
          <section className="bg-white border rounded-3xl p-6">
            <div className="text-center text-base font-semibold text-gray-800 mb-4">
              Question Editor
            </div>

            {/* Question Type Selector */}
            <div className="mb-4">
              <label htmlFor="question-type" className="block text-sm font-medium text-gray-700 mb-2">
                Question Type
              </label>
              <select
                id="question-type"
                value={selectedQuestionType}
                onChange={(e) => {
                  setSelectedQuestionType(e.target.value as QType)
                  setFreeText('') // Clear free text when changing question type
                }}
                className="mt-1 block w-full pl-3 pr-10 py-2 text-base border-gray-300 focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm rounded-md bg-gray-100 text-black" // Added text-black
              >
                <option value="plain">Free Response</option>
                <option value="mcq">Multiple Choice Question</option>
              </select>
            </div>

            {/* Free-text editor */}
            {selectedQuestionType === 'plain' && (
              <>
                <label className="block text-sm font-medium text-gray-700 mb-2">Content</label>
                <textarea
                  value={freeText}
                  onChange={(e) => setFreeText(e.target.value)}
                  placeholder="Type your question content here... (optional - random bank pick does not use this)"
                  className="w-full h-64 rounded-xl border border-gray-300 px-4 py-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
              </>
            )}

            {selectedQuestionType === 'mcq' && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Question</label>
                <textarea
                  value={freeText} // Using freeText for the MCQ question for now
                  onChange={(e) => setFreeText(e.target.value)}
                  placeholder="Type your multiple choice question here..."
                  className="w-full h-32 rounded-xl border border-gray-300 px-4 py-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent mb-4"
                />
                <label className="block text-sm font-medium text-gray-700 mb-2">Options</label>
                {/* Placeholder for MCQ options */}
                <div className="border rounded-xl p-4 bg-gray-50">
                  {mcqOptions.map((option, index) => (
                    <div key={index} className="flex items-center space-x-2 mb-2 bg-white p-2 rounded-md">
                      <input
                        type="radio"
                        name="correct-option"
                        checked={correctAnswerIndex === index}
                        onChange={() => setCorrectAnswerIndex(index)}
                        className="form-radio h-4 w-4 text-blue-600"
                      />
                      <input
                        type="text"
                        value={option}
                        onChange={(e) => {
                          const newOptions = [...mcqOptions]
                          newOptions[index] = e.target.value
                          setMcqOptions(newOptions)
                        }}
                        placeholder={`Option ${index + 1}`}
                        className="w-full rounded-xl border border-gray-300 px-4 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      />
                      {mcqOptions.length > 2 && (
                        <button
                          onClick={() => {
                            const newOptions = mcqOptions.filter((_, i) => i !== index)
                            setMcqOptions(newOptions)
                            if (correctAnswerIndex === index) {
                              setCorrectAnswerIndex(0) // Reset if the correct answer is removed
                            } else if (correctAnswerIndex > index) {
                              setCorrectAnswerIndex(prev => prev - 1) // Adjust index if option before it is removed
                            }
                          }}
                          className="text-red-600 hover:text-red-800"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    onClick={() => setMcqOptions([...mcqOptions, ''])}
                    className="mt-4 inline-flex items-center rounded-xl bg-blue-600 text-white px-5 py-2.5 text-base hover:bg-blue-700"
                  >
                    Add Option
                  </button>
                </div>
              </div>
            )}

            {/* Buttons */}
            <div className="mt-6 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={() => {
                    const text = freeText.trim()
                    if (selectedQuestionType === 'plain') {
                      if (!text) return
                      addManualPlain(text)
                      setFreeText('')
                    } else if (selectedQuestionType === 'mcq') {
                      const validOptions = mcqOptions.filter(opt => opt.trim() !== '')
                      if (!text || validOptions.length < 2) {
                        setBanner({ text: 'MCQ needs a question and at least two options.', tone: 'error' })
                        return
                      }
                      addManualMcq(text, validOptions, correctAnswerIndex)
                      setFreeText('')
                      setMcqOptions(['', '']) // Reset MCQ options
                      setCorrectAnswerIndex(0) // Reset correct answer index
                    }
                  }}
                  disabled={selectedQuestionType === 'plain' ? !freeText.trim() : !freeText.trim() || mcqOptions.filter(opt => opt.trim() !== '').length < 2}
                  className="inline-flex items-center rounded-xl bg-blue-600 text-white px-5 py-2.5 text-base hover:bg-blue-700 disabled:opacity-50"
                >
                  {selectedQuestionType === 'plain' ? 'Add as Free Response' : 'Add as MCQ'}
                </button>

                {!showPicker ? (
                  <button
                    onClick={() => setShowPicker(true)}
                    disabled={!banks}
                    className="inline-flex items-center rounded-xl px-5 py-2.5 text-base border border-gray-300 hover:bg-gray-50 disabled:opacity-50 text-neutral-900"
                  >
                    Add (from Bank)
                  </button>
                ) : (
                  <button
                    onClick={() => setShowPicker(false)}
                    className="inline-flex items-center rounded-xl px-5 py-2.5 text-base border border-gray-300 hover:bg-gray-50 text-neutral-900"
                  >
                    Cancel
                  </button>
                )}

                <button
                  onClick={startSession}
                  className="ml-auto inline-flex items-center rounded-xl bg-green-600 text-white px-5 py-2.5 text-base hover:bg-green-700"
                  title="Navigate to game lobby with current questions"
                >
                  Start Session
                </button>
              </div>

              {showPicker && (
                <div className="space-y-3">
                  <button
                    onClick={() => onAddFromBank('plain')}
                    className="w-full text-left px-4 py-3 rounded-xl border bg-white text-gray-800 hover:bg-gray-50 border-gray-300"
                  >
                    plain text
                  </button>
                  <button
                    onClick={() => onAddFromBank('mcq')}
                    className="w-full text-left px-4 py-3 rounded-xl border bg-white text-gray-800 hover:bg-gray-50 border-gray-300"
                  >
                    mcq
                  </button>
                  <button
                    onClick={() => onAddFromBank('order')}
                    className="w-full text-left px-4 py-3 rounded-xl border bg-white text-gray-800 hover:bg-gray-50 border-gray-300"
                  >
                    order
                  </button>
                  <button
                    onClick={() => onAddFromBank('dropdown')}
                    className="w-full text-left px-4 py-3 rounded-xl border bg-white text-gray-800 hover:bg-gray-50 border-gray-300"
                  >
                    dropdown
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}
