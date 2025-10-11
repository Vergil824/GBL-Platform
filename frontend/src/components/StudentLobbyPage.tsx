import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getSocketObject } from '../lib/SocketObject'
import { WebsocketPayload } from '@/lib/WebsocketPayload'

const START_SIGNAL_PREFIX = '__GAME_START__:'

function decodeStartPayload(encoded: string): any | null {
  try {
    const binary = atob(encoded)
    const json = decodeURIComponent(
      Array.prototype.map
        .call(binary, (char: string) => `%${char.charCodeAt(0).toString(16).padStart(2, '0')}`)
        .join(''),
    )
    return JSON.parse(json)
  } catch {
    return null
  }
}

export default function StudentLobbyPage() {
  const { pin = '' } = useParams()
  const PIN = useMemo(() => pin.toUpperCase(), [pin])
  const [players, setPlayers] = useState<string[]>([])
  const [name, setName] = useState<string>('')
  const navigate = useNavigate()
  const startHandledRef = useRef(false)

  const handleStart = (payload: any) => {
    if (startHandledRef.current) return
    startHandledRef.current = true
    try {
      sessionStorage.setItem('student_game_payload', JSON.stringify(payload ?? {}))
    } catch (_err) {
      // ignore persistence errors
    }
    navigate(`/student/${PIN}/game`, { replace: true })
  }

  useEffect(() => {
    const n = sessionStorage.getItem('student_name') || ''
    const p = sessionStorage.getItem('student_pin') || ''
    setName(n)
    if (!n || p.toUpperCase() !== PIN) {
      navigate('/student', { replace: true })
      return
    }

    const sock = getSocketObject();
    // Ensure connected and listening to updates
    function onSocket(pload:WebsocketPayload){
      if (pload.type === "LOBBY_UPDATE") {
        try {
          const body = JSON.parse(pload.body || '{}')
          const names = Array.isArray(body?.players) ? body.players : []
          if (Array.isArray(names)) {
            const decoded = names.map((v:any) => String(v || ''))
            decoded.forEach((entry) => {
              if (entry.startsWith(START_SIGNAL_PREFIX)) {
                const encoded = entry.slice(START_SIGNAL_PREFIX.length)
                const payload = decodeStartPayload(encoded)
                if (payload) {
                  handleStart(payload)
                }
              }
            })
            const filtered = decoded.filter((entry) => !entry.startsWith(START_SIGNAL_PREFIX))
            setPlayers(filtered)
          }
        } catch (_err) {
          // ignore
        }
      } else if (pload.type === 'HANDSHAKE') {
        const body = JSON.parse(pload.body || '{}')
        if (body?.success === false) {
          navigate('/student', { replace: true })
        }
      } else if (pload.type === "GAME_START") {
        try {
          const body = JSON.parse(pload.body || '{}')
          handleStart(body)
        } catch (_err) {
          navigate(`/student/${p}/game`)
        }
      }
    }

    sock.on('message', onSocket)

    sock.send(new WebsocketPayload("HANDSHAKE", JSON.stringify({ pin: PIN, name: n })));

    return () => {
      sock.off("message", onSocket);
    }

  //   // If this is a hard reload, re-handshake
  //   sock.socket.send(JSON.stringify({
  //     type: 'HANDSHAKE',
  //     body: JSON.stringify({ pin: PIN, name: n })
  //   }))

  //   return () => {
  //     sock.socket.off('message', onMsg)
  //   }
  }, [PIN, navigate])

  return (
    <div className="fixed inset-0 bg-gray-50 overflow-auto">
      <header className="bg-white border-b px-8 py-6 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto flex justify-between">
          <div className="font-semibold text-gray-800">Waiting for host to start game...</div>
          <div className="text-sm text-gray-500">You are: <span className="font-medium">{name}</span></div>
        </div>
      </header>
      <main className="max-w-4xl mx-auto p-8">
        <div className="rounded-2xl border bg-white p-6">
          <div className="text-xl font-semibold mb-4 text-gray-800">Peers connected</div>
          <div className="space-y-2">
            {players.length === 0 ? (
              <div className="text-gray-500">Waiting for other students...</div>
            ) : (
              players.map((n) => (
                <div key={n} className="p-3 bg-gray-50 rounded-lg text-gray-800">{n}</div>
              ))
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
