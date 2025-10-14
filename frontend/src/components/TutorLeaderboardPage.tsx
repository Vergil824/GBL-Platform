import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { getSocketObject } from "@/lib/SocketObject";
import type { WebsocketPayload } from "@/lib/WebsocketPayload";

type LeaderboardState = {
  active?: boolean;
  questionMeta?: { index?: number; total?: number };
  entries?: Array<Record<string, unknown>>;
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

function parseLeaderboard(payload: WebsocketPayload): LeaderboardState | null {
  if (payload.type !== "PM_LEADERBOARD") return null;
  try {
    const body = JSON.parse(payload.body || "{}");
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
    const socket = getSocketObject();
    function onMessage(payload: WebsocketPayload) {
      if (payload.type === "PM_QN") {
        setAdvancing(false);
        navigate("/tutor/game-dashboard", { replace: true });
        return;
      }
      const parsed = parseLeaderboard(payload);
      if (parsed) {
        setState(parsed);
        setAdvancing(false);
      }
    }
    socket.on("message", onMessage);
    return () => {
      socket.off("message", onMessage);
    };
  }, [navigate]);

  const handleLogout = () => {
    localStorage.removeItem("tutor_token");
    if (onLogout) {
      onLogout();
    } else {
      navigate("/tutor", { replace: true });
    }
  };

  const handleContinue = async () => {
    if (!canContinue || advancing) return;
    const token = localStorage.getItem("tutor_token") || "";
    try {
      setAdvancing(true);
      const res = await fetch("/api/tutor/game/next", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token && { Authorization: `Bearer ${token}` }),
        },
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

  const placeholderEntries = useMemo(() => {
    const existing = (state.entries && state.entries.length) || 0;
    const target = Math.max(8, existing);
    return Array.from({ length: target }, (_, idx) => idx + 1);
  }, [state.entries]);

  return (
    <div className="min-h-screen bg-[#38E87A] flex flex-col">
      <header className="px-6 py-4 flex items-center justify-between">
        <div className="text-2xl font-black uppercase tracking-[0.4em] text-black drop-shadow-lg">
          {title}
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
                  {placeholderEntries.map((rank) => (
                    <div
                      key={rank}
                      className={`border-2 border-black rounded-xl px-4 py-4 shadow-[6px_6px_0px_rgba(0,0,0,0.75)] ${
                        rank <= 3 ? "bg-yellow-100" : "bg-gray-100"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full border-2 border-black bg-white flex items-center justify-center font-black text-gray-600">
                            #{rank}
                          </div>
                          <div className="flex flex-col">
                            <div className="text-lg font-black uppercase tracking-[0.3em] text-gray-900">
                              Coming soon
                            </div>
                            <div className="text-xs uppercase tracking-[0.3em] text-gray-500">
                              Awaiting score data
                            </div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-3xl font-black text-gray-800">—</div>
                          <div className="text-xs uppercase tracking-[0.3em] text-gray-500">
                            Total points
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="border-4 border-black rounded-xl bg-white px-4 py-4 shadow-[10px_10px_0px_rgba(0,0,0,0.85)] space-y-3">
                <div className="inline-flex items-center gap-2 bg-blue-200 border-2 border-black px-3 py-1 rounded-md text-xs font-black uppercase tracking-[0.35em] text-blue-900">
                  Question summary
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {["Average Score", "Highest Score", "Above 80"].map((label) => (
                    <div
                      key={label}
                      className="border-2 border-black rounded-lg bg-gray-100 px-4 py-5 text-center shadow-[6px_6px_0px_rgba(0,0,0,0.75)]"
                    >
                      <div className="text-2xl font-black text-gray-800">—</div>
                      <div className="mt-1 text-xs uppercase tracking-[0.3em] text-gray-600">{label}</div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          <footer className="flex flex-col md:flex-row items-center justify-between gap-4 pt-4">
            <div className="text-xs font-semibold uppercase tracking-[0.35em] text-gray-700">
              Tutor controls: you may continue when ready.
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={handleContinue}
                disabled={!canContinue || advancing}
                className="px-6 py-3 border-2 border-black rounded-lg font-black uppercase tracking-[0.35em] shadow-[6px_6px_0px_rgba(0,0,0,0.85)] bg-green-300 text-green-900 disabled:bg-gray-400 disabled:text-gray-600 disabled:shadow-none"
              >
                {advancing ? "Advancing..." : `Continue to Next Question`}
              </button>
              <span className="text-xs uppercase tracking-[0.3em] text-gray-700 bg-white border-2 border-black rounded-md px-3 py-2 shadow-[4px_4px_0px_rgba(0,0,0,0.75)]">
                {nextQuestionLabel}
              </span>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
