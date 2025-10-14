/**
 * StudentGamePage
 * ---------------------------------------------------------------------------
 * Handles websocket-driven game flow for the student client. The backend sends
 * the following payloads via Socket.IO:
 *  - "PM_QN"   : { time, qn }   -> show the question in a reading phase
 *  - "PM_SUBM" : "<number>"     -> open the answering UI for the provided time
 *  - "PM_RESP" : JSON array     -> (optional) AI feedback/results
 *
 * This component reacts to those payloads, renders the correct student-facing
 * screen, and forwards the student's submission back to the backend using the
 * same "PM_SUBM" message type (body encoded as JSON).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { getSocketObject } from "@/lib/SocketObject";
import type { WebsocketPayload } from "@/lib/WebsocketPayload";
import { WebsocketPayload as PayloadEncoder } from "@/lib/WebsocketPayload";

import StudentQuestionPage from "./StudentQuestionPage";

type Stage = "WAITING" | "READING" | "ANSWER" | "RESULTS" | "SUBMITTED";

export type NormalizedQuestion =
  | {
      kind: "plain";
      prompt: string;
      title?: string;
      scenario?: string;
      questionText?: string;
      raw: unknown;
    }
  | {
      kind: "mcq";
      prompt: string;
      options: string[];
      raw: unknown;
    }
  | {
      kind: "order";
      prompt: string;
      instruction: string;
      items: Array<{ id: number; text: string }>;
      raw: unknown;
    }
  | {
      kind: "dropdown";
      prompt: string;
      instruction: string;
      pairs: Array<{ prompt: string; options: string[] }>;
      raw: unknown;
    }
  | {
      kind: "unknown";
      prompt: string;
      raw: unknown;
    };

export type StudentSubmissionPayload = {
  version: 1;
  type: NormalizedQuestion["kind"];
  answer: unknown;
  rawQuestion: unknown;
  auto?: boolean;
};

type PlayerResult = { name: string; body: string };

function parseJson<T>(input: string | null | undefined): T | undefined {
  if (!input) return undefined;
  try {
    return JSON.parse(input) as T;
  } catch (error) {
    console.error('[Student] Failed to parse JSON', error);
    return undefined;
  }
}

function coerceNumber(val: unknown): number | null {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function normaliseQuestion(raw: unknown): NormalizedQuestion {
  if (!raw) {
    return {
      kind: "unknown",
      prompt: "The tutor has not provided a question yet.",
      raw,
    };
  }

  // Some payloads may wrap data -> { type, data }
  const candidate =
    typeof raw === "object" && raw !== null && "data" in (raw as Record<string, unknown>)
      ? (raw as Record<string, unknown>).data
      : raw;

  const resolved = candidate ?? raw;

  if (typeof resolved === "string") {
    return {
      kind: "plain",
      prompt: resolved,
      questionText: resolved,
      raw,
    };
  }

  if (typeof resolved !== "object" || resolved === null) {
    return {
      kind: "unknown",
      prompt: String(resolved),
      raw,
    };
  }

  const asObj = resolved as Record<string, unknown>;
  const type = (asObj.type ?? asObj.qType ?? asObj.kind) as string | undefined;
  const payload = (asObj.data ?? asObj.payload ?? asObj) as Record<string, unknown>;

  switch ((type ?? "").toLowerCase()) {
    case "plain":
    case "free":
    case "free_response":
    case "long_answer": {
      const title = typeof payload.title === "string" ? payload.title : undefined;
      const scenario = typeof payload.scenario === "string" ? payload.scenario : undefined;
      const questionText =
        typeof payload.questionText === "string"
          ? payload.questionText
          : typeof payload.question === "string"
          ? payload.question
          : undefined;
      const promptParts = [title, scenario, questionText].filter(Boolean);
      return {
        kind: "plain",
        prompt: promptParts.join("\n\n") || "Answer the question shown by your tutor.",
        title,
        scenario,
        questionText,
        raw,
      };
    }
    case "mcq": {
      const prompt =
        typeof payload.question === "string"
          ? payload.question
          : typeof payload.prompt === "string"
          ? payload.prompt
          : "Select the most appropriate option.";
      const options = Array.isArray(payload.options)
        ? payload.options.map((opt) => String(opt ?? "")).filter(Boolean)
        : [];
      return {
        kind: "mcq",
        prompt,
        options,
        raw,
      };
    }
    case "order":
    case "ranking": {
      const instruction =
        typeof payload.instruction === "string"
          ? payload.instruction
          : "Re-order the following items.";
      const items = Array.isArray(payload.options)
        ? payload.options.map((text, idx) => ({ id: idx, text: String(text ?? "") }))
        : [];
      return {
        kind: "order",
        prompt: instruction,
        instruction,
        items,
        raw,
      };
    }
    case "dropdown": {
      const instruction =
        typeof payload.instruction === "string"
          ? payload.instruction
          : "Match each prompt with the correct option.";
      const pairs: Array<{ prompt: string; options: string[] }> = Array.isArray(payload.pairs)
        ? (payload.pairs as unknown[]).map((pair) => {
            const obj = pair as Record<string, unknown>;
            const prompt = String(obj.prompt ?? obj.question ?? "Prompt");
            const options = Array.isArray(obj.options)
              ? obj.options.map((o) => String(o ?? "")).filter(Boolean)
              : [];
            return { prompt, options };
          })
        : [];
      return {
        kind: "dropdown",
        prompt: instruction,
        instruction,
        pairs,
        raw,
      };
    }
    default: {
      const fallbackQuestion =
        typeof payload.prompt === "string"
          ? payload.prompt
          : typeof payload.questionText === "string"
          ? payload.questionText
          : typeof payload.question === "string"
          ? payload.question
          : undefined;
      return {
        kind: "unknown",
        prompt: fallbackQuestion ?? "The tutor has shared a question.",
        raw,
      };
    }
  }
}

export default function StudentGamePage() {
  const { pin = "" } = useParams();
  const PIN = useMemo(() => pin.toUpperCase(), [pin]);
  const navigate = useNavigate();
  const location = useLocation();
  const initialPayloadHandledRef = useRef(false);

  const socketRef = useRef(getSocketObject());
  const readingTimeoutRef = useRef<number | null>(null);
  const answerDurationRef = useRef<number>(60);
  const reviewNavigatedRef = useRef(false);

  const [stage, setStage] = useState<Stage>("WAITING");
  const [question, setQuestion] = useState<NormalizedQuestion | null>(null);
  const [readingSeconds, setReadingSeconds] = useState<number>(0);
  const [answerSeconds, setAnswerSeconds] = useState<number>(0);
  const [readingTimerKey, setReadingTimerKey] = useState<number>(0);
  const [answerTimerKey, setAnswerTimerKey] = useState<number>(0);
  const [submissionState, setSubmissionState] = useState<"idle" | "submitting" | "submitted">(
    "idle"
  );
  const [results, setResults] = useState<PlayerResult[]>([]);
  const [latestSubmission, setLatestSubmission] = useState<StudentSubmissionPayload | null>(null);
  const [questionMeta, setQuestionMeta] = useState<{
    index: number;
    total: number;
    sourceId?: string;
  } | null>(null);

  const playerName = useMemo(
    () => sessionStorage.getItem("student_name") || "Player",
    []
  );

  useEffect(() => {
    const storedPin = sessionStorage.getItem("student_pin") || "";
    if (!storedPin || storedPin.toUpperCase() !== PIN) {
      navigate("/student", { replace: true });
    }
  }, [PIN, navigate]);

  const startAnswerPhase = useCallback((answerTime: number, issuedAt?: number) => {
    if (readingTimeoutRef.current !== null) {
      clearTimeout(readingTimeoutRef.current);
      readingTimeoutRef.current = null;
    }
    const nowSeconds = Date.now() / 1000;
    const reference =
      typeof issuedAt === "number" && Number.isFinite(issuedAt) ? issuedAt : nowSeconds;
    const duration = Number.isFinite(answerTime) ? Number(answerTime) : answerDurationRef.current;
    const safe = Math.max(0, Math.ceil(duration - (nowSeconds - reference)));
    setReadingSeconds(0);
    setAnswerSeconds(safe);
    setAnswerTimerKey(Date.now());
    setSubmissionState("idle");
    setLatestSubmission(null);
    setStage("ANSWER");
  }, []);

  const beginFromPayload = useCallback(
    (data: any) => {
      if (!data) return false;
      const questionCandidate =
        data.question ??
        data.qn ??
        data.payload ??
        data.data ??
        data.prompt ??
        null;
      if (!questionCandidate) {
        return false;
      }

      let wrapper = questionCandidate;
      if (
        typeof wrapper === "object" &&
        wrapper !== null &&
        !("type" in (wrapper as Record<string, unknown>) && "data" in (wrapper as Record<string, unknown>))
      ) {
        wrapper = {
          type:
            (data.question && data.question.type) ??
            data.type ??
            "plain",
          data: questionCandidate,
        };
      }

      const normalised = normaliseQuestion(wrapper);
      const rawMeta =
        data.questionMeta ??
        data.meta ??
        {};
      const indexCandidate =
        Number(rawMeta?.index) ??
        Number(data.questionIndex) ??
        Number(data.index) ??
        1;
      const totalCandidate =
        Number(rawMeta?.total) ??
        Number(data.questionTotal) ??
        Number(data.total) ??
        1;
      const safeIndex = Number.isFinite(indexCandidate) && indexCandidate > 0 ? indexCandidate : 1;
      const safeTotal = Number.isFinite(totalCandidate) && totalCandidate > 0 ? totalCandidate : 1;
      setQuestionMeta({
        index: safeIndex,
        total: safeTotal,
        sourceId:
          typeof rawMeta?.sourceId === "string"
            ? rawMeta.sourceId
            : typeof data.sourceId === "string"
            ? data.sourceId
            : undefined,
      });
      const reading =
        coerceNumber(data.readingTime) ??
        coerceNumber(data.time) ??
        coerceNumber(data.displayTime) ??
        0;
      const answering =
        coerceNumber(data.answeringTime) ??
        coerceNumber(data.duration) ??
        coerceNumber(data.answerTime) ??
        60;
      answerDurationRef.current = Math.max(Number(answering ?? 0), 0);
      const issuedAt =
        coerceNumber(data.issuedAt) ??
        coerceNumber((data as Record<string, unknown>).answerIssuedAt);

      setQuestion(normalised);
      setResults([]);
      setLatestSubmission(null);
      setSubmissionState("idle");

      if (readingTimeoutRef.current !== null) {
        clearTimeout(readingTimeoutRef.current);
        readingTimeoutRef.current = null;
      }

      if ((reading ?? 0) > 0) {
        const safeReading = Math.max(Number(reading ?? 0), 0);
        setReadingSeconds(safeReading);
        setReadingTimerKey(Date.now());
        setStage("READING");
      } else {
        startAnswerPhase(answering ?? 0, issuedAt ?? undefined);
      }
      return true;
    },
    [startAnswerPhase]
  );

  useEffect(() => {
    const payload =
      ((location.state as { initialPayload?: unknown } | null)?.initialPayload) ?? null;
    if (!payload || initialPayloadHandledRef.current) {
      return;
    }

    if (beginFromPayload(payload)) {
      initialPayloadHandledRef.current = true;
      navigate(
        { pathname: location.pathname, search: location.search },
        { replace: true, state: null }
      );
    }
  }, [location.state, location.pathname, location.search, beginFromPayload, navigate]);

  useEffect(() => {
    const socket = socketRef.current;

    function onSocketMessage(payload: WebsocketPayload) {
      if (payload.type === "PM_QN") {
        const body = parseJson<Record<string, unknown>>(payload.body) ?? {};
        if (beginFromPayload(body)) {
          return;
        }
      }

      if (payload.type === "PM_SUBM") {
        const body = parseJson<Record<string, unknown>>(payload.body) ?? {};
        const answerDuration =
          coerceNumber(body.answeringTime) ??
          coerceNumber(body.duration) ??
          answerDurationRef.current;
        const issuedAt = coerceNumber(body.issuedAt);
        startAnswerPhase(answerDuration, issuedAt ?? undefined);
        return;
      }

      if (payload.type === "PM_RESP") {
        const body = parseJson<PlayerResult[]>(payload.body) ?? [];
        if (readingTimeoutRef.current !== null) {
          clearTimeout(readingTimeoutRef.current);
          readingTimeoutRef.current = null;
        }
        setResults(body);
        setStage("RESULTS");
        if (!reviewNavigatedRef.current) {
          reviewNavigatedRef.current = true;
          navigate(`/student/${PIN}/review`, { replace: true });
        }
        return;
      }

      if (payload.type === "PM_REVIEW") {
        navigate(`/student/${PIN}/review`, { replace: true });
        return;
      }

      if (payload.type === "PM_LEADERBOARD") {
        navigate(`/student/${PIN}/leaderboard`, { replace: true });
        return;
      }
    }

    socket.on("message", onSocketMessage);

    return () => {
      socket.off("message", onSocketMessage);
    };
  }, [beginFromPayload, startAnswerPhase, navigate, PIN]);

  useEffect(() => {
    return () => {
      if (readingTimeoutRef.current !== null) {
        clearTimeout(readingTimeoutRef.current);
        readingTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (stage === "RESULTS") {
      if (!reviewNavigatedRef.current) {
        reviewNavigatedRef.current = true;
        navigate(`/student/${PIN}/review`, { replace: true });
      }
    } else {
      reviewNavigatedRef.current = false;
    }
  }, [stage, PIN, navigate]);

  const handleSubmission = useCallback(
    (submission: StudentSubmissionPayload, meta?: { auto?: boolean }) => {
      if (submissionState === "submitted") return;
      const socket = socketRef.current;
      setSubmissionState("submitting");
      const metaInfo = {
        questionIndex: questionMeta?.index ?? 1,
        questionTotal: questionMeta?.total ?? 1,
        questionSourceId: questionMeta?.sourceId,
      };
      const payloadBody = {
        ...submission,
        auto: submission.auto ?? meta?.auto ?? false,
        meta: metaInfo,
        questionRaw: question?.raw ?? null,
      };
      const payload = new PayloadEncoder(
        "PM_SUBM",
        JSON.stringify(payloadBody)
      );
      try {
        socket.send(payload);
      } catch (error) {
        console.error("[Student] Failed to send submission", error);
        setSubmissionState("idle");
        return;
      }
      setSubmissionState("submitted");
      setLatestSubmission({ ...submission, auto: submission.auto ?? meta?.auto });
      setStage("SUBMITTED");
    },
    [question, questionMeta, submissionState]
  );

  const handleAnswerTimeout = useCallback(
    (submission: StudentSubmissionPayload) => {
      if (submissionState === "submitted") return;
      handleSubmission({ ...submission, auto: true }, { auto: true });
    },
    [handleSubmission, submissionState]
  );

  let content: React.ReactNode = null;

  if (stage === "WAITING") {
    content = (
      <div className="text-center space-y-4">
        <h1 className="text-3xl font-black uppercase tracking-widest text-blue-900">
          Waiting for your tutor
        </h1>
        <p className="text-lg text-blue-900/80 max-w-xl mx-auto">
          Stay ready! The game will begin as soon as your tutor starts the first round.
        </p>
      </div>
    );
  } else if (stage === "READING" && question) {
    content = (
      <StudentQuestionPage
        key={`read-${readingTimerKey}`}
        stage="QUESTION"
        playerName={playerName}
        question={question}
        timerSeconds={readingSeconds}
        questionNumber={questionMeta?.index ?? 1}
        questionTotal={questionMeta?.total ?? 1}
        onSubmit={handleSubmission}
        onTimeUp={handleAnswerTimeout}
        isSubmitted={submissionState === "submitted"}
        isSubmitting={submissionState === "submitting"}
      />
    );
  } else if (stage === "ANSWER" && question) {
    content = (
      <StudentQuestionPage
        key={`answer-${answerTimerKey}`}
        stage="ANSWER"
        playerName={playerName}
        question={question}
        timerSeconds={answerSeconds}
        questionNumber={questionMeta?.index ?? 1}
        questionTotal={questionMeta?.total ?? 1}
        onSubmit={handleSubmission}
        onTimeUp={handleAnswerTimeout}
        isSubmitted={submissionState === "submitted"}
        isSubmitting={submissionState === "submitting"}
      />
    );
  } else if (stage === "RESULTS") {
    content = (
      <div className="w-full max-w-3xl space-y-6 text-center">
        <div className="bg-white border-4 border-black shadow-[10px_10px_0px_rgba(0,0,0,0.9)] rounded-lg px-10 py-8">
          <h2 className="text-3xl font-black uppercase tracking-widest text-blue-900">
            Results are in!
          </h2>
          {results.length === 0 ? (
            <p className="mt-4 text-lg text-blue-900/80">
              Thanks for submitting! Await further instructions from your tutor.
            </p>
          ) : (
            <div className="mt-6 text-left space-y-4">
              {results.map((res, idx) => (
                <div
                  key={`${res.name}-${idx}`}
                  className="border-2 border-black rounded-lg bg-yellow-100 shadow-[4px_4px_0px_rgba(0,0,0,0.75)] p-4"
                >
                  <div className="font-bold uppercase tracking-widest text-sm text-blue-900">
                    {res.name}
                  </div>
                  <p className="mt-2 text-blue-900 whitespace-pre-wrap">{res.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
        {latestSubmission && (
          <div className="text-sm text-white/90">
            Your answer has been received{latestSubmission.auto ? " (auto-submitted)" : ""}.
          </div>
        )}
      </div>
    );
  } else if (stage === "SUBMITTED") {
    const answerPreview = formatSubmissionAnswer(latestSubmission);
    content = (
      <div className="w-full max-w-3xl">
        <div className="bg-white border-4 border-black rounded-2xl shadow-[12px_12px_0px_rgba(0,0,0,0.9)] px-10 py-12 space-y-6 text-center">
          <div className="mx-auto flex items-center justify-center w-20 h-20 rounded-full border-4 border-black bg-green-200 shadow-[6px_6px_0px_rgba(0,0,0,0.85)]">
            <span className="text-3xl">✅</span>
          </div>
          <div className="text-4xl font-black uppercase tracking-widest text-gray-900">
            Answer Submitted!
          </div>
          <div className="border-4 border-black bg-green-200 text-green-900 font-bold uppercase tracking-[0.3em] text-sm px-6 py-3 shadow-[6px_6px_0px_rgba(0,0,0,0.85)]">
            Great work, {playerName}!
          </div>
          <div className="border-4 border-black rounded-lg bg-gray-100 px-6 py-5 shadow-[6px_6px_0px_rgba(0,0,0,0.85)] text-left">
            <div className="text-sm font-black uppercase tracking-[0.3em] text-gray-700">
              Your Answer:
            </div>
            <div className="mt-3 text-lg text-gray-900 whitespace-pre-wrap break-words">
              {answerPreview || "Submitted."}
            </div>
          </div>
          <div className="inline-flex items-center gap-2 border-4 border-black bg-yellow-300 px-6 py-3 rounded-lg font-black uppercase tracking-[0.35em] text-sm shadow-[6px_6px_0px_rgba(0,0,0,0.85)]">
            <span role="img" aria-hidden>
              ⏳
            </span>
            Waiting For Other Students...
          </div>
        </div>
      </div>
    );
  }

  const backgroundClass = stage === "SUBMITTED" ? "bg-[#2EE979]" : "bg-[#58A8FF]";
  return (
    <div className={`min-h-screen w-full ${backgroundClass} flex items-center justify-center px-4 py-10`}>
      {content}
    </div>
  );
}

function formatSubmissionAnswer(
  submission: StudentSubmissionPayload | null
): string {
  if (!submission) return "";
  const answer = submission.answer;
  switch (submission.type) {
    case "plain":
    case "unknown":
      return typeof answer === "string" ? answer : String(answer ?? "");
    case "mcq":
      if (answer && typeof answer === "object") {
        const opt = (answer as { option?: string; index?: number }).option;
        if (opt) return opt;
      }
      return "";
    case "order":
      if (answer && typeof answer === "object" && Array.isArray((answer as any).items)) {
        return (answer as any).items.join("\n");
      }
      return "";
    case "dropdown":
      if (Array.isArray(answer)) {
        return answer
          .map((entry: any) => {
            if (!entry) return "";
            const prompt = entry.prompt ?? "";
            const option = entry.option ?? "";
            return `${prompt}: ${option}`;
          })
          .filter(Boolean)
          .join("\n");
      }
      return "";
    default:
      return typeof answer === "string" ? answer : "";
  }
}
