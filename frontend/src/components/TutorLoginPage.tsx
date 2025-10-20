import { useState } from 'react'


interface TutorLoginPageProps {
    onLogin: () => void
}

export default function TutorLoginPage({onLogin}: TutorLoginPageProps) {
    const [secret_key, setKey] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)

    const handleSubmitSecretKey = async (e: React.FormEvent) => {
        e.preventDefault() // Prevent the default form submission behavior
        setLoading(true)
        setError('')

        try {
            // send key to authentication endpoint
            const response = await fetch('/api/tutor/authenticate', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                credentials: 'include',
                body: JSON.stringify({tutor_key: secret_key}),
            })

            const data = await response.json().catch(() => ({}))

            if (response.ok) {
                // Cookie set server-side (HttpOnly). Proceed to app.
                onLogin()
            } else {
                // FastAPI returns errors as {"detail": "message"}
                setError((data as any).detail || 'Invalid tutor key')
            }
        } catch (err) {
            setError('Authentication failed. Please try again.')
        } finally {
            setLoading(false)
        }
    }
    
    // Simple login placeholder for now
    return (
        <div className="min-h-screen bg-purple-300 flex items-center justify-center">
            <div className="max-w-md w-full bg-white border-2 border-black rounded-lg p-6 shadow-[6px_6px_0px_#000]">
                {/* Header */}
                <div className="text-center mb-6">
                    <h1 className="font-bold text-gray-900 text-lg">Tutor Login</h1>
                    <p className="text-gray-600 text-xl">Enter tutor key to access dashboard</p>
                </div>
            
                {/* Form */}
                <form onSubmit={handleSubmitSecretKey} className="space-y-4">
                    <div>
                        <input
                            type="password"
                            id="secret_key"
                            value={secret_key}
                            onChange={(e) => setKey(e.target.value)}
                            placeholder="1 2 3 4 5 6"
                            className="border-2 placeholder:text-xl font-bold text-center w-full px-4 py-3 border-black rounded-lg focus:ring-2 
                            focus:ring-blue-500 focus:border-transparent text-gray-600"
                            required
                        />
                    </div>

                    {error && (
                        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
                            {error}
                        </div>
                    )}

                    <button
                        type='submit'
                        disabled={loading}
                        className="text-black font-semibold mt-6 w-full aspect-[8/1] border-4 border-black bg-blue-400 shadow-[8px_8px_0px_#000] rounded-lg 
                        flex flex-col items-center justify-center text-center h-full transition-all hover:shadow-none group-hover:translate-x-[8px] 
                        hover:translate-y-[8px] active:bg-blue-500"
                    >
                        {loading ? 'Authenticating...' : 'Access Dashboard'}
                    </button>
                </form>
            </div>
        </div>
    )
}