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
  const [questionIndex, setQuestionIndex] = useState<number | null>(null)
  
  // Score override state
  const [isOverrideMode, setIsOverrideMode] = useState(false)
  const [overrideScore, setOverrideScore] = useState('')
  const [overrideReason, setOverrideReason] = useState('')
  const [isSubmittingOverride, setIsSubmittingOverride] = useState(false)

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

    async function fetchQuestionIndex() {
      try {
        const res = await fetch('/api/tutor/game/state', {
          credentials: 'include',
        })
        
        if (res.ok) {
          const data = await res.json()
          // Try to get question index from the game state
          const qIndex = data?.questionMeta?.index
          if (typeof qIndex === 'number') {
            setQuestionIndex(qIndex)
          }
        }
      } catch (err) {
        console.warn('[TutorReview] Failed to fetch question index:', err)
      }
    }

    loadResponses()
    fetchQuestionIndex()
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
      // Reset override mode when switching students
      setIsOverrideMode(false)
      setOverrideScore('')
      setOverrideReason('')
    }
  }

  const handleNext = () => {
    if (!isLast) {
      setCurrentIndex(currentIndex + 1)
      // Reset override mode when switching students
      setIsOverrideMode(false)
      setOverrideScore('')
      setOverrideReason('')
    }
  }

  const formatStudentAnswer = (body: string) => {
    if (!body) return '(No response provided)'
    
    // If it looks like JSON, try to parse and format it better
    if (body.startsWith('{') || body.startsWith('[')) {
      try {
        const parsed = JSON.parse(body)
        if (typeof parsed === 'object' && parsed.answer !== undefined) {
          return parsed.answer || '(Empty answer)'
        }
        return JSON.stringify(parsed, null, 2)
      } catch {
        // If parsing fails, return as-is
        return body
      }
    }
    
    // If it's just a number (likely MCQ index), format it better
    if (/^\d+$/.test(body.trim())) {
      return `Selected option ${parseInt(body) + 1}`
    }
    
    return body
  }

  const handleScoreOverride = async () => {
    if (!currentResponse || isSubmittingOverride) return
    
    const score = parseInt(overrideScore)
    if (isNaN(score) || score < 0 || score > 100) {
      alert('Please enter a valid score between 0 and 100')
      return
    }

    if (!overrideReason.trim()) {
      alert('Please provide a reason for the score override')
      return
    }

    setIsSubmittingOverride(true)

    try {
      const response = await fetch('/api/tutor/score/override', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          studentName: currentResponse.name,
          newScore: score,
          reason: overrideReason.trim(),
          questionIndex: questionIndex // Use the actual question index from game state
        })
      })

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}))
        throw new Error(errorData?.detail || 'Failed to override score')
      }

      // Update the local response data
      const updatedResponses = [...responses]
      if (updatedResponses[currentIndex]) {
        // Update the AI grading with override information
        const originalScore = updatedResponses[currentIndex].ai_grading?.SCORE || 0
        updatedResponses[currentIndex].ai_grading = {
          ...updatedResponses[currentIndex].ai_grading,
          'SESSION LOG': `Manual Override (was ${originalScore})`,
          'THE PLAYER\'S MOVE': updatedResponses[currentIndex].ai_grading?.['THE PLAYER\'S MOVE'] || 'Student response reviewed manually',
          'AI NARRATOR': `The tutor has manually reviewed this response and assigned a score of ${score}/100. Reason: ${overrideReason}`,
          'OUTCOME': score >= 70 ? 'MANUAL OVERRIDE - GOOD' : score >= 50 ? 'MANUAL OVERRIDE - FAIR' : 'MANUAL OVERRIDE - NEEDS IMPROVEMENT',
          'SCORE': score,
          'MISSION DEBRIEFING': {
            'Overall Analysis': `This response was manually graded by the tutor. Original score: ${originalScore}/100. New score: ${score}/100.`,
            'Rubric Breakdown': [`Manual Override (${score}/100 pts): ${overrideReason}`]
          },
          'SURVIVAL TIP': 'Your tutor has provided personalized feedback for this response.'
        } as AIGrading
      }
      setResponses(updatedResponses)

      // Reset override state
      setIsOverrideMode(false)
      setOverrideScore('')
      setOverrideReason('')
      
      alert('Score override applied successfully!')
    } catch (err: any) {
      console.error('[TutorReview] Score override error:', err)
      alert(err.message || 'Failed to override score')
    } finally {
      setIsSubmittingOverride(false)
    }
  }

  const cancelScoreOverride = () => {
    setIsOverrideMode(false)
    setOverrideScore('')
    setOverrideReason('')
  }

  const startScoreOverride = () => {
    const currentScore = currentResponse?.ai_grading?.SCORE || 0
    setOverrideScore(currentScore.toString())
    setIsOverrideMode(true)
  }

  return (
    <div className="min-h-screen bg-pink-400">
      {/* Header */}
      <header className="border-b-4 border-black bg-white/30 px-8 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <h1 className="text-3xl font-bold text-white uppercase tracking-wide">
            📊 Student Responses
          </h1>
          <div className="flex gap-2">
            <div className="bg-white border-2 border-black px-4 py-2 rounded-lg font-bold shadow-[4px_4px_0px_#000]">
              {responses.length > 0 ? `${currentIndex + 1} / ${responses.length}` : '0 / 0'}
            </div>
            {questionIndex !== null && (
              <div className="bg-blue-100 border-2 border-black px-3 py-2 rounded-lg font-bold text-sm shadow-[4px_4px_0px_#000]">
                Q{questionIndex + 1}
              </div>
            )}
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
                    {formatStudentAnswer(currentResponse.body)}
                  </p>
                </div>
              </div>

              {/* AI Grading Section */}
              {currentResponse.ai_grading ? (
                <div className="bg-gradient-to-br from-purple-50 to-pink-50 border-4 border-black rounded-lg p-6 shadow-[8px_8px_0px_#000] space-y-4">
                  <h3 className="text-xl font-bold text-purple-600 mb-4 uppercase tracking-wide border-b-2 border-purple-200 pb-2">
                    {currentResponse.ai_grading['SESSION LOG']?.includes('Multiple Choice') ? '🎯 MCQ Grading Result' : '🤖 AI Grading Result'}
                  </h3>

                  {/* 4. OUTCOME */}
                  <div className={`border-3 rounded-lg p-4 shadow-[4px_4px_0px_rgba(239,68,68,0.4)] ${
                    currentResponse.ai_grading['OUTCOME']?.includes('CORRECT') 
                      ? 'bg-gradient-to-r from-green-100 to-emerald-100 border-green-400' 
                      : 'bg-gradient-to-r from-red-100 to-orange-100 border-red-400'
                  }`}>
                    <h4 className={`text-sm font-bold uppercase tracking-wider mb-2 ${
                      currentResponse.ai_grading['OUTCOME']?.includes('CORRECT') 
                        ? 'text-green-700' 
                        : 'text-red-700'
                    }`}>⚡ Outcome</h4>
                    <p className={`text-2xl font-black uppercase tracking-wide ${
                      currentResponse.ai_grading['OUTCOME']?.includes('CORRECT') 
                        ? 'text-green-900' 
                        : 'text-red-900'
                    }`}>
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
                    
                    {/* Score Override Button */}
                    {!isOverrideMode && (
                      <button
                        onClick={startScoreOverride}
                        className="mt-4 px-4 py-2 bg-orange-500 text-white font-bold text-sm rounded-lg border-2 border-black
                        shadow-[3px_3px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1
                        active:translate-y-1 active:translate-x-1 active:shadow-none transition-all"
                      >
                        Override Score
                      </button>
                    )}
                  </div>

                  {/* Score Override Panel */}
                  {isOverrideMode && (
                    <div className="bg-gradient-to-br from-orange-50 to-yellow-50 border-4 border-orange-400 rounded-lg p-6 shadow-[6px_6px_0px_rgba(251,146,60,0.4)]">
                      <h4 className="text-lg font-bold text-orange-700 uppercase tracking-wider mb-4">✏️ Manual Score Override</h4>
                      
                      <div className="space-y-4">
                        {/* Score Input */}
                        <div>
                          <label className="block text-sm font-bold text-orange-700 mb-2">New Score (0-100):</label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={overrideScore}
                            onChange={(e) => setOverrideScore(e.target.value)}
                            className="w-full px-3 py-2 border-2 border-orange-300 rounded-lg focus:border-orange-500 focus:outline-none"
                            placeholder="Enter score (0-100)"
                          />
                        </div>

                        {/* Reason Input */}
                        <div>
                          <label className="block text-sm font-bold text-orange-700 mb-2">Reason for Override:</label>
                          <textarea
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            className="w-full px-3 py-2 border-2 border-orange-300 rounded-lg focus:border-orange-500 focus:outline-none resize-none"
                            rows={3}
                            placeholder="Explain why you're overriding the score..."
                          />
                        </div>

                        {/* Action Buttons */}
                        <div className="flex gap-3 pt-2">
                          <button
                            onClick={handleScoreOverride}
                            disabled={isSubmittingOverride}
                            className="flex-1 px-4 py-2 bg-green-500 text-white font-bold rounded-lg border-2 border-black
                            shadow-[3px_3px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1
                            active:translate-y-1 active:translate-x-1 active:shadow-none transition-all
                            disabled:bg-gray-400 disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none"
                          >
                            {isSubmittingOverride ? 'Applying...' : 'Apply Override'}
                          </button>
                          
                          <button
                            onClick={cancelScoreOverride}
                            disabled={isSubmittingOverride}
                            className="flex-1 px-4 py-2 bg-gray-500 text-white font-bold rounded-lg border-2 border-black
                            shadow-[3px_3px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1
                            active:translate-y-1 active:translate-x-1 active:shadow-none transition-all
                            disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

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
                <div className="bg-white border-4 border-black rounded-lg p-6 shadow-[8px_8px_0px_#000]">
                  {!isOverrideMode ? (
                    <div className="text-center text-gray-500">
                      <p className="text-xl font-bold mb-2">No Grading Available</p>
                      <p className="text-sm mb-4">
                        {formatStudentAnswer(currentResponse.body).includes('Selected option') 
                          ? 'MCQ grading is being processed...' 
                          : 'This question was not graded.'}
                      </p>
                      
                      {/* Manual Grading Button */}
                      <button
                        onClick={startScoreOverride}
                        className="px-6 py-3 bg-blue-500 text-white font-bold rounded-lg border-2 border-black
                        shadow-[4px_4px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1
                        active:translate-y-1 active:translate-x-1 active:shadow-none transition-all"
                      >
                        ✏️ Grade Manually
                      </button>
                    </div>
                  ) : (
                    /* Score Override Panel for No Grading */
                    <div className="bg-gradient-to-br from-blue-50 to-indigo-50">
                      <h4 className="text-lg font-bold text-blue-700 uppercase tracking-wider mb-4">✏️ Manual Grading</h4>
                      
                      <div className="space-y-4">
                        {/* Score Input */}
                        <div>
                          <label className="block text-sm font-bold text-blue-700 mb-2">Score (0-100):</label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={overrideScore}
                            onChange={(e) => setOverrideScore(e.target.value)}
                            className="w-full px-3 py-2 border-2 border-blue-300 rounded-lg focus:border-blue-500 focus:outline-none"
                            placeholder="Enter score (0-100)"
                          />
                        </div>

                        {/* Reason Input */}
                        <div>
                          <label className="block text-sm font-bold text-blue-700 mb-2">Grading Comments:</label>
                          <textarea
                            value={overrideReason}
                            onChange={(e) => setOverrideReason(e.target.value)}
                            className="w-full px-3 py-2 border-2 border-blue-300 rounded-lg focus:border-blue-500 focus:outline-none resize-none"
                            rows={3}
                            placeholder="Provide feedback and justification for the score..."
                          />
                        </div>

                        {/* Action Buttons */}
                        <div className="flex gap-3 pt-2">
                          <button
                            onClick={handleScoreOverride}
                            disabled={isSubmittingOverride}
                            className="flex-1 px-4 py-2 bg-green-500 text-white font-bold rounded-lg border-2 border-black
                            shadow-[3px_3px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1
                            active:translate-y-1 active:translate-x-1 active:shadow-none transition-all
                            disabled:bg-gray-400 disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none"
                          >
                            {isSubmittingOverride ? 'Applying...' : '✅ Apply Grade'}
                          </button>
                          
                          <button
                            onClick={cancelScoreOverride}
                            disabled={isSubmittingOverride}
                            className="flex-1 px-4 py-2 bg-gray-500 text-white font-bold rounded-lg border-2 border-black
                            shadow-[3px_3px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1
                            active:translate-y-1 active:translate-x-1 active:shadow-none transition-all
                            disabled:cursor-not-allowed disabled:shadow-none disabled:transform-none"
                          >
                            ❌ Cancel
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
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
