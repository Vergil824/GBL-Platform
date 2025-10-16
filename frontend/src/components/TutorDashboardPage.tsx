import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

interface GameState {
  active: boolean
  phase?: string
  question?: any
  questionMeta?: { index: number; total: number }
  answeredNames?: string[]
  answeredIds?: string[]
}

export default function TutorDashboardPage() {
  const navigate = useNavigate()
  const [gameState, setGameState] = useState<GameState | null>(null)
  const [loading, setLoading] = useState(true)
  const [showingResults, setShowingResults] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Poll game state every 1 second
  useEffect(() => {
    const token = localStorage.getItem('tutor_token') || ''

    const pollState = async () => {
      try {
        const res = await fetch('/api/tutor/game/state', {
          headers: {
            ...(token && { Authorization: `Bearer ${token}` }),
          },
        })

        if (!res.ok) {
          setError('Failed to fetch game state')
          setLoading(false)
          return
        }

        const data = await res.json()
        setLoading(false)

        if (!data.active) {
          // Game not active, go back to tutor dashboard
          navigate('/tutor', { replace: true })
          return
        }

        setGameState(data)

        // Auto-navigate based on phase
        if (data.phase === 'READING' || data.phase === 'ANSWERING') {
          // Still in question phase, go to question page
          navigate('/tutor/question', { replace: true })
        } else if (data.phase === 'RESULTS') {
          // Already in results, go to review page
          navigate('/tutor/review', { replace: true })
        }
      } catch (err: any) {
        setError(err.message || 'Failed to fetch game state')
        setLoading(false)
      }
    }

    pollState() // Initial call
    const interval = setInterval(pollState, 1000)

    return () => clearInterval(interval)
  }, [navigate])

  // Handle Show Results button click
  async function handleShowResults() {
    if (showingResults) return
    setShowingResults(true)

    try {
      const token = localStorage.getItem('tutor_token') || ''
      const res = await fetch('/api/tutor/round/show-results', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data?.detail || 'Failed to show results')
      }

      // Navigate to review page
      navigate('/tutor/review', { replace: true })
    } catch (err: any) {
      alert(err.message || 'Failed to show results')
      setShowingResults(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-purple-400 flex items-center justify-center">
        <div className="text-white text-2xl font-bold">Loading...</div>
      </div>
    )
  }

  if (error || !gameState) {
    return (
      <div className="min-h-screen bg-red-100 flex items-center justify-center">
        <div className="bg-white border-4 border-black p-8 rounded-lg shadow-[8px_8px_0px_#000]">
          <h2 className="text-2xl font-bold mb-4">Error</h2>
          <p className="text-red-600">{error || 'No game state available'}</p>
          <button
            onClick={() => navigate('/tutor')}
            className="mt-4 px-4 py-2 bg-blue-500 text-white rounded-lg"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    )
  }

  const { question, questionMeta, answeredNames = [] } = gameState
  const questionType = question?.type || 'plain'
  const questionData = question?.data || {}

  // Get total number of connected students
  const totalStudents = (gameState.answeredIds || []).length || answeredNames.length

  return (
    <div className="min-h-screen bg-indigo-400">
      {/* Header */}
      <header className="border-b-4 border-black bg-white/30 px-8 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="bg-white border-2 border-black px-4 py-2 rounded-lg font-bold shadow-[4px_4px_0px_#000]">
            Question {questionMeta?.index || 1} / {questionMeta?.total || 1}
          </div>
          
          <div className="bg-yellow-300 border-2 border-black px-4 py-2 rounded-lg font-bold uppercase text-sm shadow-[4px_4px_0px_#000]">
            ⏸ Waiting for Tutor to show results
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-8 py-12 space-y-8">
        {/* Question Display */}
        <div className="bg-white border-4 border-black rounded-lg p-8 shadow-[12px_12px_0px_#000]">
          <h2 className="text-2xl font-bold mb-4 text-gray-600 uppercase tracking-wide">
            Current Question
          </h2>

          {questionType === 'mcq' && (
            <>
              {/* MCQ Question */}
              <h3 className="text-3xl font-bold text-black mb-6">
                {questionData.question || 'No question text'}
              </h3>

              {/* MCQ Options */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
                {(questionData.options || []).map((option: string, idx: number) => (
                  <div
                    key={idx}
                    className="bg-gray-100 border-3 border-black rounded-lg p-4 text-lg font-bold shadow-[4px_4px_0px_#000]"
                  >
                    <span className="text-gray-500 mr-2">{String.fromCharCode(65 + idx)}.</span>
                    {option}
                  </div>
                ))}
              </div>
            </>
          )}

          {questionType === 'plain' && (
            <>
              {/* Free Response Question */}
              {questionData.title && (
                <h3 className="text-2xl font-bold text-black mb-4">
                  {questionData.title}
                </h3>
              )}

              {questionData.scenario && (
                <div className="bg-gray-100 border-2 border-black rounded-lg p-4 mb-4">
                  <p className="text-sm text-gray-500 uppercase font-bold mb-2">Scenario</p>
                  <p className="text-lg text-gray-800 whitespace-pre-wrap">
                    {questionData.scenario}
                  </p>
                </div>
              )}

              {questionData.questionText && (
                <div className="bg-yellow-100 border-3 border-black rounded-lg p-4">
                  <p className="text-sm text-gray-500 uppercase font-bold mb-2">Question</p>
                  <p className="text-xl font-bold text-black">
                    {questionData.questionText}
                  </p>
                </div>
              )}
            </>
          )}
        </div>

        {/* Submission Stats */}
        <div className="bg-white border-4 border-black rounded-lg p-8 shadow-[12px_12px_0px_#000]">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-gray-600 uppercase tracking-wide">
              Submissions
            </h2>
            <div className="bg-green-200 border-2 border-black px-6 py-3 rounded-lg shadow-[4px_4px_0px_#000]">
              <span className="text-3xl font-bold text-green-900">
                {answeredNames.length} / {totalStudents}
              </span>
            </div>
          </div>

          {/* List of students who submitted */}
          {answeredNames.length > 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
              {answeredNames.map((name) => (
                <div
                  key={name}
                  className="bg-green-100 border-2 border-black px-4 py-3 rounded-lg text-center font-bold shadow-[3px_3px_0px_#000]"
                >
                  <div className="text-lg">✓</div>
                  <div className="text-sm mt-1">{name}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center text-gray-500 py-8">
              <p className="text-lg">No students submitted responses yet.</p>
              <p className="text-sm mt-2">(Auto-submitted responses are not shown)</p>
            </div>
          )}
        </div>

        {/* Show Results Button */}
        <div className="flex justify-center pt-4">
          <button
            onClick={handleShowResults}
            disabled={showingResults}
            className="px-12 py-6 border-4 border-black bg-green-400 text-black font-bold uppercase text-2xl 
            transition-all shadow-[8px_8px_0px_#000] hover:shadow-none hover:translate-y-2 hover:translate-x-2
            active:translate-y-2 active:translate-x-2 active:shadow-none rounded-lg disabled:bg-gray-400 
            disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none"
          >
            {showingResults ? 'Loading...' : 'Show Results'}
          </button>
        </div>
      </main>
    </div>
  )
}
