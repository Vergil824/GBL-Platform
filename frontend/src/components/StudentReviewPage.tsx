import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { getSocketObject } from "@/lib/SocketObject";
import type { WebsocketPayload } from "@/lib/WebsocketPayload";

type ReviewResponse = {
  name: string;
  body: string;
};

type ReviewState = {
  index: number;
  total: number;
  response: ReviewResponse | null;
};

const emptyReviewState: ReviewState = {
  index: 0,
  total: 0,
  response: null,
};

function parseReviewPayload(payload: WebsocketPayload): ReviewState | null {
  if (payload.type !== "PM_REVIEW") return null;
  try {
    const body = JSON.parse(payload.body || "{}");
    return {
      index: typeof body.index === "number" ? body.index : 0,
      total: typeof body.total === "number" ? body.total : 0,
      response: body.response ?? null,
    };
  } catch {
    return null;
  }
}

export default function StudentReviewPage() {
  const { pin = "" } = useParams();
  const PIN = useMemo(() => pin.toUpperCase(), [pin]);
  const [state, setState] = useState<ReviewState>(emptyReviewState);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const storedPin = sessionStorage.getItem("student_pin") || "";
    if (!storedPin || storedPin.toUpperCase() !== PIN) {
      navigate("/student", { replace: true });
    }
  }, [PIN, navigate]);

  useEffect(() => {
    let isMounted = true;
    async function loadState() {
      try {
        setLoading(true);
        const res = await fetch("/api/game/review");
        if (!isMounted) return;
        if (!res.ok) {
          throw new Error("Failed to fetch review state");
        }
        const data = await res.json();
        setState({
          index: typeof data?.index === "number" ? data.index : 0,
          total: typeof data?.total === "number" ? data.total : 0,
          response: data?.response ?? null,
        });
      } catch {
        if (isMounted) {
          setState(emptyReviewState);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    loadState();
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const socket = getSocketObject();
    function onMessage(payload: WebsocketPayload) {
      if (payload.type === "PM_QN") {
        navigate(`/student/${PIN}/game`, { replace: true });
        return;
      }
      if (payload.type === "PM_LEADERBOARD") {
        navigate(`/student/${PIN}/leaderboard`, { replace: true });
        return;
      }
      const parsed = parseReviewPayload(payload);
      if (parsed) {
        setState(parsed);
      }
    }
    socket.on("message", onMessage);
    return () => {
      socket.off("message", onMessage);
    };
  }, [PIN, navigate]);

  const progressPercent =
    state.total > 0 ? Math.round(((Math.min(state.index + 1, state.total)) / state.total) * 100) : 0;
  const displayName = state.response?.name || "Waiting...";
  const answerBody = state.response?.body || "Awaiting tutor review.";

  return (
    <div className="min-h-screen bg-[#FF6BC1] flex flex-col">
      <header className="px-6 py-4 flex items-center justify-center">
        <div className="text-2xl font-black uppercase tracking-[0.4em] text-white drop-shadow-lg">
          AI Grading Showcase
        </div>
      </header>

      <main className="flex-1 px-6 pb-10">
        <div className="max-w-5xl mx-auto bg-white border-4 border-black rounded-2xl shadow-[12px_12px_0px_rgba(0,0,0,0.9)] p-6 space-y-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="text-sm font-black uppercase tracking-[0.4em] bg-black text-white px-4 py-2 rounded-md">
              {state.total > 0 ? `Student ${Math.min(state.index + 1, state.total)} of ${state.total}` : "Waiting"}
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
              Loading review...
            </div>
          ) : (
            <>
              <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="border-4 border-black rounded-xl bg-white px-6 py-5 shadow-[8px_8px_0px_rgba(0,0,0,0.85)] space-y-3">
                  <div className="inline-flex items-center gap-2 bg-blue-200 border-2 border-black px-3 py-1 rounded-md text-xs font-black uppercase tracking-[0.35em] text-blue-900">
                    Student Response
                  </div>
                  <div className="text-2xl font-black uppercase tracking-[0.3em] text-gray-900">
                    {displayName}
                  </div>
                  <div className="border-2 border-black rounded-md bg-gray-50 px-4 py-3 text-gray-800 whitespace-pre-wrap leading-relaxed min-h-[160px]">
                    {answerBody}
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
          )}

          <footer className="flex flex-col md:flex-row items-center justify-between gap-4">
            <button
              disabled
              className="w-full md:w-auto px-5 py-3 border-2 border-black rounded-lg font-black uppercase tracking-[0.35em] shadow-[6px_6px_0px_rgba(0,0,0,0.85)] bg-gray-300 text-gray-600 cursor-not-allowed"
            >
              Previous
            </button>
            <div className="flex-1 text-center text-xs font-semibold uppercase tracking-[0.35em] text-gray-700">
              Tutor controls navigation. Please stay on this page.
            </div>
            <div className="flex items-center gap-3">
              <button
                disabled
                className="px-5 py-3 border-2 border-black rounded-lg font-black uppercase tracking-[0.35em] shadow-[6px_6px_0px_rgba(0,0,0,0.85)] bg-gray-300 text-gray-500 cursor-not-allowed"
              >
                Skip
              </button>
              <button
                disabled
                className="px-5 py-3 border-2 border-black rounded-lg font-black uppercase tracking-[0.35em] shadow-[6px_6px_0px_rgba(0,0,0,0.85)] bg-emerald-200 text-emerald-700 cursor-not-allowed"
              >
                {state.total > 0 && state.index >= state.total - 1 ? "View Leaderboard" : "Next Student"}
              </button>
            </div>
          </footer>
        </div>
      </main>
    </div>
  );
}
