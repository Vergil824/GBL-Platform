import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { getSocketObject, SocketObject } from '../lib/SocketObject'

export default function StudentLobbyPage() {
  const { pin = '' } = useParams()
  const PIN = useMemo(() => pin.toUpperCase(), [pin])
  const [players, setPlayers] = useState<string[]>([])
  const [name, setName] = useState<string>('')
  const navigate = useNavigate()

  useEffect(() => {
    const n = sessionStorage.getItem('student_name') || ''
    const p = sessionStorage.getItem('student_pin') || ''
    setName(n)
    if (!n || p.toUpperCase() !== PIN) {
      navigate('/student', { replace: true })
      return
    }

    // Ensure connected and listening to updates
    const sock = getSocketObject();
    const onMsg = (raw: any) => {
      try {
        const payload = JSON.parse(String(raw))
        if (payload?.type === 'LOBBY_UPDATE') {
          const body = JSON.parse(payload.body || '{}')
          if (Array.isArray(body.players)) setPlayers(body.players)
        } else if (payload?.type === 'HANDSHAKE') {
          const body = JSON.parse(payload.body || '{}')
          if (body?.success === false) {
            navigate('/student', { replace: true })
          }
        }
      } catch {}
    }
    sock.socket.on('message', onMsg)

    // If this is a hard reload, re-handshake
    sock.socket.send(JSON.stringify({
      type: 'HANDSHAKE',
      body: JSON.stringify({ pin: PIN, name: n })
    }))

    return () => {
      sock.socket.off('message', onMsg)
    }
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