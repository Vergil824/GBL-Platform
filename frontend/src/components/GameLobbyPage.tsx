import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

/** Fallback PIN generator in case lobby is opened directly */
function genPin(): string {
  const n = Math.floor(100000 + Math.random() * 900000)
  return String(n)
}

interface GameLobbyPageProps {
  onLogout?: () => void
}

export default function GameLobbyPage({onLogout}: GameLobbyPageProps) {
  const { state } = useLocation() as {
    state?: { pin?: string; sessionPayload?: unknown }
  }

  const navigate = useNavigate()

  // Logout handler
  const handleLogout = () => {
    localStorage.removeItem('tutor_token')
    if (onLogout) {
      onLogout() // Update the auth state in App.tsx
    } else { // fallback: force a full page reload
      localStorage.removeItem('tutor_token')
      window.location.href = '/tutor'
    }
  }

  // Show the PIN passed from CreateGamePage; fallback to a random 6-digit
  const pin = useMemo(() => {
    const p = (state?.pin ?? '').toString().trim()
    return /^\d{6}$/.test(p) ? p : genPin()
  }, [state?.pin])

  return (
    <div className="min-h-screen bg-white">
      {/* Header */}
      <header className="bg-white border-b px-8 py-6 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <h1 className="text-4xl font-extrabold tracking-tight text-gray-900">
            Game Lobby
          </h1>
          <div className="flex items-center gap-4">
            <button
              onClick={handleLogout}
              className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors"
            >
              Logout
            </button>
            <button
              onClick={() => navigate('/tutor')}
              className="px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 transition-colors text-sm"
            >
              Dashboard
            </button>
          </div>
        </div>
      </header>

      {/* PIN only (no left label text) */}
      <div className="max-w-7xl mx-auto px-8 mt-10">
        <div className="inline-flex items-center gap-3 rounded-2xl border-2 border-blue-200 bg-blue-50 px-8 py-4">
          <span className="font-mono text-4xl font-extrabold tracking-widest text-blue-700">
            {pin}
          </span>
        </div>
      </div>

      {/* Blank body placeholder (kept for future content) */}
      <main className="max-w-7xl mx-auto px-8 pt-8 pb-20">
        <section className="rounded-3xl border bg-gray-50 h-[60vh]" />
      </main>
    </div>
  )
}
