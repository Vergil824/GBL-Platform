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
    <div className="min-h-screen bg-orange-200">
      {/* Header */}
      <header className="border-b-2 bg-white/30 bg-white border-b px-8 py-6 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h1 className="text-black text-xl md:text-2xl font-bold uppercase tracking-widest">Tutor Dashboard</h1>
          </div>
          {onLogout && (
            <button
              onClick={handleLogout}
              className="p-2 border-2 border-black bg-red-500 text-white font-bold uppercase text-sm transition-all shadow-[3px_3px_0px_#000] hover:shadow-none 
              hover:translate-y-px hover:translate-x-px active:translate-y-px active:translate-x-px active:shadow-none rounded-md"
            >
              Logout
            </button>
          )}
        </div>
      </header>

      {/* Gray section limits to dashboard content */}
      <section className="bg-orange-200 w-full">
        <div className="max-w-5xl mx-auto p-6 space-y-6">
          {/* Title */}
          <div className="text-center">
            <div className="text-3xl font-bold text-gray-800">Dashboard</div>
            <div className="mt-4 h-px bg-black" />
          </div>

          {/* Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 pb-10">
            {/* Create Game */}
            <div className="group">
            <button
              onClick={goCreateGame}
              className="w-full aspect-[4/3] border-4 border-black bg-green-400 shadow-[8px_8px_0px_#000] rounded-lg flex flex-col items-center justify-center 
              text-center h-full transition-all group-hover:shadow-none group-hover:translate-x-[8px] group-hover:translate-y-[8px] group-active:bg-green-500"
             >
             <div className="text-4xl mb-4">🕹️</div>
             <div className="text-lg font-semibold text-neutral-900">Create Game</div>
            </button>
            </div>

            {/* Game History (placeholder) */}
            <div className="group">
              <button
                onClick={() => {}}
                className="w-full p-6 md:p-8 border-4 border-black bg-blue-400 shadow-[8px_8px_0px_#000] rounded-lg flex flex-col items-center justify-center 
                text-center h-full transition-all group-hover:shadow-none group-hover:translate-x-[8px] group-hover:translate-y-[8px] group-active:bg-blue-500"
              >
                <div className="text-4xl mb-4">📜</div>
              <div className="text-lg font-semibold text-neutral-900">Game History</div>
              </button>
            </div>

            {/* Saved Questions (placeholder) */}
            <div className="group">
              <button
                onClick={() => {}}
                className="w-full p-6 md:p-8 border-4 border-black bg-yellow-400 shadow-[8px_8px_0px_#000] rounded-lg flex flex-col items-center justify-center 
                text-center h-full transition-all group-hover:shadow-none group-hover:translate-x-[8px] group-hover:translate-y-[8px] group-active:bg-yellow-500"
              >
              <div className="text-4xl mb-4">💾</div>
              <div className="text-lg font-semibold text-neutral-900">Saved Questions</div>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
