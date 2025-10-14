import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { getSocketObject } from "@/lib/SocketObject";
import type { WebsocketPayload } from "@/lib/WebsocketPayload";

type ReviewResponse = {
  name: string;
  body: string;
};

type ReviewState = {
  responses: ReviewResponse[];
  index: number;
  total: number;
  current: ReviewResponse | null;
};

interface TutorReviewPageProps {
  onLogout?: () => void;
}

const emptyState: ReviewState = {
  responses: [],
  index: 0,
  total: 0,
  current: null,
};

function parseReviewMessage(payload: WebsocketPayload): Partial<ReviewState> | null {
  if (payload.type !== "PM_REVIEW") return null;
  try {
    const body = JSON.parse(payload.body || "{}");
    return {
      index: typeof body.index === "number" ? body.index : 0,
      total: typeof body.total === "number" ? body.total : 0,
      current: body.response ?? null,
    };
  } catch {
    return null;
  }
}

export default function TutorReviewPage({ onLogout }: TutorReviewPageProps) {
  const [state, setState] = useState<ReviewState>(emptyState);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const progressPercent = useMemo(() => {
    if (!state.total) return 0;
    const ratio = Math.min(state.total, Math.max(0, state.index + 1)) / state.total;
    return Math.round(ratio * 100);
  }, [state.index, state.total]);

  const currentResponse = state.current;

  useEffect(() => {
    let isMounted = true;
    async function loadReview() {
      try {
        setLoading(true);
        setError(null);
        const token = localStorage.getItem("tutor_token") || "";
        const res = await fetch("/api/tutor/game/review", {
          headers: {
            "Content-Type": "application/json",
            ...(token && { Authorization: `Bearer ${token}` }),
          },
        });
        if (!res.ok) {
          throw new Error("Failed to fetch review data");
        }
        const data = await res.json();
        if (!isMounted) return;
        const responses = Array.isArray(data?.responses) ? data.responses : [];
        const total = typeof data?.total === "number" ? data.total : responses.length;
        const safeTotal = total ?? responses.length;
        const indexRaw = typeof data?.index === "number" ? data.index : 0;
        const maxIndex = Math.max(0, (safeTotal || responses.length) - 1);
        const index = safeTotal ? Math.max(0, Math.min(indexRaw, maxIndex)) : 0;
        const current = data?.current ?? responses[index] ?? null;
        setState({
          responses,
          index,
          total: safeTotal,
          current,
        });
      } catch (err: any) {
        if (!isMounted) return;
        setError(err?.message || "Unable to load review data.");
        setState(emptyState);
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    loadReview();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const socket = getSocketObject();
    function onMessage(payload: WebsocketPayload) {
      if (payload.type === "PM_LEADERBOARD") {
        navigate("/tutor/leaderboard", { replace: true });
        return;
      }
      const parsed = parseReviewMessage(payload);
      if (parsed) {
        setState((prev) => ({
          responses: prev.responses,
          index: typeof parsed.index === "number" ? parsed.index : prev.index,
          total: typeof parsed.total === "number" ? parsed.total : prev.total,
          current:
            parsed.current ??
            prev.responses[(typeof parsed.index === "number" ? parsed.index : prev.index)] ??
            prev.current,
        }));
      }
    }
    socket.on("message", onMessage);
    return () => {
      socket.off("message", onMessage);
    };
  }, [navigate]);

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem("tutor_token") || "";
    const poll = async () => {
      try {
        const res = await fetch("/api/tutor/game/state", {
          headers: {
            "Content-Type": "application/json",
            ...(token && { Authorization: `Bearer ${token}` }),
          },
        });
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          if (!data?.active || data?.phase !== "RESULTS") {
            navigate("/tutor/game-dashboard", { replace: true });
          }
        }
      } catch {
        // ignore transient errors
      }
    };
    const id = window.setInterval(poll, 2000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [navigate]);

  const handleNavigate = async (direction: "previous" | "next") => {
    const token = localStorage.getItem("tutor_token") || "";
    try {
      const res = await fetch("/api/tutor/game/review/navigate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: JSON.stringify({ action: direction }),
      });
      if (!res.ok) {
        throw new Error("Navigation failed");
      }
      const data = await res.json();
      setState((prev) => {
        const responses = Array.isArray(data?.responses) ? data.responses : prev.responses;
        const total = typeof data?.total === "number" ? data.total : responses.length || prev.total;
        const indexRaw = typeof data?.index === "number" ? data.index : prev.index;
        const clampedIndex =
          total > 0 ? Math.max(0, Math.min(indexRaw, total - 1)) : 0;
        const current = data?.current ?? responses[clampedIndex] ?? prev.current;
        return {
          responses,
          index: clampedIndex,
          total,
          current,
        };
      });
    } catch (err: any) {
      setError(err?.message || "Navigation failed.");
    }
  };

  const handleShowLeaderboard = async () => {
    const token = localStorage.getItem("tutor_token") || "";
    try {
      const res = await fetch("/api/tutor/game/leaderboard", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token && { Authorization: `Bearer ${token}` }),
        },
      });
      if (!res.ok) {
        throw new Error("Failed to load leaderboard");
      }
      navigate("/tutor/leaderboard", { replace: true });
    } catch (err: any) {
      setError(err?.message || "Unable to show leaderboard.");
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("tutor_token");
    if (onLogout) {
      onLogout();
    } else {
      navigate("/tutor", { replace: true });
    }
  };

  const isFirst = state.index <= 0;
  const isLast = state.total > 0 && state.index >= state.total - 1;

  return (
    <div className="min-h-screen bg-[#FF6BC1] flex flex-col">
      <header className="px-6 py-4 flex items-center justify-between">
        <div className="text-2xl font-black uppercase tracking-[0.4em] text-white drop-shadow-lg">
          AI Grading Showcase
        </div>
        <button
          onClick={handleLogout}
          className="px-4 py-2 border-2 border-black bg-red-500 text-white font-bold uppercase tracking-widest rounded-md shadow-[3px_3px_0px_rgba(0,0,0,0.85)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px]"
        >
          Logout
        </button>
      </header>

      <main className="flex-1 px-6 pb-10">
        <div className="max-w-5xl mx-auto bg-white border-4 border-black rounded-2xl shadow-[12px_12px_0px_rgba(0,0,0,0.9)] p-6 space-y-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="text-sm font-black uppercase tracking-[0.4em] bg-black text-white px-4 py-2 rounded-md">
              {state.total > 0 ? `Student ${state.index + 1} of ${state.total}` : "Waiting for responses"}
            </div>
            <div className="w-full md:w-1/2">
              <div className="h-3 bg-gray-200 border-2 border-black rounded-full overflow-hidden">
                <div
                  className="h-full bg-yellow-300 transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <div className="mt-1 text-xs font-semibold uppercase tracking-[0.3em] text-gray-700 text-right">
                {progressPercent}% Complete
              </div>
            </div>
          </div>

          {loading ? (
            <div className="text-center text-gray-700 font-semibold uppercase tracking-[0.3em]">
              Loading responses...
            </div>
          ) : error ? (
            <div className="text-center text-red-700 font-semibold uppercase tracking-[0.3em]">
              {error}
            </div>
          ) : currentResponse ? (
            <>
              <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="border-4 border-black rounded-xl bg-white px-6 py-5 shadow-[8px_8px_0px_rgba(0,0,0,0.85)] space-y-3">
                  <div className="inline-flex items-center gap-2 bg-blue-200 border-2 border-black px-3 py-1 rounded-md text-xs font-black uppercase tracking-[0.35em] text-blue-900">
                    Student Response
                  </div>
                  <div className="text-2xl font-black uppercase tracking-[0.3em] text-gray-900">
                    {currentResponse.name || "Unknown Student"}
                  </div>
                  <div className="border-2 border-black rounded-md bg-gray-50 px-4 py-3 text-gray-800 whitespace-pre-wrap leading-relaxed min-h-[160px]">
                    {currentResponse.body || "No response provided."}
                  </div>
                </div>
                <div className="border-4 border-black rounded-xl bg-white px-6 py-5 shadow-[8px_8px_0px_rgba(0,0,0,0.85)] space-y-3">
                  <div className="inline-flex items-center gap-2 bg-purple-200 border-2 border-black px-3 py-1 rounded-md text-xs font-black uppercase tracking-[0.35em] text-purple-900">
                    AI Analysis
                  </div>
                  <div className="border-2 border-dashed border-black rounded-md bg-gray-100 px-4 py-6 text-center text-gray-500 font-semibold uppercase tracking-[0.3em]">
                    Coming soon
                  </div>
                </div>
              </section>

              <section className="border-4 border-black rounded-xl bg-white px-6 py-6 shadow-[8px_8px_0px_rgba(0,0,0,0.85)] text-center space-y-3">
                <div className="inline-flex items-center gap-2 bg-yellow-200 border-2 border-black px-3 py-1 rounded-md text-xs font-black uppercase tracking-[0.35em] text-yellow-900">
                  AI Score
                </div>
                <div className="border-2 border-dashed border-black rounded-md bg-gray-100 px-4 py-6 text-center text-gray-500 font-semibold uppercase tracking-[0.3em]">
                  Score editing coming soon
                </div>
              </section>
            </>
          ) : (
            <div className="text-center text-gray-700 font-semibold uppercase tracking-[0.3em]">
              Waiting for tutor review to begin...
            </div>
          )}

          <footer className="flex flex-col md:flex-row items-center justify-between gap-4">
            <button
              onClick={() => handleNavigate("previous")}
              disabled={isFirst || state.total === 0}
              className="w-full md:w-auto px-5 py-3 border-2 border-black rounded-lg font-black uppercase tracking-[0.35em] shadow-[6px_6px_0px_rgba(0,0,0,0.85)] bg-gray-200 text-gray-800 disabled:shadow-none disabled:bg-gray-300 disabled:text-gray-500"
            >
              Previous
            </button>
            <div className="flex-1 text-center text-xs font-semibold uppercase tracking-[0.35em] text-gray-800">
              Tutor controls: navigate at your own pace
            </div>
            <div className="flex items-center gap-3">
              <button
                disabled
                className="px-5 py-3 border-2 border-black rounded-lg font-black uppercase tracking-[0.35em] shadow-[6px_6px_0px_rgba(0,0,0,0.85)] bg-gray-300 text-gray-600 cursor-not-allowed"
              >
                Skip
              </button>
              <button
                onClick={() => (isLast ? handleShowLeaderboard() : handleNavigate("next"))}
                disabled={state.total === 0}
                className={`px-5 py-3 border-2 border-black rounded-lg font-black uppercase tracking-[0.35em] shadow-[6px_6px_0px_rgba(0,0,0,0.85)] ${
                  isLast
                    ? "bg-green-400 text-green-900"
                    : "bg-emerald-300 text-emerald-900"
                } disabled:shadow-none disabled:bg-gray-300 disabled:text-gray-500`}
              >
                {isLast ? "View Leaderboard" : "Next Student"}
              </button>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
