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
        <div className="fixed inset-0 bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center">
            <form onSubmit={handleSubmit} className="bg-white p-8 rounded-lg shadow-lg max-w-md w-full">
                <h1 className="text-2xl font-bold mb-6 text-gray-900">Enter Session PIN</h1>
                <input
                    value={pin}
                    onChange={(e) => setPin(e.target.value.toUpperCase().replace(/[^0-9A-F]/g, '').slice(0, 6))}
                    placeholder="6-char HEX (0-9, A-F)"
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg text-center font-mono text-2xl text-gray-900"
                    maxLength={6}
                    autoFocus
                />
                {error && <div className="mt-3 text-sm text-red-600">{error}</div>}
                <button
                    type="submit"
                    disabled={!isHex6Char(pin) || loading}
                    className="mt-6 w-full bg-blue-600 text-white py-3 rounded-lg disabled:bg-gray-300"
                >
                    {loading ? 'Checking...' : 'Continue'}
                </button>
            </form>
        </div>
    )
}