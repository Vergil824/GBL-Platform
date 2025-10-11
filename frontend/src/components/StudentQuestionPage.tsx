import { useCallback, useEffect, useMemo, useState } from "react";
import Timer from "./Timer";
import type {
  NormalizedQuestion,
  StudentSubmissionPayload,
} from "./StudentGamePage";

type Props = {
  playerName: string;
  question: NormalizedQuestion;
  stage: "QUESTION" | "ANSWER";
  timerSeconds: number;
  questionNumber: number;
  questionTotal: number;
  onSubmit: (payload: StudentSubmissionPayload, meta?: { auto?: boolean }) => void;
  onTimeUp: (payload: StudentSubmissionPayload) => void;
  isSubmitting: boolean;
  isSubmitted: boolean;
};

const formatClock = (seconds: number) => {
  const safe = Math.max(0, Math.floor(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
};

export default function StudentQuestionPage({
  playerName,
  question,
  stage,
  timerSeconds,
  questionNumber,
  questionTotal,
  onSubmit,
  onTimeUp,
  isSubmitting,
  isSubmitted,
}: Props) {
  const isAnswerPhase = stage === "ANSWER";

  const [textAnswer, setTextAnswer] = useState("");
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [orderItems, setOrderItems] = useState<Array<{ id: number; text: string }>>(
    question.kind === "order" ? question.items.map((item) => ({ ...item })) : []
  );
  const [dropdownSelections, setDropdownSelections] = useState<number[]>(
    question.kind === "dropdown" ? question.pairs.map(() => -1) : []
  );

  useEffect(() => {
    setTextAnswer("");
    setSelectedOption(null);
    if (question.kind === "order") {
      setOrderItems(question.items.map((item) => ({ ...item })));
    } else {
      setOrderItems([]);
    }
    if (question.kind === "dropdown") {
      setDropdownSelections(question.pairs.map(() => -1));
    } else {
      setDropdownSelections([]);
    }
  }, [question]);

  const moveOrderItem = useCallback((index: number, direction: -1 | 1) => {
    setOrderItems((prev) => {
      const next = [...prev];
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= next.length) return prev;
      const temp = next[index];
      next[index] = next[targetIndex];
      next[targetIndex] = temp;
      return next;
    });
  }, []);

  const buildSubmission = useCallback((): StudentSubmissionPayload => {
    if (question.kind === "plain") {
      return {
        version: 1,
        type: "plain",
        answer: textAnswer.trim(),
        rawQuestion: question.raw,
      };
    }

    if (question.kind === "mcq") {
      const answerIndex = selectedOption ?? -1;
      return {
        version: 1,
        type: "mcq",
        answer: {
          index: answerIndex,
          option: answerIndex >= 0 ? question.options[answerIndex] : null,
        },
        rawQuestion: question.raw,
      };
    }

    if (question.kind === "order") {
      return {
        version: 1,
        type: "order",
        answer: {
          order: orderItems.map((item) => item.id),
          items: orderItems.map((item) => item.text),
        },
        rawQuestion: question.raw,
      };
    }

    if (question.kind === "dropdown") {
      return {
        version: 1,
        type: "dropdown",
        answer: question.pairs.map((pair, index) => {
          const selected = dropdownSelections[index];
          const option =
            selected >= 0 && selected < pair.options.length ? pair.options[selected] : null;
          return {
            prompt: pair.prompt,
            selectedIndex: selected,
            option,
          };
        }),
        rawQuestion: question.raw,
      };
    }

    return {
      version: 1,
      type: "unknown",
      answer: textAnswer.trim(),
      rawQuestion: question.raw,
    };
  }, [dropdownSelections, orderItems, question, selectedOption, textAnswer]);

  const handleSubmit = useCallback(
    (auto?: boolean) => {
      if (isSubmitted || isSubmitting) return;
      const payload = buildSubmission();
      if (auto) {
        onSubmit({ ...payload, auto: true }, { auto: true });
      } else {
        onSubmit(payload);
      }
    },
    [buildSubmission, isSubmitting, isSubmitted, onSubmit]
  );

  const handleTimeUp = useCallback(() => {
    if (!isAnswerPhase) return;
    const payload = buildSubmission();
    onTimeUp({ ...payload, auto: true });
  }, [buildSubmission, isAnswerPhase, onTimeUp]);

  const answerHelperText = useMemo(() => {
    if (!isAnswerPhase) return "Get ready — the answer box will open soon.";
    if (isSubmitted) return "Answer submitted! Waiting for everyone else.";
    switch (question.kind) {
      case "plain":
      case "unknown":
        return textAnswer.trim() ? "Looks great — submit when you're ready." : "Enter your answer above";
      case "mcq":
        return selectedOption !== null ? "Tap submit to lock in your choice." : "Pick an option to continue.";
      case "order":
        return "Arrange the items in the correct order, then submit.";
      case "dropdown":
        return dropdownSelections.every((idx) => idx >= 0)
          ? "All prompts matched — submit when you're ready."
          : "Choose the best option for each prompt.";
      default:
        return "Enter your answer above";
    }
  }, [dropdownSelections, isAnswerPhase, isSubmitted, question.kind, selectedOption, textAnswer]);

  const isSubmitDisabled = useMemo(() => {
    if (isSubmitting || isSubmitted) return true;
    return false;
  }, [isSubmitting, isSubmitted]);

  return (
    <div className="w-full max-w-4xl space-y-8">
      <header className="flex flex-col md:flex-row items-center justify-between bg-white border-4 border-black rounded-lg shadow-[8px_8px_0px_#000] px-6 py-5 gap-4">
        <div className="text-center md:text-left">
          <div className="text-sm uppercase tracking-[0.35em] text-gray-600">Hi {playerName}!</div>
          <div className="text-2xl md:text-3xl font-black uppercase tracking-widest text-gray-900">
            {isAnswerPhase ? "Answer the question" : "Get ready"}
          </div>
          <div className="mt-1 text-xs uppercase tracking-[0.4em] text-gray-500">
            Question {Math.min(Math.max(questionNumber, 1), Math.max(questionTotal, 1))} / {Math.max(questionTotal, 1)}
          </div>
        </div>
        <div className="bg-yellow-400 border-4 border-black rounded-lg px-5 py-3 shadow-[6px_6px_0px_rgba(0,0,0,0.9)] flex items-center gap-3">
          <span role="img" aria-hidden className="text-2xl">
            ⏰
          </span>
          <div className="flex flex-col text-right leading-snug">
            <Timer
              duration={timerSeconds}
              onTimeUp={handleTimeUp}
              className="text-black font-black uppercase tracking-widest text-lg"
              render={(timeLeft) => (
                <span className="text-black font-black text-lg">
                  {formatClock(timeLeft)}
                </span>
              )}
            />
            <span className="text-xs uppercase tracking-[0.35em] text-black">
              Remaining
            </span>
          </div>
        </div>
      </header>

      <section className="bg-white border-4 border-black rounded-lg shadow-[10px_10px_0px_rgba(0,0,0,0.9)] px-6 py-6">
        <div className="text-center">
          <h2 className="text-xl font-black uppercase tracking-widest text-white bg-black inline-block px-6 py-3 border-4 border-black shadow-[4px_4px_0px_rgba(0,0,0,0.9)]">
            {question.kind === "plain"
              ? question.title ?? "Question"
              : question.kind === "order"
              ? "Arrange Carefully"
              : question.kind === "mcq"
              ? "Choose Wisely"
              : question.kind === "dropdown"
              ? "Match the Prompts"
              : "Challenge Time"}
          </h2>
        </div>
        <div className="mt-6 space-y-4 text-lg text-gray-900 leading-relaxed whitespace-pre-wrap">
          {question.kind === "plain" && (
            <>
              {question.scenario && (
                <div className="bg-blue-50 border-2 border-black rounded-md px-4 py-3 shadow-[4px_4px_0px_rgba(0,0,0,0.75)]">
                  {question.scenario}
                </div>
              )}
              {question.questionText && <p>{question.questionText}</p>}
              {!question.questionText && !question.scenario && <p>{question.prompt}</p>}
            </>
          )}
          {question.kind === "mcq" && <p>{question.prompt}</p>}
          {question.kind === "order" && <p>{question.instruction}</p>}
          {question.kind === "dropdown" && <p>{question.instruction}</p>}
          {question.kind === "unknown" && <p>{question.prompt}</p>}
        </div>
      </section>

  {/* Answer Panel */}
      <section className="bg-white border-4 border-black rounded-lg shadow-[12px_12px_0px_rgba(0,0,0,0.9)] px-6 py-6 space-y-4">
        <div className="inline-block bg-yellow-200 border-2 border-black px-4 py-1 text-sm font-black uppercase tracking-[0.2em] text-gray-900 shadow-[3px_3px_0px_rgba(0,0,0,0.8)]">
          Your answer
        </div>

        {question.kind === "plain" || question.kind === "unknown" ? (
          <textarea
            value={textAnswer}
            onChange={(e) => setTextAnswer(e.target.value)}
            disabled={isSubmitted}
            placeholder="Type your answer here..."
            className="w-full min-h-[160px] border-4 border-black rounded-lg bg-gray-50 px-4 py-3 text-gray-800 focus:outline-none focus:ring-4 focus:ring-yellow-300 shadow-[6px_6px_0px_rgba(0,0,0,0.75)] disabled:bg-gray-200 disabled:shadow-none"
          />
        ) : null}

        {question.kind === "mcq" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {question.options.map((option, index) => {
              const isSelected = selectedOption === index;
              return (
                <button
                  key={index}
                  type="button"
                  disabled={!isAnswerPhase || isSubmitted}
                  onClick={() => setSelectedOption(index)}
                  className={`text-left border-4 border-black rounded-lg px-4 py-3 shadow-[5px_5px_0px_rgba(0,0,0,0.75)] transition-transform ${
                    isSelected
                      ? "bg-green-300 text-gray-900 translate-x-1 translate-y-1"
                      : "bg-white hover:-translate-y-1 hover:-translate-x-1 disabled:bg-gray-200"
                  }`}
                >
                  <span className="font-black text-sm uppercase tracking-widest mr-3">
                    {String.fromCharCode(65 + index)}.
                  </span>
                  {option}
                </button>
              );
            })}
          </div>
        ) : null}

        {question.kind === "order" ? (
          <div className="space-y-3">
            {orderItems.map((item, index) => (
              <div
                key={item.id}
                className="flex items-center gap-3 bg-blue-50 border-2 border-black rounded-md px-4 py-3 shadow-[4px_4px_0px_rgba(0,0,0,0.75)]"
              >
                <div className="flex-1 font-medium text-gray-900">{item.text}</div>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={!isAnswerPhase || isSubmitted || index === 0}
                    onClick={() => moveOrderItem(index, -1)}
                    className="w-8 h-8 border-2 border-black bg-white rounded-md flex items-center justify-center hover:bg-yellow-200 disabled:bg-gray-200 disabled:shadow-none shadow-[2px_2px_0px_rgba(0,0,0,0.65)]"
                    aria-label="Move up"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={!isAnswerPhase || isSubmitted || index === orderItems.length - 1}
                    onClick={() => moveOrderItem(index, 1)}
                    className="w-8 h-8 border-2 border-black bg-white rounded-md flex items-center justify-center hover:bg-yellow-200 disabled:bg-gray-200 disabled:shadow-none shadow-[2px_2px_0px_rgba(0,0,0,0.65)]"
                    aria-label="Move down"
                  >
                    ↓
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {question.kind === "dropdown" ? (
          <div className="space-y-4">
            {question.pairs.map((pair, idx) => (
              <div
                key={`${pair.prompt}-${idx}`}
                className="border-2 border-black rounded-md bg-blue-50 px-4 py-3 shadow-[4px_4px_0px_rgba(0,0,0,0.75)]"
              >
                <div className="font-semibold text-gray-900 mb-2">{pair.prompt}</div>
                <select
                  value={dropdownSelections[idx] ?? -1}
                  disabled={!isAnswerPhase || isSubmitted}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setDropdownSelections((prev) => {
                      const copy = [...prev];
                      copy[idx] = Number.isFinite(value) ? value : -1;
                      return copy;
                    });
                  }}
                  className="w-full border-2 border-black rounded-md bg-white px-3 py-2 shadow-[3px_3px_0px_rgba(0,0,0,0.65)] focus:outline-none focus:ring-4 focus:ring-yellow-200 disabled:bg-gray-200 disabled:shadow-none"
                >
                  <option value={-1}>Select an option...</option>
                  {pair.options.map((opt, optionIndex) => (
                    <option key={optionIndex} value={optionIndex}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        ) : null}

        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="text-sm font-semibold uppercase tracking-widest text-gray-700 bg-gray-200 border-2 border-black px-4 py-2 rounded-md shadow-[3px_3px_0px_rgba(0,0,0,0.65)]">
            {answerHelperText}
          </div>
          <button
            type="button"
            disabled={isSubmitDisabled}
            onClick={() => handleSubmit(false)}
            className="inline-flex items-center gap-2 border-4 border-black rounded-lg px-6 py-3 font-black uppercase tracking-widest text-sm shadow-[6px_6px_0px_rgba(0,0,0,0.9)] transition-transform disabled:bg-gray-300 disabled:text-gray-600 disabled:shadow-none disabled:cursor-not-allowed bg-green-300 hover:-translate-y-1 hover:-translate-x-1 active:translate-y-0 active:translate-x-0"
          >
            <span role="img" aria-hidden>
              📨
            </span>
            Submit Answer
          </button>
        </div>
      </section>

      <footer className="text-center">
        <div className="inline-flex items-center gap-2 bg-white border-4 border-black rounded-lg px-5 py-3 shadow-[6px_6px_0px_rgba(0,0,0,0.85)] text-lg font-black uppercase tracking-widest text-gray-900">
          <span role="img" aria-hidden>
            💭
          </span>
          Take your time and think carefully
        </div>
      </footer>
    </div>
  );
}
