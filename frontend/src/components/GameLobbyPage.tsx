import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { io } from 'socket.io-client'

import { getSocketObject } from '@/lib/SocketObject'
import { WebsocketPayload } from '@/lib/WebsocketPayload'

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

const START_SIGNAL_PREFIX = '__GAME_START__:'
const SUBMISSION_MAP_KEY = 'gbl_submission_map'
const SUBMISSION_EVENT_CHANNEL = 'gbl-submission-map'

function encodeStartPayload(data: unknown): string {
  try {
    const json = JSON.stringify(data ?? {})
    const utf8 = encodeURIComponent(json).replace(/%([0-9A-F]{2})/g, (_, p1) =>
      String.fromCharCode(parseInt(p1, 16)),
    )
    return btoa(utf8)
  } catch {
    return ''
  }
}

export default function GameLobbyPage({onLogout}: GameLobbyPageProps) {
  const { state } = useLocation() as {
    state?: { pin?: string; sessionPayload?: unknown }
  }

  const navigate = useNavigate()

  const [players, setPlayers] = useState<string[]>([])
  // const [socket, setSocket] = useState<Socket | null>(null)
  const [serverPin, setServerPin] = useState<string>('')
  const [starting, setStarting] = useState(false)
  const [startError, setStartError] = useState<string | null>(null)
  const payloadRef = useRef<unknown>(undefined)

  useEffect(() => {
    payloadRef.current = state?.sessionPayload ?? (() => {
      try {
        const raw = sessionStorage.getItem('tutor_session_payload')
        return raw ? JSON.parse(raw) : undefined
      } catch (_err) {
        return undefined
      }
    })()
  }, [state?.sessionPayload])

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
    const fromState = (state?.pin ?? '').toString().trim()
    if (/^[0-9A-F]{6}$/.test(fromState)) {
      try {
        sessionStorage.setItem('tutor_session_pin', fromState)
      } catch (_) {}
      return fromState
    }
    const stored = (() => {
      try {
        return sessionStorage.getItem('tutor_session_pin') || ''
      } catch (_err) {
        return ''
      }
    })()
    if (/^[0-9A-F]{6}$/.test(stored)) return stored
    const p = (serverPin ?? '').toString().trim()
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
      .then(data => {
        if (!Array.isArray(data?.players)) {
          setPlayers([])
          return
        }
        const cleaned = data.players
          .map((v:any) => String(v ?? ''))
          .filter((name:string) => !name.startsWith(START_SIGNAL_PREFIX))
        setPlayers(cleaned)
      })
      .catch(() => setPlayers([]))

    // Socket for the live updates of players joining
    // const s = io('http://localhost:45231', {transports: ['websocket']})
    const s = getSocketObject();
    s.on("message", (payload:WebsocketPayload) => {
      if (payload.type === "LOBBY_UPDATE"){
        const body = JSON.parse(payload.body || '{}')
        if (Array.isArray(body?.players)) {
          const cleaned = body.players
            .map((v:any) => String(v ?? ''))
            .filter((name:string) => !name.startsWith(START_SIGNAL_PREFIX))
          setPlayers(cleaned)
        }
      }
    });

    // s.socket.on('message', (raw) => { // on message from server
    //   try {
    //     const pload = WebsocketPayload.Parse(raw);
    //     if (pload.type === "LOBBY_UPDATE"){
    //       const body = JSON.parse(pload.body || '{}')
    //       if (Array.isArray(body?.players)) {
    //         setPlayers(body.players)
    //       }
    //     }

    //     // const payload = JSON.parse(raw)
    //     // if (payload?.type === 'LOBBY_UPDATE') {
    //     //   const body = JSON.parse(payload.body || '{}')
    //     //   if (Array.isArray(body?.players)) {
    //     //     setPlayers(body.players)
    //     //   }
    //     // }
    //   } catch {}
    // })
    // setSocket(s)
    return () => {
      s.Close()
    }
  }, [])

  useEffect(() => {
    try {
      sessionStorage.setItem('tutor_players', JSON.stringify(players))
    } catch (_err) {
      // ignore storage errors
    }
  }, [players])

  async function handleStartGame() {
    if (starting) return
    setStartError(null)

    const payload = payloadRef.current as { questions?: any[] } | undefined
    const questions = Array.isArray(payload?.questions) ? payload!.questions : []
    if (!questions.length) {
      setStartError('Add at least one question before starting the game.')
      return
    }

    const firstQuestion = questions[0]
    const answeringTime = 60
    const readingTime = 0
    const totalQuestions = questions.length
    const questionMeta = {
      index: 1,
      total: totalQuestions,
      sourceId: typeof firstQuestion?.sourceId === 'string' ? firstQuestion.sourceId : undefined,
    }

    const startPayload = {
      pin,
      question: firstQuestion,
      answeringTime,
      readingTime,
      questionMeta,
      issuedAt: Date.now(),
      players,
    }

    try {
      sessionStorage.setItem('tutor_game_payload', JSON.stringify(startPayload))
      sessionStorage.setItem('tutor_game_pin', pin)
    } catch (_err) {
      // ignore storage errors
    }

    try {
      const mapRaw = localStorage.getItem(SUBMISSION_MAP_KEY)
      const map = mapRaw ? JSON.parse(mapRaw) : {}
      map[pin] = {}
      localStorage.setItem(SUBMISSION_MAP_KEY, JSON.stringify(map))
      window.dispatchEvent(new CustomEvent(SUBMISSION_EVENT_CHANNEL, { detail: { pin, reset: true } }))
    } catch (_err) {
      // ignore
    }

    const encoded = encodeStartPayload(startPayload)
    if (!encoded) {
      setStartError('Failed to encode game payload.')
      return
    }

    setStarting(true)
    let resolved = false
    const tempSocket = io('http://localhost:45231', { transports: ['websocket'], autoConnect: true })
    const handshakePayload = new WebsocketPayload(
      'HANDSHAKE',
      JSON.stringify({
        pin,
        name: `${START_SIGNAL_PREFIX}${encoded}`,
      }),
    )

    const resolveReason = (code?: string) => {
      switch (code) {
        case 'invalid_pin':
          return 'Session PIN is no longer active.'
        case 'no_session':
          return 'No active session found.'
        case 'name_taken':
          return 'Temporary signal conflict, please try again.'
        default:
          return 'Failed to start game.'
      }
    }

    let navigated = false

    function navigateToDashboard() {
      if (!navigated) {
        navigated = true
        navigate('/tutor/game-dashboard', { replace: true })
      }
    }

    function finish(error?: string) {
      if (resolved) return
      resolved = true
      if (error) {
        setStartError(error)
      } else {
        navigateToDashboard()
      }
      setStarting(false)
      try {
        tempSocket.close()
      } catch (_err) {
        /* noop */
      }
    }

    tempSocket.on('connect', () => {
      tempSocket.emit('message', handshakePayload.encode())
    })

    tempSocket.on('message', (raw: any) => {
      try {
        const payload = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (payload?.type !== 'HANDSHAKE') return
        const body = typeof payload.body === 'string' ? JSON.parse(payload.body || '{}') : payload.body || {}
        if (body?.success) {
          navigateToDashboard()
          // allow brief time for broadcast before closing connection
          setTimeout(() => finish(), 200)
        } else {
          finish(resolveReason(body?.reason))
        }
      } catch (_err) {
        finish('Failed to start game.')
      }
    })

    tempSocket.on('connect_error', () => finish('Unable to reach game server.'))
    tempSocket.on('error', () => finish('Unable to reach game server.'))
    tempSocket.on('disconnect', () => {
      if (!resolved) {
        setStarting(false)
      }
    })
  }

  return (
    <div className="min-h-screen bg-sky-400">
      {/* Header */}
      <header className="border-b-2 bg-white/30 px-8 py-6 sticky top-0 z-10">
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

      {/* PIN */}
      <div className="mt-10 max-w-xl mx-auto text-center mb-8">
        <div className="bg-white border-4 border-black rounded-lg p-4 shadow-[8px_8px_0px_#000]">
          <p className="text-xl font-bold uppercase text-gray-600 mb-2">Game Code</p>
          <p className="text-6xl font-mono font-bold tracking-widest text-black">
            {pin}
          </p>
        </div>
      </div>

      {/* Body: Students connected + Controls */}
      <main className="max-w-7xl mx-auto px-8 pt-8 pb-20">
        <div className="space-y-8">
        <section className="bg-amber-100 border-4 border-black rounded-lg p-6 shadow-[8px_8px_0px_#000]">
          <div className="text-2xl font-bold text-center mb-6 uppercase tracking-widest"> Players ({players.length}/8) </div>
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
            title="Not implemented yet"
          >
            {starting ? 'Starting…' : 'Start Game'}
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
