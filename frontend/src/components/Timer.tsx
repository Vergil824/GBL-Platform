import { useState, useEffect } from 'react';

interface TimerProps {
  duration: number;
  onTimeUp: () => void; // only to bridge the gap if discrepancy between server and client timer (shouldn't really be a big problem,
  // maybe just remove timer component if disappear or say something like Time is Up!.)
  className?: string;
  render?: (timeLeft: number) => React.ReactNode;
}

export default function Timer({ duration, onTimeUp, className, render }: TimerProps) {
  const [timeLeft, setTimeLeft] = useState(duration);

  useEffect(() => {
    setTimeLeft(duration);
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

  const content = render ? render(timeLeft) : `Time Left: ${timeLeft}`;

  return (
    <div className={className ?? "text-2xl font-bold text-gray-800"}>
      {content}
    </div>
  );
}
