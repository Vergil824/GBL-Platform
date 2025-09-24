import React from 'react';
import { useNavigate } from 'react-router-dom';

// harcoded values, need implementation in
const leaderboardData = [
  { rank: 1, name: 'Player 1', score: 1500 },
  { rank: 2, name: 'Player 2', score: 1350 },
  { rank: 3, name: 'Player 3', score: 1200 },
  { rank: 4, name: 'Player 4', score: 1050 },
  { rank: 5, name: 'Player 5', score: 900 },
  { rank: 6, name: 'Player 6', score: 750 },
  { rank: 7, name: 'Player 7', score: 600 },
  { rank: 8, name: 'Player 8', score: 450 },
];

export default function LeaderboardPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-sky-400">
      <header className="border-b-2 bg-white/30 bg-white border-b px-8 py-6">
        <div className="max-w-7xl mx-auto flex items-center justify-center">
          <h1 className="text-black text-xl md:text-2xl font-bold uppercase tracking-widest">
            Leaderboard
          </h1>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-8 pt-12 pb-20">
        <div className="bg-white border-4 border-black rounded-lg p-6 shadow-[8px_8px_0px_#000]">
          <h2 className="text-3xl font-bold text-center mb-8 uppercase tracking-widest text-black">Standings</h2>
          <div className="space-y-4">
            {leaderboardData.map((player, index) => (
              <div
                key={index}
                className={`flex items-center justify-between p-4 text-lg border-2 border-black ${
                  index === 0 ? 'bg-amber-400' : index === 1 ? 'bg-slate-400' : index === 2 ? 'bg-orange-400' : 'bg-white'
                }`}
              >
                <div className="flex items-center">
                  <span className="font-bold text-2xl text-black w-12">{player.rank}</span>
                  <span className="font-medium text-black">{player.name}</span>
                </div>
                <span className="font-bold text-blue-600">{player.score} pts</span>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-10 flex justify-center">
          <button
            onClick={() => console.log("Next question logic to be implemented")}
            className="w-full max-w-sm p-4 border-2 border-black bg-lime-400 text-black font-bold uppercase text-xl 
            transition-all shadow-[4px_4px_0px_#000] hover:shadow-none hover:translate-y-1 hover:translate-x-1 active:translate-y-1 
            active:translate-x-1 active:shadow-none rounded-md"
          >
            Next Question
          </button>
        </div>
      </main>
    </div>
  );
}
