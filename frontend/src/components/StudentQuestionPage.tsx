import { socket } from '@/lib/socket'
import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

export default function StudentQuestionPage() {
  const location = useLocation()
  const navigate = useNavigate()

  // Extract data from location.state (passed from StudentLobbyPage)
  const playerName = location.state?.playerName || sessionStorage.getItem('student_name') || 'Player'
  const question = location.state?.question
  const questionMeta = location.state?.questionMeta || { index: 1, total: 1 }

  // Redirect if no question data
  useEffect(() => {
    if (!question) {
      console.warn('[StudentQuestion] No question data, redirecting to student entry')
      navigate('/student', { replace: true })
    }
  }, [question, navigate])

  // Listen for PM_SUBM to navigate to answer page
  useEffect(() => {
    const handleMessage = (rawData: any) => {
      // Parse if string (socket.io sometimes sends as string)
      const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
      
      if (data?.type === 'PM_SUBM') {
        try {
          const body = typeof data.body === 'string' ? JSON.parse(data.body) : data.body
          navigate('/student/answer', {
            state: {
              playerName,
              question,
              questionMeta,
              answeringTime: body.answeringTime || 60,
              issuedAt: body.issuedAt || Date.now() / 1000,
            },
            replace: true,
          })
        } catch (err) {
          console.error('[StudentQuestion] Failed to parse PM_SUBM:', err)
        }
      }
    }

    socket.on('message', handleMessage)
    
    return () => {
      socket.off('message', handleMessage)
    }
  }, [navigate, playerName, question, questionMeta])

  return (
    <div className="min-h-screen bg-blue-400">
      {/* Header */}
      <header className="border-b-4 border-black bg-white/30 px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-center gap-2">
          <div className="bg-black text-white px-3 py-1 rounded-lg font-bold text-sm">
            📖 Reading
          </div>
          <div className="bg-white border-2 border-black px-3 py-1 rounded-lg font-bold text-sm">
            Question {questionMeta?.index || 1}/{questionMeta?.total || 1}
          </div>
        </div>
      </header>

      {/* Main Content - "Look at tutor's screen" message */}
      <main className="max-w-4xl mx-auto px-4 py-12 flex flex-col items-center justify-center min-h-[calc(100vh-80px)]">
        {/* Large Icon */}
        <div className="mb-8">
          <div className="w-32 h-32 mx-auto bg-yellow-300 border-4 border-black rounded-full flex items-center justify-center shadow-[8px_8px_0px_#000]">
            <span className="text-6xl">👀</span>
          </div>
        </div>
        
        <h1 className="text-4xl font-bold text-white mb-4 text-center">
          Look at the Tutor's Screen!
        </h1>
        
        <p className="text-2xl text-gray-700 mb-8">
          Read the question carefully on the tutor's screen.
        </p>

        <div className="bg-yellow-100 border-3 border-black rounded-lg p-6">
          <p className="text-xl font-bold text-black">
            📚 Get ready to answer soon...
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
