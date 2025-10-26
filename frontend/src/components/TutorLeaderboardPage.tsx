import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { socket } from "@/lib/socket";

interface LeaderboardEntry {
  name: string;
  score: number;
}

type LeaderboardState = {
  active?: boolean;
  questionMeta?: { index?: number; total?: number };
  entries?: LeaderboardEntry[];
  summary?: Record<string, unknown>;
  remaining?: number;
};

const emptyLeaderboard: LeaderboardState = {
  active: false,
  questionMeta: {},
  entries: [],
  summary: {},
  remaining: 0,
};

interface SocketMessage {
  type: string;
  body?: unknown;
}

function parseLeaderboard(payload: SocketMessage): LeaderboardState | null {
  if (payload.type !== "PM_LEADERBOARD") return null;
  try {
    const body = JSON.parse((payload.body as string) || "{}");
    return body || {};
  } catch {
    return null;
  }
}

export default function TutorLeaderboardPage({ onLogout }: { onLogout?: () => void }) {
  const [state, setState] = useState<LeaderboardState>(emptyLeaderboard);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [advancing, setAdvancing] = useState(false);
  const navigate = useNavigate();

  const rawIndex = state.questionMeta?.index ?? 0;
  const questionTotal = state.questionMeta?.total ?? 0;
  const questionsRemainingRaw =
    typeof state.remaining === "number" ? state.remaining : Math.max(questionTotal - rawIndex, 0);
  const questionsRemaining = Math.max(0, questionsRemainingRaw);
  const canContinue = questionsRemaining > 0;
  const questionIndex = rawIndex || (questionTotal ? questionTotal - questionsRemaining : 0);
  const nextQuestionLabel = canContinue
    ? `Ready for question ${questionIndex + 1}?`
    : "Session complete";

  const summaryStats = useMemo(() => {
    const scores = state.entries?.map(entry => entry.score) || [];

    if (scores.length === 0) {
      return [
        { label: "Average Score", value: '—' },
        { label: "Highest Score", value: '—' },
        { label: "Above 80", value: '—' },
      ];
    }

    const totalScore = scores.reduce((acc, score) => acc + score, 0);
    const averageScore = (totalScore / scores.length).toFixed(1); 
    const highestScore = Math.max(...scores);
    const countAbove80 = scores.filter(score => score > 80).length;

    return [
      { label: "Average Score", value: averageScore },
      { label: "Highest Score", value: highestScore },
      { label: "Above 80", value: countAbove80 },
    ];
  }, [state.entries]);

  const title = useMemo(() => {
    if (questionIndex > 0) {
      return `Question ${questionIndex} Results`;
    }
    return "Question Results";
  }, [questionIndex]);

  const remainingLabel =
    questionsRemaining > 0
      ? `${questionsRemaining} question${questionsRemaining === 1 ? "" : "s"} remaining`
      : "Final question completed";

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch("/api/game/leaderboard");
        if (!mounted) return;
        if (!res.ok) {
          // treat as inactive rather than hard error
          setState(emptyLeaderboard);
          setLoading(false);
          return;
        }
        const data = await res.json();
        setState(data || emptyLeaderboard);
      } catch (err: any) {
        if (!mounted) return;
        setError(err?.message || "Unable to load leaderboard.");
        setState(emptyLeaderboard);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    load();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const handleMessage = (rawData: any) => {
      const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;

      if (data.type === "PM_QN") {
        setAdvancing(false);
        navigate("/tutor/game-dashboard", { replace: true });
        return;
      }
      const parsed = parseLeaderboard(data);
      if (parsed) {
        setState(parsed);
        setAdvancing(false);
      }
    }
    socket.on("message", handleMessage);
    return () => {
      socket.off("message", handleMessage);
    };
  }, [navigate]);

  const handleLogout = () => {
    fetch('/api/tutor/logout', { method: 'POST', credentials: 'include' })
      .finally(() => {
        if (onLogout) {
          onLogout();
        } else {
          navigate('/tutor', { replace: true });
        }
      })
  };

  const handleContinue = async () => {
    if (!canContinue || advancing) return;
    try {
      setAdvancing(true);
      const res = await fetch("/api/tutor/game/next", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error("Failed to advance to next question");
      }
      // wait for PM_QN message to navigate automatically
    } catch (err: any) {
      setError(err?.message || "Failed to advance to next question.");
      setAdvancing(false);
    }
  };

  const handleEndGame = async () => {
    if (advancing) return;
       
    try {
        setAdvancing(true);
        const res = await fetch("/api/tutor/game/end", {
            method: "POST",
            credentials: 'include',
        });
        if (!res.ok) throw new Error("Failed to end the game.");
        
        navigate('/tutor', { replace: true });

    } catch (err: any) {
        setError(err?.message || "Failed to end the game.");
        setAdvancing(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#38E87A] flex flex-col">
      <header className="px-6 py-4 flex items-center justify-between">
        <div className="text-2xl font-black uppercase tracking-[0.4em] text-black drop-shadow-lg">
          {/* {title} */}
          Leaderboard
        </div>
        <button
          onClick={handleLogout}
          className="px-4 py-2 border-2 border-black bg-red-500 text-white font-bold uppercase tracking-widest rounded-md shadow-[3px_3px_0px_rgba(0,0,0,0.85)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px]"
        >
          Logout
        </button>
      </header>

      <main className="flex-1 px-6 pb-12 flex items-center justify-center">
        <div className="w-full max-w-4xl bg-white border-4 border-black rounded-2xl shadow-[12px_12px_0px_rgba(0,0,0,0.9)] p-6 space-y-6">
          <div className="text-center">
            <span className="inline-flex items-center gap-2 bg-cyan-200 border-2 border-black px-4 py-1 rounded-md text-xs font-black uppercase tracking-[0.35em] text-cyan-900">
              {remainingLabel}
            </span>
          </div>

          {error ? (
            <div className="text-center text-red-700 font-semibold uppercase tracking-[0.3em]">
              {error}
            </div>
          ) : loading ? (
            <div className="text-center text-gray-700 font-semibold uppercase tracking-[0.3em]">
              Loading leaderboard...
            </div>
          ) : (
            <>
              <section className="border-4 border-black rounded-xl bg-white px-4 py-4 shadow-[10px_10px_0px_rgba(0,0,0,0.85)] space-y-4">
                <div className="inline-flex items-center gap-2 bg-yellow-200 border-2 border-black px-3 py-1 rounded-md text-xs font-black uppercase tracking-[0.35em] text-yellow-900">
                  Leaderboard
                </div>
                <div className="space-y-3">
                  {state.entries && state.entries.length > 0 ? (
                    state.entries.map((entry, index) => (
                      <div
                        key={index}
                        className={`border-2 border-black rounded-xl px-4 py-4 shadow-[6px_6px_0px_rgba(0,0,0,0.75)] ${
                          index < 3 ? "bg-yellow-100" : "bg-gray-100"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full border-2 border-black bg-white flex items-center justify-center font-black text-gray-600">
                              #{index + 1}
                            </div>
                            <div className="flex flex-col">
                              <div className="text-lg font-black uppercase tracking-[0.3em] text-gray-900">
                                {entry.name}
                              </div>
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-3xl font-black text-gray-800">{entry.score}</div>
                            <div className="text-xs uppercase tracking-[0.3em] text-gray-500">
                              Total points
                            </div>
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center text-gray-500 py-4">
                      No scores recorded yet.
                    </div>
                  )}
                </div>
              </section>

              <section className="border-4 border-black rounded-xl bg-white px-4 py-4 shadow-[10px_10px_0px_rgba(0,0,0,0.85)] space-y-3">
                <div className="inline-flex items-center gap-2 bg-blue-200 border-2 border-black px-3 py-1 rounded-md text-xs font-black uppercase tracking-[0.35em] text-blue-900">
                  Question summary
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {summaryStats.map((stat) => (
                    <div
                      key={stat.label}
                      className="border-2 border-black rounded-lg bg-gray-100 px-4 py-5 text-center shadow-[6px_6px_0px_rgba(0,0,0,0.75)]"
                    >
                      <div className="text-2xl font-black text-gray-800">{stat.value}</div>
                      <div className="mt-1 text-xs uppercase tracking-[0.3em] text-gray-600">{stat.label}</div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          <footer className="flex flex-col md:flex-row items-center justify-center gap-4 pt-4">
            <div className="text-xs font-semibold uppercase tracking-[0.35em] text-gray-700">
              {nextQuestionLabel}
            </div>
            <div className="flex items-center gap-3">
                <button
                    onClick={handleEndGame}
                    disabled={advancing}
                    className="px-6 py-3 border-2 border-black rounded-lg font-black uppercase tracking-[0.35em] shadow-[6px_6px_0px_rgba(0,0,0,0.85)] bg-red-500 text-white hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 active:translate-x-1 active:shadow-none disabled:bg-gray-400 disabled:text-gray-600 disabled:shadow-none disabled:transform-none"
                >
                    {advancing ? "Ending..." : `End Game`}
                </button>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
