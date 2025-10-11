import { useCallback, useEffect, useMemo, useState } from 'react'

const SUBMISSION_MAP_KEY = 'gbl_submission_map'
const SUBMISSION_EVENT_CHANNEL = 'gbl-submission-map'

type PlayerStatus = {
  name: string
  submitted: boolean
}

interface TutorDashboardPageProps {
  onLogout?: () => void
}

function normaliseQuestion(question: any) {
  const fallback = {
    title: 'Question',
    prompt: 'Waiting for question data...',
  }
  if (!question) {
    return fallback
  }

  try {
    const type = String(question.type || question.kind || '').toLowerCase()
    const data = typeof question.data === 'object' && question.data !== null ? question.data : question

    if (type === 'plain' || type === 'free' || type === 'free_response' || type === 'long_answer') {
      const title = (data.title || 'Question').toString()
      const prompt =
        data.questionText ||
        data.prompt ||
        data.scenario ||
        data.body ||
        data.description ||
        'Answer the question shown to students.'
      return { title, prompt }
    }

    if (type === 'mcq') {
      const prompt = data.question || data.prompt || 'Choose the best option.'
      return { title: 'Multiple Choice', prompt }
    }

    if (type === 'order' || type === 'ranking') {
      const prompt = data.instruction || data.prompt || 'Arrange the items in the correct order.'
      return { title: 'Ordering Challenge', prompt }
    }

    if (type === 'dropdown') {
      const prompt = data.instruction || data.prompt || 'Match each prompt with the correct option.'
      return { title: 'Matching Challenge', prompt }
    }

    const prompt =
      data.prompt ||
      data.questionText ||
      data.question ||
      data.description ||
      'Answer the question shown to students.'
    return { title: 'Question', prompt }
  } catch (_err) {
    return fallback
  }
}

function toMinutesSeconds(totalSeconds: number) {
  const safe = Math.max(0, Math.round(totalSeconds))
  const minutes = Math.floor(safe / 60)
  const seconds = safe % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}

function initialPlayers(payloadPlayers: any, storedPlayersRaw: string | null) {
  if (Array.isArray(payloadPlayers) && payloadPlayers.length > 0) {
    return payloadPlayers.map((name) => String(name || 'Student'))
  }
  if (storedPlayersRaw) {
    try {
      const parsed = JSON.parse(storedPlayersRaw)
      if (Array.isArray(parsed)) {
        return parsed.map((name) => String(name || 'Student'))
      }
    } catch (_err) {
      // ignore
    }
  }
  return []
}

function buildStudentStatuses(names: string[]) {
  return names.map((name) => ({
    name,
    submitted: false,
  }))
}

