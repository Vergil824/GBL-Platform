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
    <div className="min-h-screen bg-fuchsia-200">
      {/* Header */}
      <header className="border-b-2 bg-white/30 backdrop-blur-sm border-b px-8 py-6 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <h1 className="text-sm font-bold font-black uppercase tracking-widest">Create Game</h1>
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate('/tutor')}
              className="p-2 border-2 border-black bg-gray-200 text-black font-bold uppercase text-sm transition-all shadow-[3px_3px_0px_#000] 
              hover:shadow-none hover:translate-y-px hover:translate-x-px active:translate-y-px active:translate-x-px active:shadow-none rounded-md"
            >
              Dashboard
            </button>
            <button
              onClick={handleLogout}
              className="p-2 border-2 border-black bg-red-500 text-white font-bold uppercase text-sm transition-all shadow-[3px_3px_0px_#000] 
              hover:shadow-none hover:translate-y-px hover:translate-x-px active:translate-y-px active:translate-x-px active:shadow-none rounded-md"
            >
              Logout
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
          <section className="w-full h-full bg-amber-100 p-4 md:p-6 flex flex-col justify-between border-2 border-black rounded-lg">
            <div className="mb-2 text-2xl md:text-3xl font-bold uppercase tracking-widest">
              Question Editor
            </div>

            {/* Question Type Selector */}
            <div className="relative mb-4">
              <label htmlFor="question-type" className="ext-md font-bold uppercase tracking-wider mb-2 text-gray-600">
                Question Type
              </label>
              <select
                id="question-type"
                value={selectedQuestionType}
                onChange={(e) => {
                  setSelectedQuestionType(e.target.value as QType)
                  setFreeText('') // Clear free text when changing question type
                }}
                className="w-full p-2 mb-3 font-mono border-2 border-black bg-white focus:outline-none focus:ring-2 focus:ring-offset-2 
                focus:ring-orange-500 rounded-md" 
                // Added text-black
              >
                <option value="plain">Free Response</option>
                <option value="mcq">Multiple Choice Question</option>
              </select>
              {showPicker && (
                <div className="absolute top-full left-0 mt-2 w-max bg-white border border-gray-200 rounded-md shadow-lg z-10 space-y-1 p-1">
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

            {/* Free-text editor */}
            {selectedQuestionType === 'plain' && (
              <>
                <label className="ext-md font-bold uppercase tracking-wider mb-2 text-gray-600">Content</label>
                <textarea
                  value={freeText}
                  onChange={(e) => setFreeText(e.target.value)}
                  placeholder="Type your question content here..."
                  className="font-mono bg-white w-full h-64 rounded-xl border-2 border-black px-4 py-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 
                  focus:border-transparent"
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
                  className="bg-white w-full h-64 rounded-xl border-2 border-black px-4 py-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 
                  focus:border-transparent"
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
                        className="w-full rounded-xl border border-gray-300 px-4 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 
                        focus:border-transparent"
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
                          className="flex-shrink-0 w-8 h-8 border-2 border-black bg-pink-500 text-white font-bold text-lg hover:bg-pink-600 active:bg-pink-700
                    transition-all rounded-md flex items-center justify-center"
                        >
                          X
                        </button>
                      )}
                    </div>
                  ))}
                  <button
                    onClick={() => setMcqOptions([...mcqOptions, ''])}
                    className="w-4/9 p-3 border-2 border-black bg-white text-black font-bold uppercase text-lg transition-all shadow-[4px_4px_0px_#000] 
                    hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md"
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
                  className="w-6/10 p-3 border-2 border-black bg-orange-400 text-black font-bold uppercase text-lg transition-all shadow-[4px_4px_0px_#000] 
                  hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md disabled:opacity-50 "
                >
                  {selectedQuestionType === 'plain' ? 'Add as Free Response' : 'Add as MCQ'}
                </button>

                {!showPicker ? (
                  <button
                    onClick={() => setShowPicker(true)}
                    disabled={!banks}
                    className="flex-1 p-3 border-2 border-black bg-sky-400 text-black font-bold uppercase text-lg transition-all shadow-[4px_4px_0px_#000] 
                    hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md"
                  >
                    Add from Bank
                  </button>
                ) : (
                  <button
                    onClick={() => setShowPicker(false)}
                    className="flex-1 p-3 border-2 border-black bg-sky-400 text-black font-bold uppercase text-lg transition-all shadow-[4px_4px_0px_#000] 
                    hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md"
                  >
                    Close
                  </button>
                )}

                <button
                  onClick={startSession}
                  className="w-full mt-4 p-4 border-2 border-black bg-lime-400 text-black font-bold uppercase text-xl transition-all shadow-[4px_4px_0px_#000] 
                  hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md disabled:bg-gray-400 
                  disabled:shadow-none disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:translate-x-0 flex items-center justify-center gap-3"
                  title="Navigate to game lobby with current questions"
                >
                  Start Session
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M5 5l10 5-10 5z" />
                  </svg>
                </button>
              </div>

              {showPicker && (
                <div className="absolute top-full left-0 mt-2 w-max bg-white border border-gray-200 rounded-md shadow-lg z-10 space-y-1 p-1">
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
