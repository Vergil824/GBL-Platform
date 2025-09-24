import { useState, useEffect } from 'react';

interface TimerProps {
  duration: number;
  onTimeUp: () => void;//only to bridge the gap if discrepancy between server and client timer (shouldn't really be a big problem,  
  // maybe just remove timer component if disappear or say something like Time is Up!.)  
}

export default function Timer({ duration, onTimeUp }: TimerProps) {
  const [timeLeft, setTimeLeft] = useState(duration);

  useEffect(() => {
    if (duration <= 0) {
      onTimeUp();
      return;
    }

    const intervalId = setInterval(() => {
      setTimeLeft(prevTimeLeft => {
        if (prevTimeLeft <= 1) {
          clearInterval(intervalId); 
          onTimeUp(); 
          return 0; 
        }
        return prevTimeLeft - 1;
      });
    }, 1000);

    return () => {
      clearInterval(intervalId);
    };
  }, [duration, onTimeUp]); 

  return (
    <div className="text-2xl font-bold text-gray-800">
      Time Left: {timeLeft}
    </div>
  );
}
