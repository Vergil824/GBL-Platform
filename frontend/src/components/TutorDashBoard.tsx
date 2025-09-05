import { useNavigate } from 'react-router-dom'


interface TutorDashboardPageProps {
  onLogout?: () => void
}


export default function TutorDashBoard({onLogout}: TutorDashboardPageProps) {
  const navigate = useNavigate()

  // Navigate only; no backend calls
  const goCreateGame = () => {
    navigate('/create-game')
  }

  const handleLogout = () => {
    if (onLogout) {
      onLogout()
    }
  }

  return (
    <div className="bg-white min-h-screen w-full">
      {/* Header */}
      <header className="bg-white border-b px-6 py-4 sticky top-0 z-10 w-full">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-bold text-gray-500">Tutor Dashboard</h1>
          </div>
          {onLogout && (
            <button
              onClick={handleLogout}
              className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors"
            >
              Logout
            </button>
          )}
        </div>
      </header>

      {/* Gray section limits to dashboard content */}
      <section className="bg-gray-50 w-full">
        <div className="max-w-5xl mx-auto p-6 space-y-6">
          {/* Title */}
          <div className="text-center">
            <div className="text-lg font-semibold text-gray-800">Dashboard</div>
            <div className="mt-4 h-px bg-gray-200" />
          </div>

          {/* Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pb-10">
            {/* Create Game */}
            <div className="rounded-2xl border bg-white p-8 shadow-sm border-gray-200 text-center">
              <div className="text-4xl mb-4">🕹️</div>
              <div className="text-lg font-semibold text-neutral-900">Create Game</div>
              <button
                onClick={goCreateGame}
                className="mt-5 inline-flex items-center justify-center rounded-lg px-5 py-2.5 bg-blue-600 text-white hover:bg-blue-700"
              >
                Create
              </button>
            </div>

            {/* Game History (placeholder) */}
            <div className="rounded-2xl border bg-white p-8 shadow-sm border-gray-200 text-center">
              <div className="text-4xl mb-4">📜</div>
              <div className="text-lg font-semibold text-neutral-900">Game History</div>
              <button
                onClick={() => {}}
                className="mt-5 inline-flex items-center justify-center rounded-lg px-5 py-2.5 bg-blue-600 text-white hover:bg-blue-700"
              >
                Open
              </button>
            </div>

            {/* Saved Questions (placeholder) */}
            <div className="rounded-2xl border bg-white p-8 shadow-sm border-gray-200 text-center">
              <div className="text-4xl mb-4">💾</div>
              <div className="text-lg font-semibold text-neutral-900">Saved Questions</div>
              <button
                onClick={() => {}}
                className="mt-5 inline-flex items-center justify-center rounded-lg px-5 py-2.5 bg-blue-600 text-white hover:bg-blue-700"
              >
                Open
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
