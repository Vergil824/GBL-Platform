import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

interface ReviewResponse {
  name: string
  body: string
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
    const token = localStorage.getItem('tutor_token') || ''

    async function loadResponses() {
      try {
        const res = await fetch('/api/tutor/game/review', {
          headers: {
            ...(token && { Authorization: `Bearer ${token}` }),
          },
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
    const token = localStorage.getItem('tutor_token') || ''

    const pollState = async () => {
      try {
        const res = await fetch('/api/tutor/game/state', {
          headers: {
            ...(token && { Authorization: `Bearer ${token}` }),
          },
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
      } catch (err) {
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
      const token = localStorage.getItem('tutor_token') || ''

      // Step 1: Signal current round is done
      const nextRes = await fetch('/api/tutor/round/next', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: `Bearer ${token}` }),
        },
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
          ...(token && { Authorization: `Bearer ${token}` }),
        },
      })

      if (!startRes.ok) {
        const startData = await startRes.json().catch(() => ({}))
        const errorDetail = startData?.detail || ''
        
        // Check if game is over (no more questions)
        if (startRes.status === 400 && errorDetail.toLowerCase().includes('no more questions')) {
          console.log('[TutorReview] Game over - no more questions, ending game properly')
          
          // End the game properly so students get notified
          try {
            const endRes = await fetch('/api/tutor/game/end', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token && { Authorization: `Bearer ${token}` }),
              },
            })
            
            if (!endRes.ok) {
              console.error('[TutorReview] Failed to end game:', endRes.status)
            }
          } catch (err) {
            console.error('[TutorReview] Error ending game:', err)
          }
          
          navigate('/tutor', { replace: true })
          return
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

      <main className="max-w-4xl mx-auto px-8 py-12 space-y-8">
        {/* Current Response Card (Carousel) */}
        {responses.length > 0 && currentResponse ? (
          <div className="bg-white border-4 border-black rounded-lg p-8 shadow-[12px_12px_0px_#000] min-h-[400px]">
            {/* Student Info */}
            <div className="flex items-center gap-4 mb-6 pb-6 border-b-4 border-gray-200">
              <div className="w-16 h-16 rounded-full bg-blue-300 border-4 border-black flex items-center justify-center font-bold text-2xl shadow-[4px_4px_0px_#000]">
                {currentResponse.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <h2 className="text-3xl font-bold text-gray-900">{currentResponse.name}</h2>
                <p className="text-sm text-gray-500 uppercase tracking-wide">Student Response</p>
              </div>
            </div>

            {/* Response Body */}
            <div className="bg-gray-50 border-3 border-black rounded-lg p-6 min-h-[240px]">
              <p className="text-xl text-gray-800 whitespace-pre-wrap leading-relaxed">
                {currentResponse.body || '(No response provided)'}
              </p>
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
