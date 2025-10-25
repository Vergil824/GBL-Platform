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
    /* istanbul ignore else */
    if (onLogout) {
      onLogout()
    }
  }

  return (
    <div className="min-h-screen bg-orange-200 flex flex-col">
      {/* Header */}
      <header className="border-b-4 border-black bg-orange-100 px-8 py-6 sticky top-0 z-10">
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
      <main className="bg-orange-200 w-full flex-grow flex items-center">
        <div className="w-full max-w-5xl mx-auto p-6 space-y-6">
          {/* Cards */}
          <div className="flex justify-center">
            {/* Create Game */}
            <div className="group w-full sm:w-1/2">
            <button
              onClick={goCreateGame}
              className="w-full aspect-[4/3] border-4 border-black bg-orange-100 shadow-[8px_8px_0px_#000] rounded-lg flex flex-col items-center justify-center 
              text-center h-full transition-all group-hover:shadow-none group-hover:translate-x-[8px] group-hover:translate-y-[8px]"
             >
             <div className="text-7xl mb-4 transform transition-transform duration-300 ease-in-out
             group-hover:scale-110 group-hover:rotate-[-20deg]">
              🕹️
             </div>
             <div className="text-xl font-semibold text-neutral-900">Create Game</div>
            </button>
            </div>

          </div>
        </div>
      </main>
    </div>
  )
}
