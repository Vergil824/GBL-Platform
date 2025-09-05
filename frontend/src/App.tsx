import { Navigate, Route, BrowserRouter as Router, Routes } from 'react-router-dom'
import './App.css'
import StudentJoinPage from './components/StudentJoinPage'
import TutorDashboardPage from './components/TutorDashboardPage'
import TutorDashBoard from './components/TutorDashBoard' // new tutordashboard page
import CreateGamePage from './components/CreateGamePage' // new creategame page
import GameLobbyPage from './components/GameLobbyPage' // new gamelobyy page


function App() {
  return (
    <Router>
      <Routes>
        {/* Redirect the root to student page by default*/}
        <Route path="/" element={<Navigate to="/student" replace />}/>

        {/* Student URL (this is public access) */}
        <Route path="/student" element={<StudentJoinPage />} />

        {/* Tutor URL (kept secret from students) */}
        <Route path="/tutor" element={<TutorDashboardPage />} />

        {/* Optional: keep the original template accessible */}
        <Route path="/tutor1" element={<TutorDashBoard />} />

        <Route path="/create-game" element={<CreateGamePage />} />

        <Route path="/game-lobby" element={<GameLobbyPage />} />
      </Routes>
    </Router>    
  )
}

export default App
