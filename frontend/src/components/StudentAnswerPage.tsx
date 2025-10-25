/**
 * StudentAnswerPage
 * ---------------------------------------------------------------------------
 * Handles the ANSWERING phase for students. Students arrive here after the reading
 * phase (StudentQuestionPage) when the backend sends PM_SUBM.
 * 
 * Supports two question types:
 * - MCQ: Shows question with clickable option buttons
 * - Plain: Shows title/scenario/question with text input and submit button
 * 
 * After submission, shows "Answer Submitted" state and waits for PM_RESP to
 * navigate to StudentWaitingPage.
 */

import { socket } from '@/lib/socket'
import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Squircle } from 'ldrs/react'
import 'ldrs/react/Squircle.css'

type QuestionData = {
  type: 'plain' | 'mcq'
  data: any
}

type QuestionMeta = {
  index: number
  total: number
}

export default function StudentAnswerPage() {
  const location = useLocation()
  const navigate = useNavigate()

  // Extract data from location.state (passed from StudentQuestionPage)
  const playerName = location.state?.playerName || sessionStorage.getItem('student_name') || 'Player'
  const question: QuestionData | null = location.state?.question || null
  const questionMeta: QuestionMeta = location.state?.questionMeta || { index: 1, total: 1 }
  const answeringTime: number = location.state?.answeringTime || 60
  const issuedAt: number = location.state?.issuedAt || Date.now() / 1000

  // Calculate initial time remaining
  const initialTimeRemaining = Math.max(0, Math.floor(answeringTime - (Date.now() / 1000 - issuedAt)))

  // Answer states
  const [textAnswer, setTextAnswer] = useState('')
  const [selectedOption, setSelectedOption] = useState<number | null>(null)
  const [isSubmitted, setIsSubmitted] = useState(false)
  const [timeLeft, setTimeLeft] = useState(initialTimeRemaining)

  // Redirect if no question data
  useEffect(() => {
    if (!question) {
      console.warn('[StudentAnswer] No question data, redirecting to student entry')
      navigate('/student', { replace: true })
    }
  }, [question, navigate])

  // Listen for PM_RESP to navigate to waiting page
  useEffect(() => {
    const handleMessage = (rawData: any) => {
      // Parse if string (socket.io sometimes sends as string)
      const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
      
      if (data?.type === 'PM_RESP') {
        console.log('[StudentAnswer] PM_RESP received, navigating to waiting page')
        
        // Determine the student's answer to pass to waiting page
        let submittedAnswer = ''
        if (question?.type === 'mcq' && selectedOption !== null) {
          const options = question.data?.options || []
          submittedAnswer = options[selectedOption] || `Option ${selectedOption + 1}`
        } else if (question?.type === 'plain') {
          submittedAnswer = textAnswer
        }

        navigate('/student/waiting', {
          state: {
            playerName,
            question,
            questionMeta,
            submittedAnswer,
          },
          replace: true,
        })
      }
    }

    socket.on('message', handleMessage)

    return () => {
      socket.off('message', handleMessage)
    }
  }, [navigate, playerName, question, questionMeta, selectedOption, textAnswer])

  // Countdown timer
  useEffect(() => {
    if (isSubmitted) return

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        const next = Math.max(0, prev - 1)
        if (next === 0 && !isSubmitted) {
          handleAutoSubmit()
        }
        return next
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [isSubmitted])

  const handleAutoSubmit = () => {
    if (isSubmitted) return
    
    // Auto-submit with current answer (empty if not filled)
    if (question?.type === 'mcq') {
      submitAnswer(selectedOption !== null ? selectedOption : -1)
    } else {
      submitAnswer(textAnswer || '')
    }
  }

  const submitAnswer = async (answer: any) => {
    if (isSubmitted) return
    
    // Build answer payload matching backend expectations
    const payload = {
      type: question?.type || 'plain',
      answer: answer,
      playerName: playerName,
      questionIndex: questionMeta.index,
      questionTotal: questionMeta.total,
    }

    console.log('[StudentAnswer] Submitting answer:', payload)

    try {
      // Submit answer via PM_SUBM event (backend has dedicated handler)
      await socket.submitAnswer(payload)
      
      // Mark as submitted (optimistic UI)
      setIsSubmitted(true)
    } catch (err) {
      console.error('[StudentAnswer] Submit error:', err)
      // Mark as submitted anyway (optimistic)
      setIsSubmitted(true)
    }
  }

  const handleMCQSelect = (optionIndex: number) => {
    if (isSubmitted) return
    setSelectedOption(optionIndex)
    // Auto-submit on selection for better UX
    submitAnswer(optionIndex)
  }

  const handlePlainSubmit = () => {
    if (isSubmitted || !textAnswer.trim()) return
    submitAnswer(textAnswer)
  }

  if (!question) {
    return (
      <div className="min-h-screen w-full bg-blue-400 flex items-center justify-center px-4">
        <div className="text-white text-2xl font-bold">Loading question...</div>
      </div>
    )
  }

  const minutes = Math.floor(timeLeft / 60)
  const seconds = timeLeft % 60
  const timeDisplay = `${minutes}:${seconds.toString().padStart(2, '0')}`

  // Submitted state
  if (isSubmitted) {
    return (
      <div className="min-h-screen bg-green-400">
        {/* Header */}
        <header className="border-b-4 border-black bg-white/30 px-4 py-3">
          <div className="max-w-4xl mx-auto flex items-center justify-center gap-2">
            <div className="bg-black text-white px-3 py-1 rounded-lg font-bold text-sm">
              ⏳ Waiting
            </div>
            <div className="bg-white border-2 border-black px-3 py-1 rounded-lg font-bold text-sm">
              Question {questionMeta?.index || 1}/{questionMeta?.total || 1}
            </div>
          </div>
        </header>

        {/* Main Content */}
        <main className="max-w-4xl mx-auto px-4 py-12 flex flex-col items-center justify-center min-h-[calc(100vh-80px)]">
          {/* Large Checkmark Icon */}
          <div className="mb-8">
            <div className="w-32 h-32 mx-auto bg-green-200 border-4 border-black rounded-full flex items-center justify-center shadow-[8px_8px_0px_#000]">
              <span className="text-6xl">✅</span>
            </div>
          </div>
          
          <h1 className="text-4xl font-bold text-white mb-4 text-center">
            Answer Submitted!
          </h1>
          
          <p className="text-2xl text-gray-700 mb-8">
            Great work, {playerName}!
          </p>

          <div className="bg-yellow-100 border-3 border-black rounded-lg p-6 flex items-center justify-center gap-4">
            <Squircle
              size="37"
              stroke="5"
              strokeLength="0.15"
              bgOpacity="0.1"
              speed="0.9"
              color="black" 
            />
            <p className="text-xl font-bold text-black">
              Waiting for other students...
            </p>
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

  // MCQ Answer UI
  if (question.type === 'mcq') {
    const questionText = question.data?.question || 'Choose the correct answer'
    const options = Array.isArray(question.data?.options) ? question.data.options : []

    return (
      <div className="min-h-screen bg-blue-400">
        {/* Header */}
        <header className="border-b-4 border-black bg-white/30 px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-black text-white px-3 py-1 rounded-lg font-bold text-sm">
              ✍️ Answering
            </div>
            <div className="bg-white border-2 border-black px-3 py-1 rounded-lg font-bold text-sm">
              Question {questionMeta.index}/{questionMeta.total}
            </div>
          </div>
          <div className="bg-red-500 border-2 border-black px-4 py-2 rounded-lg font-bold text-white text-xl">
            ⏰ {timeDisplay}
          </div>
        </header>

        {/* Main Content */}
        <main className="max-w-4xl mx-auto px-4 py-8">
          <div className="bg-white border-4 border-black rounded-2xl shadow-[8px_8px_0px_#000] p-8">
            <h2 className="text-2xl font-bold text-gray-900 mb-6">{questionText}</h2>

            <div className="space-y-3">
              {options.map((option: any, idx: number) => (
                <button
                  key={idx}
                  onClick={() => handleMCQSelect(idx)}
                  disabled={isSubmitted}
                  className={`w-full text-left border-3 border-black rounded-xl px-6 py-4 text-lg font-medium transition-all shadow-[4px_4px_0px_#000] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] ${
                    selectedOption === idx
                      ? 'bg-purple-400 text-white'
                      : 'bg-yellow-200 text-gray-900 hover:bg-yellow-300'
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                >
                  <span className="font-mono font-black text-xl mr-3">
                    {String.fromCharCode(65 + idx)}.
                  </span>
                  {String(option)}
                </button>
              ))}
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

  // Plain Text Answer UI
  const title = question.data?.title || 'Question'
  const scenario = question.data?.scenario || ''
  const questionText = question.data?.questionText || ''

  return (
    <div className="min-h-screen bg-blue-400">
      {/* Header */}
      <header className="border-b-4 border-black bg-white/30 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="bg-black text-white px-3 py-1 rounded-lg font-bold text-sm">
            ✍️ Answering
          </div>
          <div className="bg-white border-2 border-black px-3 py-1 rounded-lg font-bold text-sm">
            Question {questionMeta.index}/{questionMeta.total}
          </div>
        </div>
        <div className="bg-red-500 border-2 border-black px-4 py-2 rounded-lg font-bold text-white text-xl">
          ⏰ {timeDisplay}
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 py-8">
        <div className="bg-white border-4 border-black rounded-2xl shadow-[8px_8px_0px_#000] p-8 space-y-6">
          <h2 className="text-3xl font-bold text-gray-900">{title}</h2>

          {scenario && (
            <div className="p-4 border-3 border-black rounded-lg bg-blue-100 shadow-[4px_4px_0px_#000]">
              <p className="text-lg text-gray-900 whitespace-pre-wrap">{scenario}</p>
            </div>
          )}

          <p className="text-xl text-gray-900">{questionText}</p>

          <div className="space-y-4">
            <label className="block text-sm font-bold uppercase text-gray-700">
              Your Answer:
            </label>
            <textarea
              value={textAnswer}
              onChange={(e) => setTextAnswer(e.target.value)}
              disabled={isSubmitted}
              placeholder="Type your answer here..."
              rows={8}
              className="w-full border-3 border-black rounded-lg px-4 py-3 text-lg resize-none focus:outline-none focus:ring-2 focus:ring-purple-400 disabled:opacity-50 disabled:cursor-not-allowed shadow-[4px_4px_0px_#000]"
            />

            <button
              onClick={handlePlainSubmit}
              disabled={isSubmitted || !textAnswer.trim()}
              className="w-full border-3 border-black bg-green-400 text-gray-900 font-bold uppercase text-xl px-6 py-4 rounded-lg transition-all shadow-[4px_4px_0px_#000] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Submit Answer
            </button>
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
