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
                body: JSON.stringify({tutor_key: secret_key}),
            })

            const data = await response.json()

            if (response.ok) {
                // save unique session token to local storage
                localStorage.setItem('tutor_token', data.token)
                onLogin()
            } else {
                setError(data.error || 'Invalid tutor key')
            }
        } catch (err) {
            setError('Authentication failed. Please try again.')
        } finally {
            setLoading(false)
        }
    }
    
    // Simple login placeholder for now
    return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center">
            <div className="max-w-md w-full bg-white rounded-lg shadow-md p-8">
                {/* Header */}
                <div className="text-center mb-6">
                    <h1 className="text-2xl font-bold text-gray-900">Tutor Login</h1>
                    <p className="text-gray-600">Enter tutor key to access dashboard</p>
                </div>
            
                {/* Form */}
                <form onSubmit={handleSubmitSecretKey} className="space-y-4">
                    <div>
                        <label htmlFor="secret_key" className="block text-sm font-medium text-gray-700 mb-2">Tutor Key</label>
                        <input
                            type="password"
                            id="secret_key"
                            value={secret_key}
                            onChange={(e) => setKey(e.target.value)}
                            placeholder="Enter tutor key"
                            className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-gray-900"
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
                        className="w-full bg-blue-600 text-white py-3 px-4 rounded-lg hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed font-medium transition-colors"
                    >
                        {loading ? 'Authenticating...' : 'Access Dashboard'}
                    </button>
                </form>
            </div>
        </div>
    )
}