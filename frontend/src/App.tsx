import { Navigate, Route, BrowserRouter as Router, Routes } from 'react-router-dom'
import './App.css'
import StudentJoinPage from './components/StudentJoinPage'
import TutorDashboardPage from './components/TutorDashboardPage'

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
      </Routes>
    </Router>    
  )
}

export default App
