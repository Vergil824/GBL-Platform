import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { getSocketObject } from "@/lib/SocketObject";
import { WebsocketPayload } from "@/lib/WebsocketPayload";

export default function StudentLobbyPage() {
  const { pin = "" } = useParams();
  const PIN = useMemo(() => pin.toUpperCase(), [pin]);

  const [players, setPlayers] = useState<string[]>([]);
  const [name, setName] = useState<string>("");
  const navigate = useNavigate();
  const hasNavigated = useRef(false);

  const handleStart = useCallback((initialPayload?: unknown) => {
    if (hasNavigated.current) return;
    hasNavigated.current = true;
    const state = initialPayload ? { initialPayload } : undefined;
    navigate(`/student/${PIN}/game`, { replace: true, state });
  }, [PIN, navigate]);

  useEffect(() => {
    const n = sessionStorage.getItem("student_name") || "";
    const storedPin = sessionStorage.getItem("student_pin") || "";
    setName(n);
    if (!n || storedPin.toUpperCase() !== PIN) {
      navigate("/student", { replace: true });
      return;
    }
  }, [PIN, navigate]);

  useEffect(() => {
    fetch("/api/lobby")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => {
        if (!Array.isArray(data?.players)) {
          setPlayers([]);
          return;
        }
        setPlayers(data.players.map((v: any) => String(v ?? "")));
      })
      .catch(() => setPlayers([]));
  }, []);

  useEffect(() => {
    const displayName = sessionStorage.getItem("student_name") || "";
    if (!displayName) return;

    const sock = getSocketObject();

    const handleSocket = (pload: WebsocketPayload) => {
      if (pload.type === "LOBBY_UPDATE") {
        try {
          const body = JSON.parse(pload.body || "{}");
          const names = Array.isArray(body?.players) ? body.players : [];
          setPlayers(names.map((v: any) => String(v ?? "")));
        } catch {
          // ignore malformed payloads
        }
        return;
      }

      if (pload.type === "HANDSHAKE") {
        const body = JSON.parse(pload.body || "{}");
        if (body?.success === false) {
          navigate("/student", { replace: true });
        }
        return;
      }

      if (pload.type === "PM_QN") {
        try {
          const body = JSON.parse(pload.body || "{}");
          handleStart(body);
        } catch (error) {
          console.error("[Student] Failed to parse PM_QN payload", error);
          handleStart();
        }
      }
    };

    sock.on("message", handleSocket);
    sock.send(new WebsocketPayload("HANDSHAKE", JSON.stringify({ pin: PIN, name: displayName })));

    return () => {
      sock.off("message", handleSocket);
    };
  }, [PIN, handleStart, navigate]);

  return (
    <div className="fixed inset-0 bg-gray-50 overflow-auto">
      <header className="bg-white border-b px-8 py-6 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto flex justify-between">
          <div className="font-semibold text-gray-800">Waiting for host to start game...</div>
          <div className="text-sm text-gray-500">
            You are: <span className="font-medium">{name}</span>
          </div>
        </div>
      </header>
      <main className="max-w-4xl mx-auto p-8">
        <div className="rounded-2xl border bg-white p-6">
          <div className="text-xl font-semibold mb-4 text-gray-800">Peers connected</div>
          <div className="space-y-2">
            {players.length === 0 ? (
              <div className="text-gray-500">Waiting for other students...</div>
            ) : (
              players.map((n) => (
                <div key={n} className="p-3 bg-gray-50 rounded-lg text-gray-800">
                  {n}
                </div>
              ))
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
