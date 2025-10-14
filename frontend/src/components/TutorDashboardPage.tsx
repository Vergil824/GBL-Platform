import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

interface TutorDashboardPageProps {
  onLogout?: () => void;
}

type PlayerStatus = { name: string; submitted: boolean };

type NormalisedQuestion = {
  title: string;
  prompt: string;
};

type RoundState = {
  phase: string;
  question?: unknown;
  questionMeta?: { index?: number; total?: number };
  issuedAt?: number;
  answeringTime?: number;
  readingTime?: number;
  resultsTime?: number;
  serverTime?: number;
  statuses?: PlayerStatus[];
  totalPlayers?: number;
};

function normaliseQuestion(question: unknown): NormalisedQuestion {
  const fallback: NormalisedQuestion = {
    title: "Question",
    prompt: "Waiting for question data...",
  };
  if (!question) return fallback;
  try {
    const asObj = question as Record<string, unknown>;
    const type = String(asObj.type ?? asObj.kind ?? "").toLowerCase();
    const data =
      typeof asObj.data === "object" && asObj.data !== null
        ? (asObj.data as Record<string, unknown>)
        : asObj;

    switch (type) {
      case "plain":
      case "free":
      case "free_response":
      case "long_answer": {
        const title = String(data.title ?? "Question");
        const prompt =
          data.questionText ??
          data.prompt ??
          data.scenario ??
          data.body ??
          data.description ??
          "Answer the question shown to students.";
        return { title, prompt: String(prompt) };
      }
      case "mcq": {
        const prompt = data.question ?? data.prompt ?? "Choose the best option.";
        return { title: "Multiple Choice", prompt: String(prompt) };
      }
      case "order":
      case "ranking": {
        const prompt =
          data.instruction ?? data.prompt ?? "Arrange the items in the correct order.";
        return { title: "Ordering Challenge", prompt: String(prompt) };
      }
      case "dropdown": {
        const prompt =
          data.instruction ?? data.prompt ?? "Match each prompt with the correct option.";
        return { title: "Matching Challenge", prompt: String(prompt) };
      }
      default: {
        const prompt =
          data.prompt ??
          data.questionText ??
          data.question ??
          data.description ??
          "Answer the question shown to students.";
        return { title: "Question", prompt: String(prompt) };
      }
    }
  } catch {
    return fallback;
  }
}

