import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

interface AIGrading {
  'SESSION LOG': string
  "THE PLAYER'S MOVE": string
  'AI NARRATOR': string
  'OUTCOME': string
  'SCORE': number
  'MISSION DEBRIEFING': {
    'Overall Analysis': string
    'Rubric Breakdown': string[]
  }
  'SURVIVAL TIP': string
}

interface ReviewResponse {
  name: string
  body: string
  ai_grading?: AIGrading
}

interface GameState {
  active: boolean
  phase?: string
}

export default function TutorReviewPage() {
  const navigate = useNavigate()
  const [responses, setResponses] = useState<ReviewResponse[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [loading, setLoading] = useState(true)
  const [advancing, setAdvancing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Fetch responses from backend
  useEffect(() => {
    async function loadResponses() {
      try {
        const res = await fetch('/api/tutor/game/review', {
          credentials: 'include',
        })

        if (!res.ok) {
          throw new Error('Failed to fetch responses')
        }

        const data = await res.json()
        const responseList = Array.isArray(data?.responses)
          ? data.responses
          : []

        setResponses(responseList)
        setLoading(false)
      } catch (err: any) {
        setError(err.message || 'Failed to load responses')
        setLoading(false)
      }
    }

    loadResponses()
  }, [])

  // Poll game state to ensure we're still in RESULTS phase
  useEffect(() => {
    const pollState = async () => {
      try {
        const res = await fetch('/api/tutor/game/state', {
          credentials: 'include',
        })

        if (res.ok) {
          const data: GameState = await res.json()

          if (!data.active) {
            // Game ended
            navigate('/tutor', { replace: true })
            return
          }

          // If we're not in RESULTS phase anymore, navigate appropriately
          if (data.phase === 'READING' || data.phase === 'ANSWERING') {
            navigate('/tutor/question', { replace: true })
          } else if (data.phase === 'WAITING_FOR_TUTOR') {
            navigate('/tutor/dashboard', { replace: true })
          }
        }
      } catch {
        // Ignore polling errors
      }
    }

    const interval = setInterval(pollState, 2000)
    return () => clearInterval(interval)
  }, [navigate])

  // Handle Next Question button
  async function handleNextQuestion() {
    if (advancing) return
    setAdvancing(true)

    try {
      // Step 1: Signal current round is done
      const nextRes = await fetch('/api/tutor/round/next', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      })

      if (!nextRes.ok) {
        const nextData = await nextRes.json().catch(() => ({}))
        throw new Error(nextData?.detail || 'Failed to advance round')
      }

      // Step 2: Try to start next question
      const startRes = await fetch('/api/tutor/round/start-next', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      })

      if (!startRes.ok) {
        const startData = await startRes.json().catch(() => ({}))
        const errorDetail = startData?.detail || ''
        
        // Check if game is over (no more questions)
        if (startRes.status === 400 && errorDetail.toLowerCase().includes('no more questions')) {
          console.log('[TutorReview] Game over. Showing final leaderboard')
          const leaderboardRes = await fetch('/api/tutor/game/leaderboard', {
            method: 'POST',
            credentials: 'include',
          });
          if (!leaderboardRes.ok) {
            throw new Error('Failed to trigger the final leaderboard.');
          }

          navigate('/tutor/leaderboard', { replace: true });
          return;
          // End the game properly so students get notified
          // try {
          //   const endRes = await fetch('/api/tutor/game/end', {
          //     method: 'POST',
          //     headers: {
          //       'Content-Type': 'application/json',
          //     },
          //     credentials: 'include',
          //   })
            
          //   if (!endRes.ok) {
          //     console.error('[TutorReview] Failed to end game:', endRes.status)
          //   }
          // } catch (err) {
          //   console.error('[TutorReview] Error ending game:', err)
          // }
          
          // navigate('/tutor', { replace: true })
          // return
        }
        
        // Other error
        throw new Error(errorDetail || 'Failed to start next question')
      }

      // Navigate to next question
      console.log('[TutorReview] Starting next question')
      navigate('/tutor/question', { replace: true })
    } catch (err: any) {
      console.error('[TutorReview] Error advancing:', err)
      alert(err.message || 'Failed to advance to next question')
    } finally {
      setAdvancing(false)
    }
  }

  // Handle End Game button
  async function handleEndGame() {
    try {
      const token = localStorage.getItem('tutor_token') || ''

      const res = await fetch('/api/tutor/game/end', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
      })

      if (!res.ok) {
        throw new Error('Failed to end game')
      }

      // Navigate back to tutor dashboard
      navigate('/tutor', { replace: true })
    } catch (err: any) {
      alert(err.message || 'Failed to end game')
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-pink-400 flex items-center justify-center">
        <div className="text-white text-2xl font-bold">Loading responses...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-red-100 flex items-center justify-center">
        <div className="bg-white border-4 border-black p-8 rounded-lg shadow-[8px_8px_0px_#000]">
          <h2 className="text-2xl font-bold mb-4">Error</h2>
          <p className="text-red-600">{error}</p>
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

  const currentResponse = responses.length > 0 ? responses[currentIndex] : null
  const isFirst = currentIndex === 0
  const isLast = currentIndex === responses.length - 1

  const handlePrevious = () => {
    if (!isFirst) {
      setCurrentIndex(currentIndex - 1)
    }
  }

  const handleNext = () => {
    if (!isLast) {
      setCurrentIndex(currentIndex + 1)
    }
  }

  return (
    <div className="min-h-screen bg-pink-400">
      {/* Header */}
      <header className="border-b-4 border-black bg-white/30 px-8 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <h1 className="text-3xl font-bold text-white uppercase tracking-wide">
            📊 Student Responses
          </h1>
          <div className="bg-white border-2 border-black px-4 py-2 rounded-lg font-bold shadow-[4px_4px_0px_#000]">
            {responses.length > 0 ? `${currentIndex + 1} / ${responses.length}` : '0 / 0'}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-8 py-12 space-y-8">
        {/* Current Response Card (Carousel) */}
        {responses.length > 0 && currentResponse ? (
          <div className="space-y-6">
            {/* Student Info Header */}
            <div className="bg-white border-4 border-black rounded-lg p-6 shadow-[8px_8px_0px_#000]">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-full bg-blue-300 border-4 border-black flex items-center justify-center font-bold text-2xl shadow-[4px_4px_0px_#000]">
                  {currentResponse.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h2 className="text-3xl font-bold text-gray-900">{currentResponse.name}</h2>
                  <p className="text-sm text-gray-500 uppercase tracking-wide">Student Response & AI Grading</p>
                </div>
              </div>
            </div>

            {/* Two-column layout: Student Answer + AI Grading */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Student Answer Section */}
              <div className="bg-white border-4 border-black rounded-lg p-6 shadow-[8px_8px_0px_#000]">
                <h3 className="text-xl font-bold text-blue-600 mb-4 uppercase tracking-wide border-b-2 border-blue-200 pb-2">
                  📝 Student Answer
                </h3>
                <div className="bg-gray-50 border-2 border-gray-300 rounded-lg p-4 min-h-[300px]">
                  <p className="text-lg text-gray-800 whitespace-pre-wrap leading-relaxed">
                    {currentResponse.body || '(No response provided)'}
                  </p>
                </div>
              </div>

              {/* AI Grading Section */}
              {currentResponse.ai_grading ? (
                <div className="bg-gradient-to-br from-purple-50 to-pink-50 border-4 border-black rounded-lg p-6 shadow-[8px_8px_0px_#000] space-y-4">
                  <h3 className="text-xl font-bold text-purple-600 mb-4 uppercase tracking-wide border-b-2 border-purple-200 pb-2">
                    🤖 AI Grading Result
                  </h3>

                  {/* 4. OUTCOME */}
                  <div className="bg-gradient-to-r from-red-100 to-orange-100 border-3 border-red-400 rounded-lg p-4 shadow-[4px_4px_0px_rgba(239,68,68,0.4)]">
                    <h4 className="text-sm font-bold text-red-700 uppercase tracking-wider mb-2">⚡ Outcome</h4>
                    <p className="text-2xl font-black text-red-900 uppercase tracking-wide">
                      {currentResponse.ai_grading['OUTCOME']}
                    </p>
                  </div>

                  {/* 5. SCORE */}
                  <div className="bg-gradient-to-br from-green-100 to-emerald-100 border-4 border-green-500 rounded-lg p-6 shadow-[6px_6px_0px_rgba(34,197,94,0.4)] text-center">
                    <h4 className="text-sm font-bold text-green-700 uppercase tracking-wider mb-2">🎯 Score</h4>
                    <p className="text-6xl font-black text-green-900">
                      {currentResponse.ai_grading['SCORE']}
                    </p>
                    <p className="text-sm text-green-700 mt-1">/ 100</p>
                  </div>

                  {/* 1. SESSION LOG */}
                  <div className="bg-white border-3 border-purple-300 rounded-lg p-4 shadow-[4px_4px_0px_rgba(147,51,234,0.3)]">
                    <h4 className="text-sm font-bold text-purple-700 uppercase tracking-wider mb-2">📌 Session Log</h4>
                    <p className="text-2xl font-bold text-purple-900 italic">
                      {currentResponse.ai_grading['SESSION LOG']}
                    </p>
                  </div>

                  {/* 2. THE PLAYER'S MOVE */}
                  <div className="bg-blue-50 border-3 border-blue-300 rounded-lg p-4 shadow-[4px_4px_0px_rgba(59,130,246,0.3)]">
                    <h4 className="text-sm font-bold text-blue-700 uppercase tracking-wider mb-2">🎮 The Player's Move</h4>
                    <p className="text-base text-blue-900 leading-relaxed">
                      {currentResponse.ai_grading["THE PLAYER'S MOVE"]}
                    </p>
                  </div>

                  {/* 3. AI NARRATOR */}
                  <div className="bg-amber-50 border-3 border-amber-300 rounded-lg p-4 shadow-[4px_4px_0px_rgba(245,158,11,0.3)]">
                    <h4 className="text-sm font-bold text-amber-700 uppercase tracking-wider mb-2">📖 AI Narrator</h4>
                    <p className="text-base text-amber-900 leading-relaxed italic">
                      {currentResponse.ai_grading['AI NARRATOR']}
                    </p>
                  </div>

                  {/* 6. MISSION DEBRIEFING */}
                  <div className="bg-slate-50 border-3 border-slate-400 rounded-lg p-4 shadow-[4px_4px_0px_rgba(71,85,105,0.3)] space-y-3">
                    <h4 className="text-sm font-bold text-slate-700 uppercase tracking-wider mb-3">📋 Mission Debriefing</h4>
                    
                    {/* Overall Analysis */}
                    <div className="mb-4">
                      <h5 className="text-xs font-bold text-slate-600 uppercase mb-2">Overall Analysis:</h5>
                      <p className="text-sm text-slate-800 leading-relaxed bg-white rounded p-3 border border-slate-200">
                        {currentResponse.ai_grading['MISSION DEBRIEFING']['Overall Analysis']}
                      </p>
                    </div>

                    {/* Rubric Breakdown */}
                    <div>
                      <h5 className="text-xs font-bold text-slate-600 uppercase mb-2">Rubric Breakdown:</h5>
                      <ul className="space-y-2">
                        {currentResponse.ai_grading['MISSION DEBRIEFING']['Rubric Breakdown'].map((item, idx) => (
                          <li key={idx} className="text-sm text-slate-800 bg-white rounded p-3 border border-slate-200 leading-relaxed">
                            {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* 7. SURVIVAL TIP */}
                  <div className="bg-gradient-to-r from-cyan-100 to-teal-100 border-3 border-cyan-400 rounded-lg p-4 shadow-[4px_4px_0px_rgba(6,182,212,0.4)]">
                    <h4 className="text-sm font-bold text-cyan-700 uppercase tracking-wider mb-2">💡 Survival Tip</h4>
                    <p className="text-base text-cyan-900 leading-relaxed font-medium italic">
                      {currentResponse.ai_grading['SURVIVAL TIP']}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="bg-white border-4 border-black rounded-lg p-6 shadow-[8px_8px_0px_#000] flex items-center justify-center">
                  <div className="text-center text-gray-500">
                    <p className="text-xl font-bold mb-2">No AI Grading Available</p>
                    <p className="text-sm">This question was not graded by AI.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="bg-white border-4 border-black rounded-lg p-12 shadow-[12px_12px_0px_#000] text-center">
            <p className="text-2xl font-bold text-gray-500">No responses to display</p>
            <p className="text-gray-400 mt-2">Students did not submit any responses.</p>
          </div>
        )}

        {/* Navigation Controls */}
        {responses.length > 0 && (
          <div className="flex justify-center gap-4">
            <button
              onClick={handlePrevious}
              disabled={isFirst}
              className="px-8 py-3 border-3 border-black bg-gray-200 text-black font-bold uppercase text-lg 
              transition-all shadow-[6px_6px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1
              active:translate-y-1 active:translate-x-1 active:shadow-none rounded-lg disabled:bg-gray-300
              disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none disabled:opacity-50"
            >
              ← Previous
            </button>

            <button
              onClick={handleNext}
              disabled={isLast}
              className="px-8 py-3 border-3 border-black bg-gray-200 text-black font-bold uppercase text-lg 
              transition-all shadow-[6px_6px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1
              active:translate-y-1 active:translate-x-1 active:shadow-none rounded-lg disabled:bg-gray-300
              disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none disabled:opacity-50"
            >
              Next →
            </button>
          </div>
        )}

        {/* Divider */}
        <div className="border-t-4 border-white/30 my-8"></div>

        {/* Control Buttons */}
        <div className="flex justify-center gap-4">
          <button
            onClick={handleEndGame}
            className="px-8 py-4 border-4 border-black bg-red-400 text-white font-bold uppercase text-xl 
            transition-all shadow-[6px_6px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1
            active:translate-y-1 active:translate-x-1 active:shadow-none rounded-lg"
          >
            End Game
          </button>

          <button
            onClick={handleNextQuestion}
            disabled={advancing}
            className="px-12 py-4 border-4 border-black bg-blue-400 text-black font-bold uppercase text-xl 
            transition-all shadow-[6px_6px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1
            active:translate-y-1 active:translate-x-1 active:shadow-none rounded-lg disabled:bg-gray-400
            disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none"
          >
            {advancing ? 'Loading...' : 'Next Question →'}
          </button>
        </div>
      </main>
    </div>
  )
}
