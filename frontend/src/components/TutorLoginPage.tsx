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
        <div>
            <h1>Tutor Login</h1>
            <p>Enter tutor key to access dashboard</p>
            <form onSubmit={handleSubmitSecretKey}>
                <div>
                    <label htmlFor="secret_key">Tutor Key</label>
                    <input
                        type="password"
                        id="secret_key"
                        value={secret_key}
                        onChange={(e) => setKey(e.target.value)}
                        placeholder="Enter tutor key"
                        className="px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-gray-300"
                        required
                    />
                </div>

                {error && (
                    <div>
                        {error}
                    </div>
                )}

                <button
                    type='submit'
                    disabled={loading}
                    className="bg-indigo-600 text-white py-3 px-4 rounded-lg hover:bg-indigo-700 disabled:bg-gray-300 disabled:cursor-not-allowed font-medium transition-colors"
                >
                    {loading ? 'Authenticating...' : 'Access Dashboard'}
                </button>
            </form>
        </div>
    )
}