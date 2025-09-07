import { useEffect, useState } from 'react'


interface Student {
    id: number
    name: string
    connected_at: string
}

interface TutorDashboardPageProps {
    onLogout?: () => void
}


export default function TutorDashboardPage({onLogout}: TutorDashboardPageProps) {
    const [sessionPin, setSessionPin] = useState('')
    const [sessionActive, setSessionActive] = useState(false)
    const [students, setStudents] = useState<Student[]>([])
    const [loading, setLoading] = useState(true)

    const handleLogout = () => {
        if (onLogout) {
            onLogout()
        }
    }

    useEffect(() => {
        fetchDashboardData()
    }, []) //get dashboard data on mount

    const getAuthHeaders = () => {
        const token = localStorage.getItem('tutor_token')
        return {
            'Content-Type': 'application/json',
            ...(token && {'Authorization': `Bearer ${token}`})
        }
    }

    // Updated API calls to use auth headers (just as an example for now)
    const fetchDashboardData = async () => {
        try {
            const response = await fetch('/api/tutor/', {
                headers: getAuthHeaders()
            })
            const data = await response.json()
            setSessionPin(data.session_pin)

            // Fetch connected students
            const studentsResponse = await fetch('/api/tutor/students', {
                headers: getAuthHeaders()
            })
            const studentsData = await studentsResponse.json()
            setStudents(studentsData.students || [])
        } catch (err) {
            console.error('Error fetching dashboard data:', err)
        } finally {
            setLoading(false)
        }
    }

    const handleStartSession = async () => {
        try {
            const response = await fetch('/api/tutor/session/start', {
                method: 'POST',
                headers: getAuthHeaders()
            })
            if (response.ok) {
                setSessionActive(true)
            }
        } catch (err) {
            console.error('Failed to start session:', err)
        }
    }

    const handleStopSession = async () => {
        try {
            const response = await fetch('/api/tutor/session/stop', {
                method: 'POST',
                headers: getAuthHeaders()
            })
            if (response.ok) {
                setSessionActive(false)
            }
        } catch (err) {
            console.error('Failed to stop session:', err)
        }
    }

    if (loading) {
        return (
            <div className="fixed inset-0 bg-gray-50 flex items-center justify-center">
                <div className="text-xl">Loading Tutor Dashboard...</div>
            </div>
        )
    }
    
    return (
        <div className="fixed inset-0 bg-sky-400 overflow-auto"> 
            {/* Header */}
            <header className="bg-sky-400 shadow-sm border-b sticky top-0 z-10">
                <div className="px-6 py-4">
                    <div className="flex justify-between items-center">
                        <h1 className="text-black text-xl md:text-2xl font-bold uppercase tracking-widest">
                            Tutor Dashboard
                        </h1>
                        <div className="flex items-center space-x-4">
                            <div className="text-sm text-gray-500">
                                Protected Route
                            </div>
                            {onLogout && (
                                <button
                                    onClick={handleLogout}
                                    className="px-4 py-2 bg-red-600 text-white rounded-md hover:bg-red-700 transition-colors"
                                >
                                    Logout
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </header>
            
            {/* Main Content */}
            <main className="p-6">
                <div className="max-w-7xl mx-auto space-y-8">
                    
                    {/* Top Row: Session Control + Connected Students */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        
                        {/* Session Control */}
                        <div className="lg:col-span-2">
                            <div className="bg-white rounded-lg shadow-sm border p-6">
                                <h2 className="text-xl font-semibold text-gray-800 mb-6">
                                    Session Control
                                </h2>

                                <div className="mb-6">
                                    <label className="block text-sm font-medium text-gray-700 mb-3">
                                        Current Session PIN
                                    </label>
                                    <div className="flex items-center space-x-4">
                                        <div className="bg-blue-50 border-2 border-blue-200 rounded-lg p-4">
                                            <span className="text-3xl font-mono font-bold text-blue-600">
                                                {sessionPin}
                                            </span>
                                        </div>
                                        <div className="text-sm text-gray-600">
                                            <p>Share this PIN with students</p>
                                            <p>Students access: <strong>your-ip/student</strong></p>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-wrap gap-3">
                                    <button
                                        onClick={sessionActive ? handleStopSession : handleStartSession}
                                        className={`px-6 py-3 rounded-lg font-medium transition-colors ${
                                            sessionActive 
                                                ? 'bg-red-600 text-white hover:bg-red-700' 
                                                : 'bg-green-600 text-white hover:bg-green-700'
                                        }`}
                                    >
                                        {sessionActive ? '⏹️ Stop Session' : '▶️ Start Session'}
                                    </button>
                                    
                                    <button className="px-6 py-3 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition-colors">
                                        🔄 Generate New PIN
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Connected Students */}
                        <div>
                            <div className="bg-white rounded-lg shadow-sm border p-6">
                                <h2 className="text-xl font-semibold text-gray-800 mb-4">
                                    Connected Students
                                </h2>
                                
                                <div className="text-center mb-4">
                                    <div className="text-3xl font-bold text-blue-600">
                                        {students.length}
                                    </div>
                                    <div className="text-sm text-gray-600">students connected</div>
                                </div>

                                <div className="space-y-2 max-h-48 overflow-y-auto">
                                    {students.length > 0 ? (
                                        students.map((student) => (
                                            <div key={student.id} className="flex items-center justify-between p-3 bg-gray-50 rounded-lg">
                                                <span className="font-medium">{student.name}</span>
                                                <span className="text-xs text-gray-500">
                                                    {new Date(student.connected_at).toLocaleTimeString()}
                                                </span>
                                            </div>
                                        ))
                                    ) : (
                                        <div className="text-center text-gray-500 py-6">
                                            <div className="text-4xl mb-2">👥</div>
                                            <p className="text-sm">No students connected yet</p>
                                            <p className="text-xs mt-1 text-gray-400">
                                                They'll appear when joining with PIN {sessionPin}
                                            </p>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Bottom Row: Quick Actions */}
                    <div className="bg-white rounded-lg shadow-sm border p-6">
                        <h2 className="text-xl font-semibold text-gray-800 mb-6">
                            Quick Actions
                        </h2>
                        
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <button className="p-6 border border-gray-200 rounded-lg hover:bg-gray-50 text-center transition-colors group">
                                <div className="text-3xl mb-3 group-hover:scale-110 transition-transform">📊</div>
                                <div className="text-sm font-medium text-gray-700">View Results</div>
                            </button>
                            
                            <button className="p-6 border border-gray-200 rounded-lg hover:bg-gray-50 text-center transition-colors group">
                                <div className="text-3xl mb-3 group-hover:scale-110 transition-transform">❓</div>
                                <div className="text-sm font-medium text-gray-700">Add Question</div>
                            </button>
                            
                            <button className="p-6 border border-gray-200 rounded-lg hover:bg-gray-50 text-center transition-colors group">
                                <div className="text-3xl mb-3 group-hover:scale-110 transition-transform">💾</div>
                                <div className="text-sm font-medium text-gray-700">Export Data</div>
                            </button>
                            
                            <button className="p-6 border border-gray-200 rounded-lg hover:bg-gray-50 text-center transition-colors group">
                                <div className="text-3xl mb-3 group-hover:scale-110 transition-transform">⚙️</div>
                                <div className="text-sm font-medium text-gray-700">Settings</div>
                            </button>
                        </div>
                    </div>
                </div>
            </main>
        </div>
    )
}