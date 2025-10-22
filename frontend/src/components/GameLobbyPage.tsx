import { socket } from '@/lib/socket'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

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

export default function GameLobbyPage({ onLogout }: GameLobbyPageProps) {
  const { state } = useLocation() as {
    state?: { pin?: string; sessionPayload?: unknown; answeringTime?: number }
  }

  const navigate = useNavigate()

  const [players, setPlayers] = useState<string[]>([])
  const [serverPin, setServerPin] = useState<string>('')
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  const payloadRef = useRef<unknown>(state?.sessionPayload)

  useEffect(() => {
    payloadRef.current = state?.sessionPayload
  }, [state?.sessionPayload])

  const handleLogout = () => {
    fetch('/api/tutor/logout', { method: 'POST', credentials: 'include' })
      .finally(() => {
        if (onLogout) {
          onLogout()
        } else {
          window.location.href = '/tutor'
        }
      })
  }

  const pin = useMemo(() => {
    const fromState = (state?.pin ?? '').toString().trim()
    if (/^[0-9A-F]{6}$/.test(fromState)) {
      return fromState
    }
    const fallback = (serverPin ?? '').toString().trim()
    return /^[0-9A-F]{6}$/.test(fallback) ? fallback : genPin()
  }, [state?.pin, serverPin])

  useEffect(() => {
    // validate game PIN is still active;
    fetch('/api/session')
      .then(res => res.ok ? res.json() : Promise.reject())
      .then(data => data?.pin && setServerPin(String(data.pin)))
      .catch(() => {})

    // fetch the updated list of players
    fetch('/api/lobby')
      .then(res => res.json())
      .then(data => {
        if (!Array.isArray(data?.players)) {
          setPlayers([])
          return
        }
        setPlayers(data.players.map((v: any) => String(v ?? '')))
      })
      .catch(() => setPlayers([]))

    const handleLobbyUpdate = (rawData: any) => {
      // Parse if string (socket.io sometimes sends as string)
      const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
      
      if (data?.type === 'LOBBY_UPDATE') {
        try {
          const body = typeof data.body === 'string' ? JSON.parse(data.body) : data.body
          if (Array.isArray(body?.players)) {
            setPlayers(body.players.map((v: any) => String(v ?? '')))
          }
        } catch (err) {
          console.error('[GameLobby] Failed to parse LOBBY_UPDATE:', err)
        }
      }
    }

    socket.on('message', handleLobbyUpdate)

    return () => {
      socket.off('message', handleLobbyUpdate)
    }
  }, [])

  async function handleStartGame() {
    if (starting) return
    setStartError(null)

    const payload = payloadRef.current as { questions?: any[] } | undefined
    const questions = Array.isArray(payload?.questions) ? payload!.questions : []
    if (!questions.length) {
      setStartError('Add at least one question before starting the game.')
      return
    }

    setStarting(true)

    try {
      // Start the game loop
      const startRes = await fetch('/api/tutor/game/start', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          sessionPayload: payload,
          answering_time: state?.answeringTime ?? 60,
        }),
      })
      if (!startRes.ok) {
        const data = await startRes.json().catch(() => ({}))
        throw new Error(data?.detail || 'Failed to start game')
      }

      // Start the first question/Round
      const nextRes = await fetch('/api/tutor/round/start-next', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
      })

      if (!nextRes.ok) {
        const errorData = await nextRes.json().catch(() => ({}))
        throw new Error(errorData?.detail || "Failed to start the first question")
      }

      // Navigate to the question display page (AKA READING phase)
      navigate('/tutor/question', { replace: true })
    } catch (err: any) {
      setStartError(err?.message || 'Failed to start game')
    } finally {
      setStarting(false)
    }
  }

  return (
    <div className="min-h-screen bg-sky-400">
      <header className="border-b-4 border-black bg-white/30 px-8 py-6 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <h1 className="text-black text-xl md:text-2xl font-bold uppercase tracking-widest">
            Game Lobby
          </h1>
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate('/tutor')}
              className="p-2 border-2 border-black bg-gray-200 text-black font-bold uppercase text-sm transition-all shadow-[3px_3px_0px_#000] 
              hover:shadow-none hover:translate-y-px hover:translate-x-px active:translate-y-px active:translate-x-px active:shadow-none rounded-md"
            >
              Dashboard
            </button>
            <button
              onClick={handleLogout}
              className="p-2 border-2 border-black bg-red-500 text-white font-bold uppercase text-sm transition-all shadow-[3px_3px_0px_#000] 
              hover:shadow-none hover:translate-y-px hover:translate-x-px active:translate-y-px active:translate-x-px active:shadow-none rounded-md"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <div className="mt-10 max-w-xl mx-auto text-center mb-8">
        <div className="bg-white border-4 border-black rounded-lg p-4 shadow-[8px_8px_0px_#000]">
          <p className="text-xl font-bold uppercase text-gray-600 mb-2">Game Code</p>
          <p className="text-6xl font-mono font-bold tracking-widest text-black">
            {pin}
          </p>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-8 pt-8 pb-20">
        <div className="space-y-8">
          <section className="bg-amber-100 border-4 border-black rounded-lg p-6 shadow-[8px_8px_0px_#000]">
            <div className="text-2xl font-bold text-center mb-6 uppercase tracking-widest">
              Players ({players.length}/8)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4 max-h-[60vh] overflow-y-auto -m-2 p-2"> 
              {players.length === 0 ? (
                <div className="text-gray-500 col-span-full text-center py-4">No students connected yet</div>
              ) : (
                players.map((n) => (
                  <div key={n} className="flex flex-col items-center justify-center p-3 bg-gray-50 border-4 border-black text-gray-800 rounded-lg">
                    <div className="w-12 h-12 flex items-center justify-center justify-center bg-black text-white uppsercase mx-auto mb-3 
                    font-black text-xl border-2 border-black rounded-md ">
                    {n.charAt(0)}
                  </div>
                    <span className="font-medium">{n}</span>
                  </div>
                ))
              )}
            </div>
          </section>
          <div className="mt-15 flex flex-col items-center justify-center gap-3">
            {startError && (
              <div className="text-sm font-semibold text-red-800 bg-red-200 border-2 border-black rounded-md px-4 py-2 shadow-[4px_4px_0px_rgba(0,0,0,0.75)]">
                {startError}
              </div>
            )}
            <button
              onClick={handleStartGame}
              disabled={starting}
              className="w-full max-w-sm p-4 border-2 border-black bg-lime-400 text-black font-bold uppercase text-xl 
              transition-all shadow-[4px_4px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 
              active:translate-x-1 active:shadow-none rounded-md disabled:bg-gray-400 disabled:shadow-none disabled:cursor-not-allowed 
              disabled:hover:translate-y-0 disabled:hover:translate-x-0 flex items-center justify-center gap-3"
            >
              {starting ? 'Starting...' : 'Start Game'}
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path d="M5 5l10 5-10 5z" />
              </svg>
            </button>
          </div>
        </div>
      </main>
    </div>
  )
}

