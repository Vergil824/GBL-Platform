import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { SocketObject, getSocketObject } from '../lib/SocketObject'

export default function StudentEnterNamePage() {
    const {pin = ''} = useParams()
    const PIN = useMemo(() => pin.toUpperCase(), [pin])
    const [name, setName] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)
    const navigate = useNavigate()

    useEffect(() => {
        // ensure this PIN is still active session; otherwise bounce back
        fetch('/api/session')
            .then(r => r.ok ? r.json() : Promise.reject())
            .then(d => {
                if (String(d?.pin || '').toUpperCase() !== PIN) {
                    navigate('/student', {replace: true})
                }
            })
            .catch(() => navigate('/student', {replace: true}))
    }, [PIN, navigate])

    // send a handshake message to the server
    function sendHandshake(n:string) {
        const sock = getSocketObject();
        const onMsg = (raw: any) => {
            try {
                const payload = JSON.parse(String(raw))
                if (payload?.type !== 'HANDSHAKE') return
                const body = JSON.parse(payload.body || '{}')
                if (body?.success) {
                    sessionStorage.setItem('student_pin', PIN)
                    sessionStorage.setItem('student_name', n)
                    sock.off('message', onMsg)
                    navigate(`/student/${PIN}/lobby`)
                } else {
                    const reason = body?.reason || 'unknown'
                    if (reason === 'name_taken') setError('That name is already taken.')
                    else if (reason === 'invalid_pin') setError('PIN is no longer valid.')
                    else if (reason === 'no_session') setError('No active session.')
                    else setError(`Failed to join: Try another name.`)
                    sock.off('message', onMsg)
                    setLoading(false)
                }
            } catch {
                // ignore
            }
        }
        sock.on('message', onMsg)
        sock.send(JSON.stringify({
            type: 'HANDSHAKE',
            body: JSON.stringify({ pin: PIN, name: n })
        }))
    }

    function handleSubmit(e: React.FormEvent) {
        e.preventDefault()
        setError('')
        const n = name.trim()
        if (!n) { setError('Enter a name.'); return }
        setLoading(true)
        sendHandshake(n)
    }

    return (
        <div className="fixed inset-0 bg-gradient-to-br from-green-500 to-blue-600 flex items-center justify-center">
            <form onSubmit={handleSubmit} className="bg-white p-8 rounded-lg shadow-lg max-w-md w-full">
                <div className="text-sm text-gray-500 mb-2">PIN</div>
                <div className="font-mono text-xl font-bold mb-4 text-gray-600">{PIN}</div>
                <h1 className="text-2xl font-bold mb-4 text-gray-900">Enter your name</h1>
                <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg text-gray-900"
                    autoFocus
                />
                {error && <div className="mt-3 text-sm text-red-600">{error}</div>}
                <button
                    type="submit"
                    disabled={loading || !name.trim()}
                    className="mt-6 w-full bg-blue-600 text-white py-3 rounded-lg disabled:bg-gray-300"
                >
                    {loading ? 'Joining...' : 'Join'}
                </button>
            </form>
        </div>
    )
}