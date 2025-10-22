import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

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
    return JSON.parse((payload.body as string) || "{}") || {};
  } catch {
    return null;
  }
}

export default function StudentLeaderboardPage() {
  const { pin = "" } = useParams();
  const PIN = useMemo(() => pin.toUpperCase(), [pin]);
  const [state, setState] = useState<LeaderboardState>(emptyLeaderboard);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const rawIndex = state.questionMeta?.index ?? 0;
  const questionTotal = state.questionMeta?.total ?? 0;
  const questionsRemainingRaw =
    typeof state.remaining === "number" ? state.remaining : Math.max(questionTotal - rawIndex, 0);
  const questionsRemaining = Math.max(0, questionsRemainingRaw);
  const questionIndex = rawIndex || (questionTotal ? questionTotal - questionsRemaining : 0);

  const title = useMemo(() => {
    if (questionsRemaining === 0) return "Final Results";
    if (questionIndex > 0) {
      return `Question ${questionIndex} Results`;
    }
    return "Leaderboard";
  }, [questionIndex, questionsRemaining]);

  const remainingLabel =
    questionsRemaining > 0
      ? `${questionsRemaining} question${questionsRemaining === 1 ? "" : "s"} remaining`
      : "Final question completed";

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

  useEffect(() => {
    const storedPin = sessionStorage.getItem("student_pin") || "";
    if (!storedPin || storedPin.toUpperCase() !== PIN) {
      navigate("/student", { replace: true });
    }
  }, [PIN, navigate]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        setLoading(true);
        const res = await fetch("/api/game/leaderboard");
        if (!mounted) return;
        if (!res.ok) {
          throw new Error("Failed to load leaderboard");
        }
        const data = await res.json();
        if (mounted) setState(data || emptyLeaderboard);
      } catch {
        if (mounted) setState(emptyLeaderboard);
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
        try {
          const body = typeof data.body === 'string' ? JSON.parse(data.body) : data.body
          navigate('/student/question', {
            state: {
              playerName: sessionStorage.getItem('student_name') || 'Player',
              question: body.qn,
              questionMeta: body.questionMeta || { index: 1, total: 1 },
              readingTime: body.time || 5,
              issuedAt: body.issuedAt || Date.now() / 1000,
            },
            replace: true,
          })
        } catch (err) {
          console.error('[StudentLeaderboard] Failed to parse PM_QN:', err)
        }
        return;
      }
      if (data.type === "GAME_ENDED") {
        navigate('/student', { replace: true });
        return;
      }
      const parsed = parseLeaderboard(data);
      if (parsed) {
        setState(parsed);
        setLoading(false);
      }
    }
    socket.on("message", handleMessage);
    return () => {
      socket.off("message", handleMessage);
    };
  }, [PIN, navigate]);

  return (
    <div className="min-h-screen bg-[#38E87A] flex flex-col">
      <header className="px-6 py-4 flex items-center justify-center">
        <div className="text-2xl font-black uppercase tracking-[0.4em] text-black drop-shadow-lg">
          {title}
        </div>
      </header>

      <main className="flex-1 px-6 pb-12 flex items-center justify-center">
        <div className="w-full max-w-4xl bg-white border-4 border-black rounded-2xl shadow-[12px_12px_0px_rgba(0,0,0,0.9)] p-6 space-y-6">
          <div className="text-center">
            <span className="inline-flex items-center gap-2 bg-cyan-200 border-2 border-black px-4 py-1 rounded-md text-xs font-black uppercase tracking-[0.35em] text-cyan-900">
              {remainingLabel}
            </span>
          </div>

          {loading ? (
            <div className="text-center text-gray-700 font-semibold uppercase tracking-[0.3em]">
              Loading leaderboard...
            </div>
          ) : !state.active ? (
            <div className="text-center text-gray-700 font-semibold uppercase tracking-[0.3em]">
              Waiting for tutor to publish leaderboard...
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

          <footer className="flex flex-col items-center justify-center gap-4 pt-4">
            <div className="text-xs font-semibold uppercase tracking-[0.35em] text-gray-700">
              {questionsRemaining > 0 ? "Waiting for tutor to continue..." : "The game has ended. Thank you for playing!"}
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