export default function TutorDashboardPage({ onLogout }: TutorDashboardPageProps) {
  const payloadRaw = useMemo(() => {
    try {
      return sessionStorage.getItem('tutor_game_payload')
    } catch (_err) {
      return null
    }
  }, [])

  const payload = useMemo(() => {
    if (!payloadRaw) return null
    try {
      return JSON.parse(payloadRaw)
    } catch (_err) {
      return null
    }
  }, [payloadRaw])

  const pin =
    (payload && payload.pin) ||
    (() => {
      try {
        return sessionStorage.getItem('tutor_game_pin') || ''
      } catch (_err) {
        return ''
      }
    })()

  const answeringTime = Number(payload?.answeringTime) || 60
  const issuedAt = Number(payload?.issuedAt) || Date.now()
  const questionMeta = payload?.questionMeta || { index: 1, total: 1 }
  const questionInfo = normaliseQuestion(payload?.question)

  const playersRaw = useMemo(() => {
    try {
      return sessionStorage.getItem('tutor_players')
    } catch (_err) {
      return null
    }
  }, [])

  const [students, setStudents] = useState<PlayerStatus[]>(() => {
    const names = initialPlayers(payload?.players, playersRaw)
    return buildStudentStatuses(names)
  })

  const [timeLeft, setTimeLeft] = useState(() =>
    Math.max(0, Math.ceil(answeringTime - (Date.now() - issuedAt) / 1000)),
  )

  useEffect(() => {
    const interval = window.setInterval(() => {
      setTimeLeft(Math.max(0, Math.ceil(answeringTime - (Date.now() - issuedAt) / 1000)))
    }, 1000)
    return () => window.clearInterval(interval)
  }, [answeringTime, issuedAt])

  const applySubmissionMap = useCallback((mapValue: any) => {
    if (!pin) return
    try {
      const entry = mapValue?.[pin]
      if (!entry) return
      setStudents((prev) =>
        prev.map((student) => ({
          ...student,
          submitted: Boolean(entry[student.name]?.submitted),
        })),
      )
    } catch (_err) {
      // ignore bad payloads
    }
  }, [pin])

  const handleSubmissionEvent = useCallback(
    (name: string | undefined) => {
      if (!name || !pin) return
      setStudents((prev) => {
        let found = false
        const updated = prev.map((student) => {
          if (student.name === name) {
            found = true
            if (student.submitted) return student
            return { ...student, submitted: true }
          }
          return student
        })
        if (!found) {
          return [
            ...updated,
            {
              name,
              submitted: true,
            },
          ]
        }
        return updated
      })
    },
    [pin],
  )

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SUBMISSION_MAP_KEY)
      if (raw) {
        const map = JSON.parse(raw)
        applySubmissionMap(map)
      }
    } catch (_err) {
      // ignore
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== SUBMISSION_MAP_KEY || !event.newValue) return
      try {
        const map = JSON.parse(event.newValue)
        applySubmissionMap(map)
      } catch (_err) {
        // ignore
      }
    }

    const handleCustomEvent = (event: Event) => {
      const detail = (event as CustomEvent).detail
      if (!detail || detail.pin !== pin) return
      if (detail.reset) {
        setStudents((prev) => prev.map((student) => ({ ...student, submitted: false })))
        return
      }
      handleSubmissionEvent(detail.name)
    }

    window.addEventListener('storage', handleStorage)
    window.addEventListener(SUBMISSION_EVENT_CHANNEL, handleCustomEvent as EventListener)
    return () => {
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener(SUBMISSION_EVENT_CHANNEL, handleCustomEvent as EventListener)
    }
  }, [applySubmissionMap, handleSubmissionEvent, pin])

  const answeredCount = useMemo(
    () => students.filter((student) => student.submitted).length,
    [students],
  )
  const totalStudents = students.length
  const percentComplete =
    totalStudents > 0 ? Math.round((answeredCount / totalStudents) * 100) : 0

  const statusMessage =
    totalStudents > 0 && answeredCount >= totalStudents
      ? 'All responses received!'
      : 'Waiting for responses...'

  const formattedTime = toMinutesSeconds(timeLeft)

  const logoutButton = onLogout ? (
    <button
      onClick={onLogout}
      className="px-4 py-2 border-2 border-black bg-red-500 text-white font-bold uppercase tracking-widest rounded-md shadow-[3px_3px_0px_rgba(0,0,0,0.85)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px]"
    >
      Logout
    </button>
  ) : null

  return (
    <div className="min-h-screen bg-[#5EC9FF]">
      <div className="max-w-5xl mx-auto px-4 py-10 space-y-8">
        <div className="flex justify-between items-center">
          <div className="px-6 py-2 border-4 border-black rounded-lg bg-white shadow-[6px_6px_0px_rgba(0,0,0,0.85)] uppercase tracking-[0.35em] text-sm font-black text-gray-900">
            {`Question ${Math.min(Math.max(questionMeta?.index ?? 1, 1), Math.max(questionMeta?.total ?? 1, 1))} of ${Math.max(questionMeta?.total ?? 1, 1)}`}
          </div>
          {logoutButton}
        </div>

        <div className="bg-white border-4 border-black rounded-xl shadow-[10px_10px_0px_rgba(0,0,0,0.85)] px-8 py-10 text-center">
          <div className="text-2xl md:text-3xl font-black uppercase tracking-widest text-gray-900">
            {(questionInfo.title || 'Question').toString().toUpperCase()}
          </div>
          <p className="mt-6 text-lg md:text-xl text-gray-800 leading-relaxed whitespace-pre-wrap">
            {questionInfo.prompt}
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border-4 border-black rounded-xl shadow-[8px_8px_0px_rgba(0,0,0,0.85)] px-6 py-6 space-y-4 text-center">
            <div className="text-4xl">⏰</div>
            <div className="text-4xl font-black text-gray-900">{formattedTime}</div>
            <div className="uppercase tracking-[0.4em] text-sm font-black text-gray-700">
              Time Remaining
            </div>
            <div className="h-3 border-2 border-black rounded-full bg-gray-200 overflow-hidden">
              <div
                className="h-full bg-[#4F86F7] transition-all"
                style={{
                  width: `${Math.max(
                    0,
                    Math.min(100, Math.round((timeLeft / Math.max(answeringTime, 1)) * 100)),
                  )}%`,
                }}
              />
            </div>
          </div>

          <div className="bg-white border-4 border-black rounded-xl shadow-[8px_8px_0px_rgba(0,0,0,0.85)] px-6 py-6 space-y-4 text-center">
            <div className="text-4xl">👥</div>
            <div className="text-4xl font-black text-gray-900">
              {answeredCount}/{Math.max(totalStudents, 0)}
            </div>
            <div className="uppercase tracking-[0.35em] text-sm font-black text-gray-700">
              Students Answered
            </div>
            <div className="border-2 border-black rounded-full px-4 py-2 bg-yellow-200 text-gray-900 font-black uppercase tracking-[0.3em] text-xs">
              {percentComplete}% Complete
            </div>
          </div>

          <div className="bg-white border-4 border-black rounded-xl shadow-[8px_8px_0px_rgba(0,0,0,0.85)] px-6 py-6 space-y-4 text-center">
            <div className="text-4xl">✅</div>
            <div className="text-xl font-black uppercase tracking-[0.35em] text-gray-900">
              In Progress
            </div>
            <div
              className={`border-2 border-black rounded-full px-4 py-2 text-xs uppercase tracking-[0.3em] font-black ${
                answeredCount === totalStudents && totalStudents > 0
                  ? 'bg-green-200 text-green-900'
                  : 'bg-green-100 text-green-800'
              }`}
            >
              {statusMessage}
            </div>
          </div>
        </div>

        <div className="bg-white border-4 border-black rounded-xl shadow-[10px_10px_0px_rgba(0,0,0,0.85)] px-6 py-8 space-y-6">
          <div className="inline-flex items-center gap-2 bg-yellow-200 border-2 border-black px-4 py-2 rounded-sm text-sm font-black uppercase tracking-[0.35em] text-gray-900 shadow-[4px_4px_0px_rgba(0,0,0,0.75)]">
            Student Status
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            {students.length === 0 ? (
              <div className="sm:col-span-2 md:col-span-4 text-center text-gray-700 font-medium">
                No students in the game yet.
              </div>
            ) : (
              students.map((student) => {
                const initial = student.name.trim().charAt(0).toUpperCase() || '?'
                return (
                  <div
                    key={student.name}
                    className={`flex flex-col items-center gap-3 border-4 border-black rounded-xl px-4 py-5 shadow-[6px_6px_0px_rgba(0,0,0,0.75)] bg-gray-100`}
                  >
                    <div className="w-14 h-14 rounded-md border-2 border-black bg-gray-200 flex items-center justify-center font-black text-xl text-gray-800">
                      {initial}
                    </div>
                    <div className="text-sm font-bold text-gray-900 text-center">{student.name}</div>
                    <div
                      className={`text-xs uppercase tracking-[0.35em] font-black px-3 py-1 rounded-full border-2 border-black ${
                        student.submitted ? 'bg-green-200 text-green-900' : 'bg-blue-200 text-blue-900'
                      }`}
                    >
                      {student.submitted ? 'Submitted!' : 'Thinking...'}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        <div className="mx-auto text-center">
          <div className="inline-flex items-center gap-2 border-4 border-black rounded-lg px-6 py-3 bg-white shadow-[6px_6px_0px_rgba(0,0,0,0.85)] text-lg font-black uppercase tracking-[0.35em] text-gray-900">
            <span role="img" aria-hidden>
              🧠
            </span>
            Students are thinking hard...
          </div>
        </div>
      </div>
    </div>
  )
}

