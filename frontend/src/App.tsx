import React, { useEffect, useState } from 'react';
import { Navigate, Route, BrowserRouter as Router, Routes } from 'react-router-dom';
import './App.css';
import CreateGamePage from './components/CreateGamePage'; // new creategame page
import GameLobbyPage from './components/GameLobbyPage'; // new gamelobyy page
import StudentGamePage from './components/StudentGamePage';
import TutorDashBoard from './components/TutorDashBoard'; // new tutordashboard page
import TutorLoginPage from './components/TutorLoginPage';
import TutorDashboardPage from './components/TutorDashboardPage';
import TutorReviewPage from './components/TutorReviewPage';

import StudentEnterNamePage from './components/StudentEnterNamePage';
import StudentEnterPinPage from './components/StudentEnterPinPage';
import StudentLobbyPage from './components/StudentLobbyPage';
import StudentReviewPage from './components/StudentReviewPage';
import StudentLeaderboardPage from './components/StudentLeaderboardPage';

import LeaderboardPage from './components/LeaderboardPage';
import TutorLeaderboardPage from './components/TutorLeaderboardPage';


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

  // Protected route componenet for Tutor-only pages
  const ProtectedRoute = ({
    children, 
    onLogout
  }: {
      children: React.ReactNode
      onLogout?: () => void 
  }) => {
    if (checkingAuth) {
      return (
        <div className="min-h-screen bg-white flex items-center justify-center">
          <div className="text-xl text-gray-600">Checking Authentication...</div>
        </div>
      )
    }

    return isTutorAuthenticated ? (
      // Clone children and pass onLogout prop
      React.cloneElement(children as React.ReactElement<any>, {onLogout})
    ) : (
      <TutorLoginPage onLogin={handleTutorLogin} />
    )
  }

  const TutorRoute = () => {
    if (checkingAuth) {
      return (
        <div className="min-h-screen bg-white flex items-center justify-center">
          <div className="text-xl text-gray-600">Checking Authentication...</div>
        </div>
      )
    }

    // Route tutor to appropriate page based on authentication status
    return isTutorAuthenticated ? 
      <TutorDashBoard onLogout={handleTutorLogout} /> : 
      <TutorLoginPage onLogin={handleTutorLogin} />
  }

  return (
    <Router>
      <Routes>
        {/* Redirect the root to student page by default*/}
        <Route path="/" element={<Navigate to="/student" replace />}/>

        {/* Student urls */}
        <Route path="/student" element={<StudentEnterPinPage />} />
        <Route path="/student/:pin" element={<StudentEnterNamePage />} />
        <Route path="/student/:pin/lobby" element={<StudentLobbyPage />} />
        <Route path="/student/:pin/game" element={<StudentGamePage />} />
        <Route path="/student/:pin/review" element={<StudentReviewPage />} />
        <Route path="/student/:pin/leaderboard" element={<StudentLeaderboardPage />} />

        {/* Tutor URL - protected with authentication mechanism */}
        <Route path="/tutor" element={<TutorRoute />} />

        {/* Protected tutor-only routes */}
        <Route
          path="/create-game"
          element={
            <ProtectedRoute onLogout={handleTutorLogout}>
              <CreateGamePage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/game-lobby"
          element={
            <ProtectedRoute onLogout={handleTutorLogout}>
              <GameLobbyPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/tutor/game-dashboard"
          element={
            <ProtectedRoute onLogout={handleTutorLogout}>
              <TutorDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tutor/review"
          element={
            <ProtectedRoute onLogout={handleTutorLogout}>
              <TutorReviewPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tutor/leaderboard"
          element={
            <ProtectedRoute onLogout={handleTutorLogout}>
              <TutorLeaderboardPage />
            </ProtectedRoute>
          }
        />
        {/* Maybe remove wrapper to show leaderboard to all, not just tutor */}
        <Route
          path="/leaderboard"
          element={
            <ProtectedRoute onLogout={handleTutorLogout}> 
              <LeaderboardPage />
            </ProtectedRoute>
          }
        />
      </Routes>
    </Router>    
  )
}

export default App
