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
import { QuestionTypeCombobox } from './QuestionTypeCombobox'
import SelectedQuestionsPanel from './SelectedQuestionsPanel'
import { useQuestions, type Banner, type MarkingCriterion, type McqItem, type PlainItem, type QType, type SelectedQuestion } from './useQuestions'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog'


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
  const [showAIDialog, setShowAIDialog] = useState(false)
  const [freeText, setFreeText] = useState('')
  // Free Response structured fields
  const [plainTitle, setPlainTitle] = useState('')
  const [plainScenario, setPlainScenario] = useState('')
  const [rubric, setRubric] = useState<MarkingCriterion[]>([])
  // New state for question text in Free Response
  const [plainQuestionText, setPlainQuestionText] = useState('')
  const [selectedQuestionType, setSelectedQuestionType] = useState<QType>('plain') // New state for selected question type
  const [mcqOptions, setMcqOptions] = useState<string[]>(['', '']) // New state for MCQ options
  const [correctAnswerIndex, setCorrectAnswerIndex] = useState<number>(0) // New state for correct answer index
  const [editingId, setEditingId] = useState<string | null>(null)

  const [answeringTime, setAnsweringTime] = useState('150'); // default value is 150s

  // AI dialog states
  const [aiRequirements, setAiRequirements] = useState('')
  const [aiDifficulty, setAiDifficulty] = useState<'easy' | 'medium' | 'hard' | ''>('')
  const [aiOptionsCount, setAiOptionsCount] = useState<number>(4)
  const [aiLoading, setAiLoading] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [aiElapsedMs, setAiElapsedMs] = useState(0)

  useEffect(() => {
    if (!aiLoading) {
      setAiElapsedMs(0)
      return
    }

    const startedAt = Date.now()
    setAiElapsedMs(0)

    const interval = setInterval(() => {
      setAiElapsedMs(Date.now() - startedAt)
    }, 100)

    return () => clearInterval(interval)
  }, [aiLoading])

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
    reorderSelected, // <-- added
    updatePlain,
    updateMcq,
  } = useQuestions({ onBanner: setBanner })

  // Derived validation for rubric total
  const rubricTotal = rubric.reduce((sum, c) => sum + (Number(c.points) || 0), 0)
  const rubricIsValid = rubric.length > 0 && rubricTotal === 100
  const aiElapsedSeconds = (aiElapsedMs / 1000).toFixed(1)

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
        body: JSON.stringify({ pin, answering_time: Number(answeringTime)})
      })
      if (!res.ok) {
        throw new Error("Failed to start session")
      }
      // persist payload + pin for lobby usage/reload safety
      try {
        sessionStorage.setItem('tutor_session_payload', JSON.stringify(sessionPayload))
        sessionStorage.setItem('tutor_session_pin', pin)
        sessionStorage.setItem('tutor_answering_time', '30')
        sessionStorage.setItem('tutor_reading_time', '30')
      } catch (_err) {
        console.warn('[CreateGamePage] failed to persist session payload', _err)
      }
      navigate('/game-lobby', { state: { pin, sessionPayload } })
    } catch {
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

  function startEditing(q: SelectedQuestion) {
    setShowPicker(false)
    setExpanded(s => ({ ...s, [q.id]: true}))
    setSelectedQuestionType(q.type)
    if (q.type === 'plain') {
      const p = q.payload as PlainItem
      setPlainTitle(p.title || '')
      setPlainScenario(p.scenario || '')
      setPlainQuestionText(p.questionText || '')
      setRubric(Array.isArray(p.marking_criteria) ? p.marking_criteria : [])
    } else if (q.type === 'mcq') {
      const p = q.payload as McqItem
      setFreeText(p.question || '')
      setMcqOptions(p.options?.length ? p.options : ['', ''])
      setCorrectAnswerIndex(typeof p.answerIndex === 'number' ? p.answerIndex : 0)
    }
    setEditingId(q.id)
  }

  function cancelEditing() {
    setEditingId(null)
    setPlainTitle('')
    setPlainScenario('')
    setPlainQuestionText('')
    setRubric([])
    setFreeText('')
    setMcqOptions(['', ''])
    setCorrectAnswerIndex(0)
  }

  async function generateWithAI() {
    setAiError(null)
    if (!aiRequirements.trim()) {
      setAiError('Requirements is required.')
      return
    }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 60000)
    setAiLoading(true)
    try {
      const token = localStorage.getItem('tutor_token') || ''
      const body: any = {
        type: selectedQuestionType,
        requirements: aiRequirements,
      }
      if (aiDifficulty) body.difficulty = aiDifficulty
      if (selectedQuestionType === 'mcq') body.optionsCount = aiOptionsCount

      const res = await fetch('/api/tutor/ai/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` })
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })

      if (res.status === 401) {
        setAiError('Unauthorized. Please re-authenticate as tutor.')
        return
      }

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setAiError((data as any)?.error || 'Failed to generate with AI.')
        return
      }

      const data = await res.json()

      if (selectedQuestionType === 'plain') {
        const title = (data as any)?.title?.toString?.() || ''
        const scenario = (data as any)?.scenario?.toString?.() || ''
        const questionText = (data as any)?.questionText?.toString?.() || ''
        const criteria = Array.isArray((data as any)?.marking_criteria) ? (data as any).marking_criteria : []

        setPlainTitle(title)
        setPlainScenario(scenario)
        setPlainQuestionText(questionText)
        try {
          const mapped: MarkingCriterion[] = criteria.map((c: any) => ({
            points: Number(c?.points ?? 0) || 0,
            criterion: (c?.criterion ?? '').toString(),
            details: (c?.details ?? '').toString(),
          }))
          setRubric(mapped)
        } catch {
          setRubric([])
        }
      } else if (selectedQuestionType === 'mcq') {
        const question = (data as any)?.question?.toString?.() || ''
        const options = Array.isArray((data as any)?.options) ? (data as any).options.map((o: any) => (o ?? '').toString()) : []
        const answerIndex = typeof (data as any)?.answerIndex === 'number' ? (data as any).answerIndex : 0

        setFreeText(question)
        setMcqOptions(options.length >= 2 ? options : ['', ''])
        setCorrectAnswerIndex(answerIndex >= 0 && answerIndex < options.length ? answerIndex : 0)
      }

      setShowAIDialog(false)
      setAiRequirements('')
      setAiDifficulty('')
      setAiOptionsCount(4)
      setBanner({ text: 'AI generated content populated. Review and confirm.', tone: 'success' })
    } catch (e: any) {
      if (e?.name === 'AbortError') {
        setAiError('Request timed out. Please try again.')
      } else {
        setAiError('Unexpected error. Please try again.')
      }
    } finally {
      clearTimeout(timeout)
      setAiLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-fuchsia-200">
      {/* Header */}
      <header className="border-b-2 bg-white/30 backdrop-blur-sm px-8 py-6 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <h1 className="text-sm font-bold uppercase tracking-widest">Create Game</h1>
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
            onReorder={reorderSelected}
            onEdit={startEditing}
            editingId={editingId}  
          />

          {/* Editor + Add flow + Start Session */}
          <section className="w-full h-full bg-amber-100 p-4 md:p-6 flex flex-col justify-between border-2 border-black rounded-lg">
            <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="text-2xl md:text-3xl font-bold uppercase tracking-widest">
                Question Editor
              </div>
              <button
                onClick={() => setShowAIDialog(true)}
                className="self-start md:self-auto px-4 py-2 border-2 border-black bg-purple-400 text-black font-bold uppercase text-sm md:text-base transition-all shadow-[4px_4px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md"
              >
                Generate with AI
              </button>
            </div>

            {/* Answer Time Input */}
            <div className="mb-4">
              <label htmlFor="answering-time" className="text-md font-bold uppercase tracking-wider mb-2 text-gray-600">
                Answering Time (seconds)
              </label>
              <input
                type="text"
                id="answering-time"
                value={answeringTime}
                onChange={(e) => {
                  const value =e.target.value; 
                  if (/^\d*$/.test(value)) {
                    if (value.length > 1 && value.startsWith('0')) {
                      setAnsweringTime(value.substring(1));
                    }else {
                      setAnsweringTime(value);
                    }
                  }
                }}
                placeholder="e.g. 150"   
                className="bg-white w-full rounded-xl border-2 border-black px-4 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              />
            </div>

            {/* Question Type Selector */}
            <div className="mb-4">
              <label htmlFor="question-type" className="ext-md font-bold uppercase tracking-wider mb-2 text-gray-600">
                Question Type
              </label>
              <QuestionTypeCombobox
                value={selectedQuestionType}
                onValueChange={(value) => {
                  if (editingId) {
                    setBanner({text: 'Cannot change type while editing. Cancel edit to change type.', tone: 'info'})
                    return
                  }
                  setSelectedQuestionType(value as QType)
                  setFreeText('') // Clear free text when changing question type
                  // Reset Free Response fields when switching types
                  setPlainTitle('')
                  setPlainScenario('')
                  setRubric([])
                  // Reset new Free Response question text field as well
                  setPlainQuestionText('')
                }}
              >
              </QuestionTypeCombobox>
            </div>

            {/* Free Response structured editor */}
            {selectedQuestionType === 'plain' && (
              <div className="mt-2 space-y-4">
                <div>
                  <label className="block text-sm font-bold uppercase tracking-wider mb-1 text-gray-600">Title<span className="text-red-600">*</span></label>
                  <input
                    type="text"
                    value={plainTitle}
                    onChange={(e) => setPlainTitle(e.target.value)}
                    placeholder="Enter a concise title..."
                    className="bg-white w-full rounded-xl border-2 border-black px-4 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 
                    focus:border-transparent"
                  />
                  {!plainTitle.trim() && (
                    <p className="mt-1 text-xs text-red-600">Title is required.</p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-bold uppercase tracking-wider mb-1 text-gray-600">Scenario<span className="text-red-600">*</span></label>
                  <textarea
                    value={plainScenario}
                    onChange={(e) => setPlainScenario(e.target.value)}
                    placeholder="Provide scenario (Markdown supported)..."
                    className="font-mono bg-white w-full h-40 rounded-xl border-2 border-black px-4 py-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 
                    focus:border-transparent"
                  />
                  {!plainScenario.trim() && (
                    <p className="mt-1 text-xs text-red-600">Scenario is required.</p>
                  )}
                </div>
                {/* New Question Text editor */}
                <div>
                  <label className="block text-sm font-bold uppercase tracking-wider mb-1 text-gray-600">Question Text<span className="text-red-600">*</span></label>
                  <textarea
                    value={plainQuestionText}
                    onChange={(e) => setPlainQuestionText(e.target.value)}
                    placeholder="Enter the main question text (Markdown supported)..."
                    className="font-mono bg-white w-full h-40 rounded-xl border-2 border-black px-4 py-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 
                    focus:border-transparent"
                  />
                  {!plainQuestionText.trim() && (
                    <p className="mt-1 text-xs text-red-600">Question Text is required.</p>
                  )}
                </div>
                <div>
                  <label className="block text-sm font-bold uppercase tracking-wider mb-2 text-gray-600">Marking Rubric<span className="text-red-600">*</span></label>
                  <div className="space-y-2">
                    {rubric.length === 0 && (
                      <p className="text-xs text-gray-500">Add criteria rows so that total points equals 100.</p>
                    )}
                    {rubric.map((row, index) => (
                      <div key={index} className="bg-white p-3 rounded-lg border border-gray-300 space-y-2">
                        <div className="grid grid-cols-4 gap-2 items-center">
                          <input
                            type="text"
                            value={row.points}
                            onChange={(e) => {
                              const value = Number(e.target.value) || 0
                              const next = [...rubric]
                              next[index] = { ...next[index], points: value }
                              setRubric(next)
                            }}
                            placeholder="Points"
                            className="col-span-1 bg-white rounded-md border border-gray-300 px-2 py-1 text-sm"
                          />
                          <input
                            type="text"
                            value={row.criterion}
                            onChange={(e) => {
                              const next = [...rubric]
                              next[index] = { ...next[index], criterion: e.target.value }
                              setRubric(next)
                            }}
                            placeholder="Criterion"
                            className="col-span-2 bg-white rounded-md border border-gray-300 px-2 py-1 text-sm"
                          />
                          <button
                            onClick={() => setRubric(rubric.filter((_, i) => i !== index))}
                            className="col-span-1 w-full border-2 border-black bg-pink-500 text-white font-bold text-sm rounded-md py-1 hover:bg-pink-600"
                          >Remove</button>
                        </div>
                        <textarea
                          value={row.details}
                          onChange={(e) => {
                            const next = [...rubric]
                            next[index] = { ...next[index], details: e.target.value }
                            setRubric(next)
                          }}
                          placeholder="Details (Markdown supported)"
                          className="bg-white w-full rounded-md border border-gray-300 px-2 py-1 text-sm"
                          rows={3}
                        />
                      </div>
                    ))}
                    <div className="flex items-center justify-between">
                      <button
                        onClick={() => setRubric([...rubric, { points: 0, criterion: '', details: '' }])}
                        className="w-40 p-2 border-2 border-black bg-white text-black font-bold uppercase text-sm transition-all shadow-[2px_2px_0px_#000] 
                        hover:shadow-none hover:translate-y-0.5 hover:translate-x-0.5 active:translate-y-0.5 active:translate-x-0.5 active:shadow-none rounded-md"
                      >Add Criterion</button>
                      <div className="text-sm font-bold">Total: <span className={rubricTotal === 100 ? 'text-green-700' : 'text-red-700'}>{rubricTotal}</span>/100</div>
                    </div>
                    {!rubricIsValid && (
                      <p className="text-xs text-red-600">Rubric must have at least one criterion and total points must equal 100.</p>
                    )}
                  </div>
                </div>
              </div>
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
                    if (selectedQuestionType === 'plain') {
                      const title = plainTitle.trim()
                      const scenario = plainScenario.trim()
                      const questionText = plainQuestionText.trim()
                      if (!title || !scenario || !questionText || !rubricIsValid) return
                      if (editingId) {
                        updatePlain(editingId, title, scenario, questionText, rubric)
                        setEditingId(null)
                      } else {
                        addManualPlain(title, scenario, questionText, rubric)
                      }
                      setPlainTitle('')
                      setPlainScenario('')
                      setPlainQuestionText('')
                      setRubric([])
                    } else if (selectedQuestionType === 'mcq') {
                      const text = freeText.trim()
                      const validOptions = mcqOptions.filter(opt => opt.trim() !== '')
                      if (!text || validOptions.length < 2) {
                        setBanner({ text: 'MCQ needs a question and at least two options.', tone: 'error' })
                        return
                      }
                      if (editingId) {
                        updateMcq(editingId, text, validOptions, correctAnswerIndex)
                        setEditingId(null)
                      } else {
                        addManualMcq(text, validOptions, correctAnswerIndex)
                      }
                      setFreeText('')
                      setMcqOptions(['', '']) // Reset MCQ options
                      setCorrectAnswerIndex(0) // Reset correct answer index
                    }
                  }}
                  disabled={selectedQuestionType === 'plain' ? (!plainTitle.trim() || !plainScenario.trim() || !plainQuestionText.trim() || !rubricIsValid) : (!freeText.trim() || mcqOptions.filter(opt => opt.trim() !== '').length < 2)}
                  className="w-6/11 p-3 border-2 border-black bg-sky-400 text-black font-bold uppercase text-lg transition-all shadow-[4px_4px_0px_#000] 
                  hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md 
                  disabled:opacity-50 "
                >
                  {editingId ? 'Save Changes' : (selectedQuestionType === 'plain' ? 'Add as Free Response' : 'Add as MCQ')}
                </button>
                {editingId && (
                  <button
                    onClick={cancelEditing}
                    className="w-36 p-3 border-2 border-black bg-gray-300 text-black font-bold uppercase text-lg transition-all shadow-[4px_4px_0px_#000] 
                    hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md"
                  >
                    Cancel Edit
                  </button>
                )}
                  <div className="relative">
                    {showPicker && (
                <div className="absolute bottom-full left-0 border-2 mb-8 mt-2 w-max bg-white border-black rounded-md shadow-lg z-10 
                space-y-1 p-1">
                  <button
                    onClick={() => onAddFromBank('plain')}
                    className="w-full p-2 border-1 border-black bg-orange-400 text-black font-bold uppercase text-base transition-all shadow-[2px_2px_0px_#000] 
                    hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 
                    active:shadow-none rounded-md flex items-center justify-center gap-3"
                  >
                    Free Response
                  </button>
                  <button
                    onClick={() => onAddFromBank('mcq')}
                    className="w-full py-2 px-20 border-1 border-black bg-orange-400 text-black font-bold uppercase text-base transition-all shadow-[2px_2px_0px_#000] 
                    hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 
                    active:shadow-none rounded-md flex items-center justify-center gap-3"
                  >
                    mcq
                  </button>
                  <button
                    onClick={() => onAddFromBank('order')}
                    className="w-full p-2 border-1 border-black bg-orange-400 text-black font-bold uppercase text-base transition-all shadow-[2px_2px_0px_#000] 
                    hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 
                    active:shadow-none rounded-md flex items-center justify-center gap-3"
                  >
                    order
                  </button>
                  <button
                    onClick={() => onAddFromBank('dropdown')}
                    className="w-full p-2 border-1 border-black bg-orange-400 text-black font-bold uppercase text-base transition-all shadow-[2px_2px_0px_#000] 
                    hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 
                    active:shadow-none rounded-md flex items-center justify-center gap-3"
                  >
                    dropdown
                  </button>
                </div>
              )}
                  </div>

                {!showPicker ? (
                  <button
                    onClick={() => setShowPicker(true)}
                    disabled={!banks || !!editingId}
                    className="flex-1 p-3 border-2 border-black bg-orange-400 text-black font-bold uppercase text-lg transition-all shadow-[4px_4px_0px_#000] 
                    hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md"
                  >
                    Add from Bank ▲
                  </button>
                ) : (
                  <button
                    onClick={() => setShowPicker(false)}
                    className="flex-1 p-3 border-2 border-black bg-gray-400 text-black font-bold uppercase text-lg transition-all shadow-[4px_4px_0px_#000] 
                    hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md"
                  >
                    Close Bank ▼
                  </button>
                )}

                <button
                  onClick={startSession}
                  disabled={questions.length === 0 || answeringTime === '0' || answeringTime === ''} // Disable if no questions are selected
                  className="w-full mt-4 p-3 border-2 border-black bg-emerald-400 text-black font-bold uppercase text-lg transition-all shadow-[4px_4px_0px_#000] 
                  hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md disabled:bg-gray-400 
                  disabled:shadow-[4px_4px_0px_#000] disabled:hover:shadow-[4px_4px_0px_#000] disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:translate-x-0 flex items-center justify-center gap-3"
                  title="Navigate to game lobby with current questions"
                >
                  Start Session
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M5 5l10 5-10 5z" />
                  </svg>
                </button>
              </div>
            </div>
          </section>
        </div>
      </main>
      {/* AI Generate Dialog */}
      <Dialog open={showAIDialog} onOpenChange={setShowAIDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Generate with AI</DialogTitle>
            <DialogDescription>
              Provide brief requirements. We will generate a {selectedQuestionType === 'plain' ? 'Free Response' : 'Multiple Choice'} question.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-bold uppercase tracking-wider mb-1 text-gray-600">Your Requirements<span className="text-red-600">*</span></label>
              <textarea
                value={aiRequirements}
                onChange={(e) => setAiRequirements(e.target.value)}
                placeholder="E.g., Topic, scenario, constraints, skills to assess..."
                className="font-mono bg-white w-full h-40 rounded-xl border-2 border-black px-4 py-3 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 
                focus:border-transparent"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-bold uppercase tracking-wider mb-1 text-gray-600">Difficulty</label>
                <select
                  value={aiDifficulty}
                  onChange={(e) => setAiDifficulty(e.target.value as any)}
                  className="bg-white w-full rounded-xl border-2 border-black px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 
                  focus:border-transparent"
                >
                  <option value="">-- Optional --</option>
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>

              {selectedQuestionType === 'mcq' && (
                <div>
                  <label className="block text-sm font-bold uppercase tracking-wider mb-1 text-gray-600">Number of options</label>
                  <input
                    type="number"
                    min={2}
                    max={6}
                    value={aiOptionsCount}
                    onChange={(e) => setAiOptionsCount(Math.max(2, Math.min(6, Number(e.target.value) || 4)))}
                    className="bg-white w-full rounded-xl border-2 border-black px-3 py-2 text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 
                    focus:border-transparent"
                  />
                </div>
              )}
            </div>

            {aiError && (
              <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">{aiError}</div>
            )}
          </div>

          <DialogFooter className="sm:items-center sm:gap-3">
            {aiLoading && (
              <div className="sm:mr-auto text-xs font-semibold uppercase tracking-wider text-gray-600">
                Elapsed: {aiElapsedSeconds}s
              </div>
            )}
            <button
              onClick={() => setShowAIDialog(false)}
              disabled={aiLoading}
              className="px-4 py-2 border-2 border-black bg-gray-300 text-black font-bold uppercase text-sm transition-all rounded-md"
            >
              Cancel
            </button>
            <button
              onClick={generateWithAI}
              disabled={aiLoading || !aiRequirements.trim()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 border-2 border-black bg-emerald-400 text-black font-bold uppercase text-sm transition-all shadow-[4px_4px_0px_#000] 
              hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none rounded-md disabled:bg-gray-400 disabled:shadow-[4px_4px_0px_#000] disabled:hover:shadow-[4px_4px_0px_#000] disabled:translate-y-0 disabled:translate-x-0 disabled:hover:translate-y-0 disabled:hover:translate-x-0"
            >
              {aiLoading && (
                <span
                  className="h-4 w-4 rounded-full border-2 border-black border-t-transparent animate-spin"
                  aria-hidden="true"
                />
              )}
              <span>{aiLoading ? 'Generating…' : 'Generate'}</span>
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
