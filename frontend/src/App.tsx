import { useEffect, useState } from 'react'
import { Navigate, Route, BrowserRouter as Router, Routes } from 'react-router-dom'
import './App.css'
import StudentJoinPage from './components/StudentJoinPage'
import TutorDashboardPage from './components/TutorDashboardPage'
import TutorLoginPage from './components/TutorLoginPage'


function App() {
  const [isTutorAuthenticated, setIsTutorAuthenticated] = useState(false)
  const [checkingAuth, setCheckingAuth] = useState(true)


  useEffect(() => {
    // check if the tutor is already authenticated
    const token = localStorage.getItem('tutor_token')
    if (token) {
      // verify the token with the backend
      fetch('/api/tutor/verify', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        }
      })
      .then(response => {
        if (response.ok) {
          setIsTutorAuthenticated(true)
        } else { // remove the expired token
          localStorage.removeItem('tutor_token')
        }
      })
      .catch(() => localStorage.removeItem('tutor_token'))
      .finally(() => setCheckingAuth(false))
    } else {
      setCheckingAuth(false)
    }
  }, []) // only run once when the component mounts

  const handleTutorLogin = () => {
    setIsTutorAuthenticated(true)
  }

  const handleTutorLogout = () => {
    localStorage.removeItem('tutor_token')
    setIsTutorAuthenticated(false)
  }

  const TutorRoute = () => {
    if (checkingAuth) {
      return (
        <div>
          Checking Authentication...
        </div>
      )
    }

    // Route tutor to appropriate page based on authentication status
    return isTutorAuthenticated ? 
      <TutorDashboardPage onLogout={handleTutorLogout} /> : 
      <TutorLoginPage onLogin={handleTutorLogin} />
  }

  return (
    <Router>
      <Routes>
        {/* Redirect the root to student page by default*/}
        <Route path="/" element={<Navigate to="/student" replace />}/>

        {/* Student URL (this is public access) */}
        <Route path="/student" element={<StudentJoinPage />} />

        {/* Tutor URL - protected with authentication mechanism */}
        <Route path="/tutor" element={<TutorRoute />} />
      </Routes>
    </Router>    
  )
}

export default App
