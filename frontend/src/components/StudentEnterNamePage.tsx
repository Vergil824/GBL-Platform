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
        <div className="min-h-screen bg-green-200 flex items-center justify-center">
            <form onSubmit={handleSubmit} className="max-w-md w-full bg-white border-2 border-black rounded-lg p-6 shadow-[6px_6px_0px_#000]">
                <div className="text-center mb-6">
                    <p className="text-sm font-bold text-gray-500">JOINING GAME WITH PIN:</p>
                    <p className="font-mono text-3xl font-bold text-black tracking-widest mb-6">{PIN}</p>
                    <h1 className="text-4xl font-extrabold text-black">Enter Your Name</h1>
                </div>
                <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="border-2 placeholder:text-xl font-bold text-center w-full px-4 py-3 border-black rounded-lg focus:ring-2 
                            focus:ring-blue-500 focus:border-transparent text-gray-600"
                    autoFocus
                />
                {error && <div className="mt-3 text-sm text-red-600">{error}</div>}
                <button
                    type="submit"
                    disabled={loading || !name.trim()}
                    className="text-black font-semibold mt-6 w-full aspect-[8/1] border-4 border-black bg-blue-400 shadow-[8px_8px_0px_#000] rounded-lg 
                        flex flex-col items-center justify-center text-center h-full transition-all hover:shadow-none group-hover:translate-x-[8px] 
                        hover:translate-y-[8px] active:bg-blue-500 disabled:opacity-50"
                >
                    {loading ? 'Joining...' : 'Join Game'}
                </button>
            </form>
        </div>
    )
}
