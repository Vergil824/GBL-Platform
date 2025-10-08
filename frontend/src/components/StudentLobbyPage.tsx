import { useEffect, useMemo, useState } from 'react'
import { Route, useNavigate, useParams } from 'react-router-dom'
import { getSocketObject, SocketObject } from '../lib/SocketObject'
import { WebsocketPayload } from '@/lib/WebsocketPayload'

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

    const sock = getSocketObject();
    // Ensure connected and listening to updates
    function onSocket(pload:WebsocketPayload){
      if (pload.type === "LOBBY_UPDATE") {

      } else if (pload.type === 'HANDSHAKE') {
        const body = JSON.parse(pload.body || '{}')
        if (body?.success === false) {
          navigate('/student', { replace: true })
        }
      } else if (pload.type === "GAME_START") {
        navigate(`/student/${p}/game`)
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