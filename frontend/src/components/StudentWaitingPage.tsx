/**
 * StudentWaitingPage
 * ---------------------------------------------------------------------------
 * Shows the WAITING_FOR_TUTOR phase after a student submits their answer.
 * Displays the student's submitted answer and waits for:
 * - PM_QN: Next question (navigate to StudentQuestionPage)
 * - GAME_ENDED: Game over (navigate to game over page)
 */

import { socket } from '@/lib/socket'
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

export default function StudentWaitingPage() {
  const location = useLocation()
  const navigate = useNavigate()

  // Extract data from location.state (passed from StudentAnswerPage)
  const playerName = location.state?.playerName || sessionStorage.getItem('student_name') || 'Player'
  const questionMeta = location.state?.questionMeta || { index: 1, total: 1 }
  const submittedAnswer = location.state?.submittedAnswer || 'No answer'

  // Redirect if no data
  useEffect(() => {
    if (!playerName) {
      console.warn('[StudentWaiting] No player name, redirecting to student entry')
      navigate('/student', { replace: true })
    }
  }, [playerName, navigate])

  // Listen for PM_QN (next question) or GAME_ENDED
  useEffect(() => {
    const handleMessage = (rawData: any) => {
      // Parse if string (socket.io sometimes sends as string)
      const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
      
      // Next question
      if (data?.type === 'PM_QN') {
        console.log('[StudentWaiting] PM_QN received, navigating to next question')
        try {
          const body = typeof data.body === 'string' ? JSON.parse(data.body) : data.body
          navigate('/student/question', {
            state: {
              playerName,
              question: body.qn,
              questionMeta: body.questionMeta || { index: 1, total: 1 },
              readingTime: body.time || 5,
              issuedAt: body.issuedAt || Date.now() / 1000,
            },
            replace: true,
          })
        } catch (err) {
          console.error('[StudentWaiting] Failed to parse PM_QN:', err)
        }
      }

      if (data?.type === 'PM_LEADERBOARD') {
        console.log('[StudentWaiting] PM_LEADERBOARD received, navigating to leaderboard.');
        const pin = sessionStorage.getItem("student_pin");
        if (pin) {
          navigate(`/student/${pin}/leaderboard`, { replace: true });
        } else {
          navigate('/student', { replace: true });
        }
        return;
      }

      // Game ended
      if (data?.type === 'GAME_ENDED') {
        console.log('[StudentWaiting] GAME_ENDED received')
        // TODO: Navigate to proper game over page when implemented
        // For now, just redirect to student entry
        navigate('/student', { replace: true })
      }
    }

    socket.on('message', handleMessage)

    return () => {
      socket.off('message', handleMessage)
    }
  }, [navigate, playerName])

  return (
    <div className="min-h-screen bg-purple-400">
      {/* Header */}
      <header className="border-b-4 border-black bg-white/30 px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-center gap-2">
          <div className="bg-black text-white px-3 py-1 rounded-lg font-bold text-sm">
            ⏸️ Waiting for Results
          </div>
          <div className="bg-white border-2 border-black px-3 py-1 rounded-lg font-bold text-sm">
            Question {questionMeta?.index || 1}/{questionMeta?.total || 1}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 py-12 flex flex-col items-center justify-center min-h-[calc(100vh-80px)]">
        {/* Large Icon */}
        <div className="mb-8">
          <div className="w-32 h-32 mx-auto bg-white border-4 border-black rounded-full flex items-center justify-center shadow-[8px_8px_0px_#000]">
            <span className="text-6xl">⏱️</span>
          </div>
        </div>
        
        <h1 className="text-4xl font-bold text-white mb-4 text-center">
          Waiting for Tutor...
        </h1>
        
        <p className="text-2xl text-gray-700 mb-8 text-center">
          The tutor is reviewing answers.
        </p>

        {/* Your Answer */}
        <div className="w-full max-w-2xl bg-white border-4 border-black rounded-2xl shadow-[8px_8px_0px_#000] p-8">
          <h2 className="text-xl font-bold text-gray-900 mb-4">Your Answer:</h2>
          <div className="bg-gray-50 border-2 border-gray-300 rounded-lg p-4">
            <p className="text-lg text-gray-900 whitespace-pre-wrap">{submittedAnswer}</p>
          </div>
        </div>
      </main>

      {/* Player Name Badge */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-white border-2 border-black rounded-full px-6 py-2 shadow-[4px_4px_0px_#000]">
        <p className="text-sm font-bold text-gray-700">
          Playing as: <span className="text-black">{playerName}</span>
        </p>
      </div>
    </div>
  )
}
