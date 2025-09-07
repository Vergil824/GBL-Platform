import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'


function isHex6Char(s:string) {
    return /^[0-9A-F]{6}$/.test(s.toUpperCase())
}

export default function StudentEnterPinPage() {
    const [pin, setPin] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)
    
    const navigate = useNavigate()

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault()
        setError('')
        const p = pin.trim().toUpperCase()
        if (!isHex6Char(p)) {
            setError('Enter a 6-char hex PIN (0-9, A-F).')
            return
        }

        setLoading(true)

        try {
            const r = await fetch('/api/session')
            if (!r.ok) throw new Error('No active session')
            const data = await r.json()
            if (String(data?.pin || '').toUpperCase() !== p) {
                setError('No active session for that PIN.')
                return
            }
            navigate(`/student/${p}`)
        } catch {
            setError('No active session. Check PIN or try again.')
        } finally {
            setLoading(false)
        }
    }
    
    return (
        <div className="min-h-screen bg-blue-100 flex items-center justify-center">
            <form onSubmit={handleSubmit} className="max-w-md w-full bg-white border-2 border-black rounded-lg p-6 shadow-[6px_6px_0px_#000]">
                <div className="text-center mb-6">
                    <h1 className="font-bold text-gray-900 text-lg">Join a Game</h1>
                    <p className="text-gray-600 text-xl">Enter the PIN to join the session</p>
                </div>
                <input
                    value={pin}
                    onChange={(e) => setPin(e.target.value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 6))}
                    placeholder="6-char HEX (0-9, A-F)"
                    className="border-2 placeholder:text-xl font-bold text-center w-full px-4 py-3 border border-black rounded-lg focus:ring-2 
                            focus:ring-blue-500 focus:border-transparent text-gray-600"
                    maxLength={6}
                    autoFocus
                />
                {error && <div className="mt-3 text-sm text-red-600">{error}</div>}
                <button
                    type="submit"
                    disabled={!isHex6Char(pin) || loading}
                    className="text-black font-semibold mt-6 w-full aspect-[8/1] border-4 border-black bg-blue-400 shadow-[8px_8px_0px_#000] rounded-lg 
                        flex flex-col items-center justify-center text-center h-full transition-all hover:shadow-none group-hover:translate-x-[8px] 
                        hover:translate-y-[8px] active:bg-blue-500 disabled:opacity-50"
                >
                    {loading ? 'Checking...' : 'Join Game'}
                </button>
            </form>
        </div>
    )
}