/**
 * Display the current question during READING and ANSWERING phase
 * 
 * Features:
 * - Show question text and options (for MCQ)
 * - Show scenario and question (for free response)
 * - Displays current phase
 * - Auto-transitions based on backend phase into ANSWERING phase
 * - Shows a timer countdown (synced to backend READING phase time)
 */

import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'

interface GameState {
    active: boolean
    phase?: string
    question?: any
    questionMeta?: {index: number; total: number}
    answeredNames?: string[]
    answeringTime?: number
    readingTime?: number
    issuedAt?: number
    serverTime?: number
}

export default function TutorQuestionPage() {
    const navigate = useNavigate()
    const [gameState, setGameState] = useState<GameState | null>(null)
    const [timeLeft, setTimeLeft] = useState<number>(0)
    const [error, setError] = useState<string | null>(null)

    // poll the game state every 500ms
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
                    throw new Error("Failed to fetch game state.")
                }

                const data = await res.json()

                if (!data.active) {
                    // Game ended, go back to dashboard
                    navigate('/tutor', {replace: true})
                    return
                }

                setGameState(data)

                // Auto-navigate based on the phase
                if (data.phase === 'WAITING_FOR_TUTOR') {
                    navigate('/tutor/game-dashboard', {replace: true})
                }
            } catch (err: any) {
                setError(err.message)
            }
        }

        pollState() // initial call
        const interval = setInterval(pollState, 500)

        return () => clearInterval(interval)
    }, [navigate])

    // Calculate the time remaining
    useEffect(() => {
        if (!gameState) return

        const calculateTimeLeft = () => {
            const now = Date.now() / 1000
            const issuedAt = gameState.issuedAt || now

            let totalTime = 0
            if(gameState.phase === 'READING') {
                totalTime = gameState.readingTime || 5
            } else if (gameState.phase === 'ANSWERING') {
                totalTime = gameState.answeringTime || 60
            }

            const elapsed = now - issuedAt
            const remaining = Math.max(0, totalTime - elapsed)
            setTimeLeft(Math.ceil(remaining))
        }

        calculateTimeLeft()
        const interval = setInterval(calculateTimeLeft, 100)

        return () => clearInterval(interval)
    }, [gameState]) // useEffect triggered when gameState changes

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

    if (!gameState) {
        return (
            <div className="min-h-screen bg-purple-400 flex items-center justify-center">
              <div className="text-white text-2xl font-bold">Loading...</div>
            </div>
        )
    }

    const { question, questionMeta, phase, answeredNames = []} = gameState
    const questionType = question?.type || 'plain'
    const questionData = question?.data || {}

    // Phase-specific background colours (for effect)
    const bgColour = phase === 'READING' ? 'bg-blue-400' : 'bg-purple-400'
    const phaseLabel = phase === 'READING' ? 'Reading Question' : 'Students Answering'

    return (
        <div className={`min-h-screen ${bgColour} transition-colors duration-500`}>
        {/* Header */}
        <header className="border-b-4 border-black bg-white/30 px-8 py-4">
            <div className="max-w-7xl mx-auto flex items-center justify-between">
            <div className="flex items-center gap-4">
                <div className="bg-black text-white px-4 py-2 rounded-lg font-bold uppercase text-sm">
                {phaseLabel}
                </div>
                <div className="bg-white border-2 border-black px-4 py-2 rounded-lg font-bold">
                Question {questionMeta?.index || 1} / {questionMeta?.total || 1}
                </div>
            </div>
            
            {/* Timer */}
            <div className="bg-white border-4 border-black rounded-full w-20 h-20 flex items-center justify-center shadow-[4px_4px_0px_#000]">
                <span className="text-3xl font-bold text-black">{timeLeft}</span>
            </div>
            </div>
        </header>

        {/* Question Display */}
        <main className="max-w-5xl mx-auto px-8 py-12">
            <div className="bg-white border-4 border-black rounded-lg p-8 shadow-[12px_12px_0px_#000]">
            {questionType === 'mcq' && (
                <>
                {/* MCQ Question */}
                <h2 className="text-4xl font-bold text-black mb-8 text-center">
                    {questionData.question || 'No question text'}
                </h2>
                
                {/* MCQ Options */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-8">
                    {(questionData.options || []).map((option: string, idx: number) => (
                    <div
                        key={idx}
                        className="bg-gray-100 border-3 border-black rounded-lg p-6 text-xl font-bold text-center shadow-[4px_4px_0px_#000]"
                    >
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
                    <h2 className="text-3xl font-bold text-black mb-4">
                    {questionData.title}
                    </h2>
                )}
                
                {questionData.scenario && (
                    <div className="bg-gray-100 border-2 border-black rounded-lg p-6 mb-6">
                    <p className="text-lg text-gray-800 whitespace-pre-wrap">
                        {questionData.scenario}
                    </p>
                    </div>
                )}
                
                {questionData.questionText && (
                    <div className="bg-yellow-100 border-3 border-black rounded-lg p-6">
                    <p className="text-2xl font-bold text-black">
                        {questionData.questionText}
                    </p>
                    </div>
                )}
                </>
            )}
            </div>

            {/* Submission Counter (only during ANSWERING) */}
            {phase === 'ANSWERING' && (
            <div className="mt-8 bg-white border-4 border-black rounded-lg p-6 shadow-[8px_8px_0px_#000]">
                <div className="flex items-center justify-between">
                <span className="text-xl font-bold">Students Submitted:</span>
                <span className="text-3xl font-bold text-green-600">
                    {answeredNames.length}
                </span>
                </div>
                
                {answeredNames.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                    {answeredNames.map((name) => (
                    <span
                        key={name}
                        className="bg-green-200 border-2 border-black px-3 py-1 rounded-full text-sm font-bold"
                    >
                        {name}
                    </span>
                    ))}
                </div>
                )}
            </div>
            )}
        </main>
        </div>
    )
}