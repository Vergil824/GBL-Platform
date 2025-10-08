import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
// import { io, Socket } from 'socket.io-client'

import { SocketObject, getSocketObject } from '@/lib/SocketObject'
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

export default function GameLobbyPage({onLogout}: GameLobbyPageProps) {
  const { state } = useLocation() as {
    state?: { pin?: string; sessionPayload?: unknown }
  }

  const navigate = useNavigate()

  const [players, setPlayers] = useState<string[]>([])
  // const [socket, setSocket] = useState<Socket | null>(null)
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
    // const s = io('http://localhost:45231', {transports: ['websocket']})
    const s = getSocketObject();
    s.on("message", (payload:WebsocketPayload) => {
      if (payload.type === "LOBBY_UPDATE"){
        const body = JSON.parse(payload.body || '{}')
        if (Array.isArray(body?.players)) {
          setPlayers(body.players)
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
        <div className="mt-15 flex justify-center">
          <button
            //disabled
            className="w-full max-w-sm p-4 border-2 border-black bg-lime-400 text-black font-bold uppercase text-xl 
            transition-all shadow-[4px_4px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 
            active:translate-x-1 active:shadow-none rounded-md disabled:bg-gray-400 disabled:shadow-none disabled:cursor-not-allowed 
            disabled:hover:translate-y-0 disabled:hover:translate-x-0 flex items-center justify-center gap-3"
            title="Not implemented yet"
          >
            Start Game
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