function toMinutesSeconds(totalSeconds: number) {
  const safe = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export default function TutorDashboardPage({ onLogout }: TutorDashboardPageProps) {
  const navigate = useNavigate();
  const [roundState, setRoundState] = useState<RoundState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lobbyPlayers, setLobbyPlayers] = useState<string[]>([]);
  const [nowSeconds, setNowSeconds] = useState(() => Date.now() / 1000);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNowSeconds(Date.now() / 1000);
    }, 500);
    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    const fetchState = async () => {
      try {
        const token = localStorage.getItem("tutor_token") || "";
        const res = await fetch("/api/tutor/game/state", {
          headers: {
            "Content-Type": "application/json",
            ...(token && { Authorization: `Bearer ${token}` }),
          },
        });

        if (!mounted) {
          return;
        }

        if (!res.ok) {
          if (res.status === 401) {
            setError("Tutor session expired. Please log in again.");
          } else {
            setError("Unable to reach game state.");
          }
          setRoundState(null);
          setLoading(false);
          return;
        }

        const data = await res.json();
        if (!mounted) return;

        if (data?.active) {
          setError(null);
          setRoundState(data as RoundState);
        } else {
          setRoundState(null);
        }
      } catch {
        if (!mounted) return;
        setError("Unable to reach game state.");
        setRoundState(null);
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    fetchState();
    const intervalId = window.setInterval(fetchState, 1000);

    return () => {
      mounted = false;
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (!loading && roundState?.phase === "RESULTS") {
      navigate("/tutor/review", { replace: true });
    }
  }, [roundState?.phase, navigate, loading]);

  useEffect(() => {
    let mounted = true;

    const pollLobby = async () => {
      try {
        const res = await fetch("/api/lobby");
        if (!res.ok || !mounted) return;
        const data = await res.json();
        if (!mounted) return;
        const names = Array.isArray(data?.players)
          ? (data.players as unknown[]).map((player) => String(player ?? "")).filter(Boolean)
          : [];
        setLobbyPlayers(names);
      } catch {
        // ignore lobby errors
      }
    };

    pollLobby();
    const intervalId = window.setInterval(pollLobby, 2000);

    return () => {
      mounted = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const meta = roundState?.questionMeta ?? { index: 1, total: 1 };
  const questionInfo = useMemo(
    () => normaliseQuestion(roundState?.question),
    [roundState?.question]
  );
  const questionTitle = questionInfo.title;
  const questionPrompt = questionInfo.prompt;

  const statuses = roundState?.statuses ?? [];
  const combinedStatuses = useMemo<PlayerStatus[]>(() => {
    const map = new Map<string, PlayerStatus>();
    for (const status of statuses) {
      if (!status?.name) continue;
      const trimmed = String(status.name).trim();
      if (!trimmed) continue;
      map.set(trimmed, { name: trimmed, submitted: Boolean(status.submitted) });
    }
    for (const name of lobbyPlayers) {
      const trimmed = String(name ?? "").trim();
      if (!trimmed || map.has(trimmed)) continue;
      map.set(trimmed, { name: trimmed, submitted: false });
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [statuses, lobbyPlayers]);

  const answeredCount = combinedStatuses.filter((s) => s.submitted).length;
  const totalStudents = roundState?.totalPlayers ?? combinedStatuses.length;

  const phase = roundState?.phase ?? "WAITING";
  const readingTime = roundState?.readingTime ?? 0;
  const answeringTime = roundState?.answeringTime ?? 0;
  const resultsTime = roundState?.resultsTime ?? 0;
  const issuedAtSeconds = roundState?.issuedAt ?? 0;

  let phaseDuration = 0;
  if (phase === "READING_TIME") {
    phaseDuration = readingTime;
  } else if (phase === "SUBM") {
    phaseDuration = answeringTime;
  } else if (phase === "RESULTS") {
    phaseDuration = resultsTime;
  }

  const serverNow = roundState?.serverTime ?? nowSeconds;
  const drift = nowSeconds - serverNow;
  const baseElapsed =
    phaseDuration > 0 ? Math.max(0, serverNow - issuedAtSeconds) : 0;
  const adjustedElapsed = Math.max(0, baseElapsed + drift);
  const rawTimeLeft =
    phaseDuration > 0 ? Math.max(0, Math.ceil(phaseDuration - adjustedElapsed)) : 0;
  const formattedTime = toMinutesSeconds(rawTimeLeft);
  const elapsed = Math.max(0, Math.min(phaseDuration, adjustedElapsed));
  const progressPercent =
    phaseDuration > 0
      ? Math.min(100, Math.max(0, Math.round((elapsed / Math.max(phaseDuration, 1)) * 100)))
      : 0;

  const percentComplete =
    totalStudents > 0 ? Math.round((answeredCount / totalStudents) * 100) : 0;

  const phaseLabel =
    phase === "RESULTS"
      ? "Results"
      : phase === "SUBM"
      ? "Answering"
      : phase === "READING_TIME"
      ? "Reading"
      : "Waiting";

  const statusMessage = roundState
    ? totalStudents > 0 && answeredCount >= totalStudents
      ? "All responses received!"
      : "Waiting for responses..."
    : "Waiting for game to start...";

  const logoutButton = onLogout ? (
    <button
      onClick={onLogout}
      className="px-4 py-2 border-2 border-black bg-red-500 text-white font-bold uppercase tracking-widest rounded-md shadow-[3px_3px_0px_rgba(0,0,0,0.85)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px]"
    >
      Logout
    </button>
  ) : null;

  if (loading) {
    return (
      <div className="min-h-screen bg-[#5EC9FF] flex items-center justify-center">
        <div className="px-6 py-4 border-4 border-black bg-white shadow-[6px_6px_0px_rgba(0,0,0,0.85)] font-black uppercase tracking-[0.35em] text-gray-800">
          Loading dashboard...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#5EC9FF]">
      <div className="max-w-5xl mx-auto px-4 py-10 space-y-8">
        <div className="flex justify-between items-center">
          <div className="px-6 py-2 border-4 border-black rounded-lg bg-white shadow-[6px_6px_0px_rgba(0,0,0,0.85)] uppercase tracking-[0.35em] text-sm font-black text-gray-900">
            {`Question ${Math.min(Math.max(meta?.index ?? 1, 1), Math.max(meta?.total ?? 1, 1))} of ${Math.max(meta?.total ?? 1, 1)}`}
          </div>
          {logoutButton}
        </div>

        <div className="bg-white border-4 border-black rounded-xl shadow-[10px_10px_0px_rgba(0,0,0,0.85)] px-8 py-10 text-center">
          <div className="text-2xl md:text-3xl font-black uppercase tracking-widest text-gray-900">
            {questionTitle.toUpperCase()}
          </div>
          <p className="mt-6 text-lg md:text-xl text-gray-800 leading-relaxed whitespace-pre-wrap">
            {questionPrompt}
          </p>
          {error ? (
            <div className="mt-5 inline-flex items-center gap-2 bg-red-100 border-2 border-black rounded-md px-4 py-2 shadow-[4px_4px_0px_rgba(0,0,0,0.75)] text-sm font-semibold text-red-800 uppercase tracking-[0.2em]">
              {error}
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white border-4 border-black rounded-xl shadow-[8px_8px_0px_rgba(0,0,0,0.85)] px-6 py-6 space-y-4 text-center">
            <div className="text-4xl" role="img" aria-hidden>
              ⏱
            </div>
            <div className="text-4xl font-black text-gray-900">{formattedTime}</div>
            <div className="uppercase tracking-[0.4em] text-sm font-black text-gray-700">
              Time Remaining
            </div>
            <div className="h-3 border-2 border-black rounded-full bg-gray-200 overflow-hidden">
              <div
                className="h-full bg-[#4F86F7] transition-all"
                style={{
                  width: `${progressPercent}%`,
                }}
              />
            </div>
          </div>

          <div className="bg-white border-4 border-black rounded-xl shadow-[8px_8px_0px_rgba(0,0,0,0.85)] px-6 py-6 space-y-4 text-center">
            <div className="text-4xl" role="img" aria-hidden>
              👥
            </div>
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
            <div className="text-4xl" role="img" aria-hidden>
              ✅
            </div>
            <div className="text-xl font-black uppercase tracking-[0.35em] text-gray-900">
              {phaseLabel}
            </div>
            <div
              className={`border-2 border-black rounded-full px-4 py-2 text-xs uppercase tracking-[0.3em] font-black ${
                answeredCount === totalStudents && totalStudents > 0
                  ? "bg-green-200 text-green-900"
                  : "bg-green-100 text-green-800"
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
            {combinedStatuses.length === 0 ? (
              <div className="sm:col-span-2 md:col-span-4 text-center text-gray-700 font-medium">
                No students in the game yet.
              </div>
            ) : (
              combinedStatuses.map((student) => {
                const initial = student.name.trim().charAt(0).toUpperCase() || "?";
                return (
                  <div
                    key={student.name}
                    className="flex flex-col items-center gap-3 border-4 border-black rounded-xl px-4 py-5 shadow-[6px_6px_0px_rgba(0,0,0,0.75)] bg-gray-100"
                  >
                    <div className="w-14 h-14 rounded-md border-2 border-black bg-gray-200 flex items-center justify-center font-black text-xl text-gray-800">
                      {initial}
                    </div>
                    <div className="text-sm font-bold text-gray-900 text-center">
                      {student.name}
                    </div>
                    <div
                      className={`text-xs uppercase tracking-[0.35em] font-black px-3 py-1 rounded-full border-2 border-black ${
                        student.submitted
                          ? "bg-green-200 text-green-900"
                          : "bg-blue-200 text-blue-900"
                      }`}
                    >
                      {student.submitted ? "Submitted!" : "Thinking..."}
                    </div>
                  </div>
                );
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
  );
}
