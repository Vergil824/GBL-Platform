import { socket } from "@/lib/socket";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

export default function StudentLobbyPage() {
  const navigate = useNavigate();
  const { pin = "" } = useParams();
  const PIN = useMemo(() => pin.toUpperCase(), [pin]);

  const [players, setPlayers] = useState<string[]>([]);
  const [name, setName] = useState<string>("");
  const hasNavigated = useRef(false);

  const handleStart = useCallback((pmQnData?: any) => {
    if (hasNavigated.current) return;
    hasNavigated.current = true;
    
    const playerName = sessionStorage.getItem("student_name") || "Student";
    
    // Navigate to question page (READING phase) with PM_QN data
    navigate('/student/question', {
      replace: true,
      state: {
        playerName,
        question: pmQnData?.qn,
        questionMeta: pmQnData?.questionMeta || { index: 1, total: 1 },
        readingTime: pmQnData?.time || 5,
        issuedAt: pmQnData?.issuedAt || Date.now() / 1000,
      }
    });
  }, [navigate]);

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
    // Initial fetch + poll every second to ensure we see updates
    const fetchPlayers = () => {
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
    };
    
    fetchPlayers(); // Initial fetch
    const interval = setInterval(fetchPlayers, 1000); // Poll every second
    
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const displayName = sessionStorage.getItem("student_name") || "";
    if (!displayName) return;

    const handleSocket = (rawData: any) => {
      // Parse if string (socket.io sometimes sends as string)
      const data = typeof rawData === 'string' ? JSON.parse(rawData) : rawData;
      
      // Backend sends message events with {type: '...', body: '...'}
      if (data?.type === "LOBBY_UPDATE") {
        try {
          const body = typeof data.body === 'string' ? JSON.parse(data.body) : data.body;
          const names = Array.isArray(body?.players) ? body.players : [];
          setPlayers(names.map((v: any) => String(v ?? "")));
        } catch {
          // ignore malformed payloads
        }
        return;
      }

      if (data?.type === "PM_QN") {
        try {
          const body = typeof data.body === 'string' ? JSON.parse(data.body) : data.body;
          handleStart(body);
        } catch (error) {
          console.error("[Student] Failed to parse PM_QN payload", error);
          handleStart();
        }
      }
    };

    socket.on("message", handleSocket);

    return () => {
      socket.off("message", handleSocket);
    };
  }, [handleStart]);

  return (
    <div className="fixed inset-0 bg-yellow-300 overflow-auto">
      <header className="border-b-4 border-black bg-white/30 px-8 py-6 sticky top-0 z-10">
        <div className="max-w-4xl mx-auto flex justify-between">
          <div className="font-semibold text-gray-800">Waiting for host to start game...</div>
          <div className="text-sm text-gray-500">
            You are: <span className="font-medium">{name}</span>
          </div>
        </div>
      </header>
      <main className="max-w-4xl mx-auto p-8">
        <div className="border-6 border-black border rounded-md  bg-cyan-200 p-6 shadow-[8px_8px_0px_0px_#000]">
          
          <div className="text-3xl uppercase font-bold mb-4 text-black-800">Connected Students ({players.length})</div>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
            {players.length === 0 ? (
              <div className="text-gray-500">Waiting for other students...</div>
            ) : (
              players.map((n) => (
                <div key={n.charAt(0)} className="w-40 h-30 flex flex-col items-center justify-center p-3 bg-gray-50 border-4 border-black text-gray-800 rounded-md ">
                  <div className="w-12 h-12 flex items-center justify-center justify-center bg-black text-white uppsercase mx-auto mb-3 
                  font-black text-xl border-2 border-black rounded-md ">
                  {n.charAt(0)}
                </div>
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
