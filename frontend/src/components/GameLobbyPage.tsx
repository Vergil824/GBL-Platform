import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { io, Socket } from 'socket.io-client'

/** Fallback PIN generator */
function genPin(): string {
  const hex = '0123456789ABCDEF'
  let pin = ''
  for (let i = 0; i < 6; i++) pin += hex[Math.floor(Math.random() * hex.length)]
  return pin
}

interface GameLobbyPageProps {
  onLogout?: () => void
}

export default function GameLobbyPage({onLogout}: GameLobbyPageProps) {
  const { state } = useLocation() as {
    state?: { pin?: string; sessionPayload?: unknown }
  }

  const navigate = useNavigate()

  const [players, setPlayers] = useState<string[]>([])
  const [socket, setSocket] = useState<Socket | null>(null)
  const [serverPin, setServerPin] = useState<string>('')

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
  
  const pin = useMemo(() => {
    const p = (state?.pin ?? serverPin ?? '').toString().trim()
    return /^[0-9A-F]{6}$/.test(p) ? p : genPin()
  }, [state?.pin, serverPin])

  useEffect(() => {
    // if the page is reloaded directly, try to get the current session PIN (might be absent - basically shouldn't happen)
    fetch('/api/session')
      .then(res => res.ok ? res.json() : Promise.reject())
      .then(data => data?.pin && setServerPin(String(data.pin)))
      .catch(() => {})

    // Else seed the lobby list with players
    fetch('/api/lobby')
      .then(res => res.json())
      .then(data => Array.isArray(data?.players) ? setPlayers(data.players) : setPlayers([]))
      .catch(() => setPlayers([]))

    // Socket for the live updates of players joining
    const s = io('http://localhost:45231', {transports: ['websocket']})
    s.on('message', (raw) => { // on message from server
      try {
        const payload = JSON.parse(raw)
        if (payload?.type === 'LOBBY_UPDATE') {
          const body = JSON.parse(payload.body || '{}')
          if (Array.isArray(body?.players)) {
            setPlayers(body.players)
          }
        }
      } catch {}
    })
    setSocket(s)
    return () => {
      s.close()
    }
  }, [])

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

      {/* PIN */}
      <div className="max-w-7xl mx-auto px-8 mt-10">
        <div className="inline-flex items-center gap-3 rounded-2xl border-2 border-blue-200 bg-blue-50 px-8 py-4">
          <span className="font-mono text-4xl font-extrabold tracking-widest text-blue-700">
            {pin}
          </span>
        </div>
      </div>

      {/* Body: Students connected + Controls */}
      <main className="max-w-7xl mx-auto px-8 pt-8 pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <section className="lg:col-span-2 rounded-3xl border bg-white p-6">
          <div className="text-xl font-semibold mb-4 text-gray-800"> Connected Students</div>
          <div className="space-y-2 max-h-[60vh] overflow-y-auto">
            {players.length === 0 ? (
              <div className="text-gray-500">No students connected yet</div>
            ): (
              players.map((n) => (
                <div key={n} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg text-gray-800">
                  <span className="font-medium">{n}</span>
                </div>
              ))
            )}
          </div>
        </section>
        <section className="rounded-3xl border bg-white p-6">
          <div className="text-xl font-semibold mb-4 text-gray-800">Controls</div>
          <button
            disabled
            className="px-6 py-3 rounded-lg bg-gray-300 text-gray-600 cursor-not-allowed"
            title="Not implemented yet"
          >
            Start Game
          </button>
        </section>
        </div>
      </main>
    </div>
  )
}
