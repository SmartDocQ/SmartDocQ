import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { requestTutorLesson } from "../Services/ChatService";
import "./LiveTutor.css";

const clamp = (value, max) => Math.max(0, Math.min(max, Number(value) || 0));

function getShapeBounds(shapes) {
  return shapes.filter((s) => s.type === "rect" || s.type === "circle");
}

function fitTextLayout(shape, containers) {
  const text = String(shape.text || "").slice(0, 72);
  let x = clamp(shape.x, 800);
  const y = clamp(shape.y, 450);
  for (const c of containers) {
    if (c.type === "rect") {
      const rx = clamp(c.x, 800);
      const ry = clamp(c.y, 450);
      const rw = clamp(c.width, 420) || 120;
      const rh = clamp(c.height, 260) || 60;
      if (x >= rx && x <= rx + rw && y >= ry && y <= ry + rh) {
        const available = Math.max(40, rw - 24);
        const estWidth = text.length * 9.5;
        const fontSize = estWidth > available ? Math.max(10, Math.floor(15 * (available / estWidth))) : 15;
        x = rx + rw / 2;
        return { x, y, textAnchor: "middle", style: { fontSize: `${fontSize}px` } };
      }
    } else if (c.type === "circle") {
      const cx = clamp(c.x, 800);
      const cy = clamp(c.y, 450);
      const r = clamp(c.radius, 100) || 24;
      if (Math.hypot(x - cx, y - cy) <= r) {
        const available = Math.max(32, r * 1.65);
        const estWidth = text.length * 9.5;
        const fontSize = estWidth > available ? Math.max(9, Math.floor(15 * (available / estWidth))) : 15;
        return { x: cx, y, textAnchor: "middle", style: { fontSize: `${fontSize}px` } };
      }
    }
  }
  return { x, y };
}

function BoardShape({ shape, index, containers = [] }) {
  const x = clamp(shape.x, 800);
  const y = clamp(shape.y, 450);
  const common = { className: "tutor-ink", pathLength: 1, style: { animationDelay: `${Math.min(index * 0.08, 1)}s` } };
  switch (shape.type) {
    case "text": {
      const layout = fitTextLayout(shape, containers);
      return <text className="tutor-board-label" x={layout.x} y={layout.y} textAnchor={layout.textAnchor} style={layout.style} key={index}>{String(shape.text || "").slice(0, 72)}</text>;
    }
    case "line":
      return <line {...common} key={index} x1={x} y1={y} x2={clamp(shape.x2, 800)} y2={clamp(shape.y2, 450)} />;
    case "arrow": {
      const x2 = clamp(shape.x2, 800);
      const y2 = clamp(shape.y2, 450);
      const angle = Math.atan2(y2 - y, x2 - x);
      const size = 9;
      return <g key={index} className="tutor-arrow">
        <line {...common} x1={x} y1={y} x2={x2} y2={y2} />
        <path {...common} d={`M ${x2 - size * Math.cos(angle - Math.PI / 6)} ${y2 - size * Math.sin(angle - Math.PI / 6)} L ${x2} ${y2} L ${x2 - size * Math.cos(angle + Math.PI / 6)} ${y2 - size * Math.sin(angle + Math.PI / 6)}`} />
      </g>;
    }
    case "circle":
      return <circle {...common} key={index} cx={x} cy={y} r={clamp(shape.radius, 100) || 24} />;
    case "rect":
      return <rect {...common} key={index} x={x} y={y} width={clamp(shape.width, 420) || 120} height={clamp(shape.height, 260) || 60} rx="8" />;
    case "path": {
      const points = Array.isArray(shape.points) ? shape.points.slice(0, 24) : [];
      if (points.length < 2) return null;
      const d = points.map((point, i) => `${i ? "L" : "M"} ${clamp(point[0], 800)} ${clamp(point[1], 450)}`).join(" ");
      return <path {...common} key={index} d={d} />;
    }
    default:
      return null;
  }
}

export default function LiveTutor({ documentId, documentName, onClose }) {
  const [lesson, setLesson] = useState(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);
  const advanceTimerRef = useRef(null);
  const voiceEnabledRef = useRef(voiceEnabled);
  const stepStartAtRef = useRef(0);
  const speechCancelledRef = useRef(false);
  const SpeechRecognition = typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);

  const loadLesson = useCallback(async (nextQuestion = "") => {
    setLoading(true);
    setError("");
    setPlaying(false);
    setListening(false);
    window.speechSynthesis?.cancel();
    try {
      const result = await requestTutorLesson(documentId, nextQuestion);
      if (!result.lesson?.steps?.length) throw new Error("The tutor returned an empty lesson. Please try again.");
      setLesson(result.lesson);
      setStepIndex(0);
      setPlaying(true);
      setQuestion("");
    } catch (err) {
      setError(err.message || "The tutor could not start. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    loadLesson();
    return () => {
      window.speechSynthesis?.cancel();
      recognitionRef.current?.stop?.();
      window.clearTimeout(advanceTimerRef.current);
    };
  }, [loadLesson]);

  const currentStep = lesson?.steps?.[stepIndex];
  const drawings = useMemo(() => currentStep?.drawings || [], [currentStep]);
  const visibleDrawings = useMemo(
    () => (currentStep?.drawings || []).map((shape, drawingIndex) => ({ shape, key: `${stepIndex}-${drawingIndex}` })),
    [currentStep, stepIndex]
  );

  const advanceFromStep = useCallback(() => {
    if (!lesson?.steps?.length) return;
    if (stepIndex < lesson.steps.length - 1) {
      setStepIndex((value) => value + 1);
    } else {
      setPlaying(false);
    }
  }, [lesson, stepIndex]);

  const speakNarration = useCallback((text, onDone) => {
    if (!("speechSynthesis" in window)) return false;
    speechCancelledRef.current = false;
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const femaleVoice =
      voices.find((v) => /zira|samantha|victoria|karen|aria|jenny|natasha|susan|female/i.test(v.name) && /en/i.test(v.lang)) ||
      voices.find((v) => /google us english|natural/i.test(v.name) && /en/i.test(v.lang)) ||
      voices.find((v) => /en/i.test(v.lang));
    if (femaleVoice) utterance.voice = femaleVoice;
    utterance.pitch = 1.08;
    utterance.rate = 0.96;
    utterance.onend = () => {
      if (speechCancelledRef.current) return;
      advanceTimerRef.current = window.setTimeout(() => {
        if (!speechCancelledRef.current) onDone();
      }, 550);
    };
    utterance.onerror = (event) => {
      if (speechCancelledRef.current || event?.error === "canceled" || event?.error === "interrupted") return;
      setPlaying(false);
    };
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    return true;
  }, []);

  useEffect(() => {
    if (!playing || !currentStep || loading) return undefined;
    stepStartAtRef.current = Date.now();
    const stepDurationMs = Math.max(3200, currentStep.narration.length * 48);

    if (!voiceEnabledRef.current || !("speechSynthesis" in window)) {
      advanceTimerRef.current = window.setTimeout(advanceFromStep, stepDurationMs);
      return () => {
        window.clearTimeout(advanceTimerRef.current);
      };
    }

    speakNarration(currentStep.narration, advanceFromStep);
    return () => {
      speechCancelledRef.current = true;
      window.clearTimeout(advanceTimerRef.current);
      window.speechSynthesis.cancel();
    };
  }, [advanceFromStep, currentStep, lesson, loading, playing, speakNarration, stepIndex]);

  const toggleVoice = () => {
    const next = !voiceEnabledRef.current;
    voiceEnabledRef.current = next;
    setVoiceEnabled(next);

    if (!playing || !currentStep || loading) return;

    const elapsed = Math.max(0, Date.now() - stepStartAtRef.current);
    const stepDurationMs = Math.max(3200, currentStep.narration.length * 48);
    window.clearTimeout(advanceTimerRef.current);

    if (!next) {
      speechCancelledRef.current = true;
      window.speechSynthesis?.cancel();
      const remaining = Math.max(400, stepDurationMs - elapsed);
      advanceTimerRef.current = window.setTimeout(advanceFromStep, remaining);
      return;
    }

    const text = currentStep.narration || "";
    const progress = Math.min(0.85, elapsed / stepDurationMs);
    const rawIdx = Math.floor(text.length * progress);
    const wordBoundary = rawIdx > 0 ? text.indexOf(" ", rawIdx) : 0;
    const spokenSlice = wordBoundary > 0 ? text.slice(wordBoundary + 1) : text;
    if (!speakNarration(spokenSlice || text, advanceFromStep)) {
      const remaining = Math.max(400, stepDurationMs - elapsed);
      advanceTimerRef.current = window.setTimeout(advanceFromStep, remaining);
    }
  };

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const submitQuestion = (event) => {
    event.preventDefault();
    if (question.trim() && !loading) loadLesson(question.trim());
  };

  const togglePlayback = () => {
    if (playing) {
      window.speechSynthesis?.cancel();
      setPlaying(false);
      return;
    }
    if (lesson) {
      if (stepIndex >= lesson.steps.length - 1) setStepIndex(0);
      setPlaying(true);
    }
  };

  const handleReplay = () => {
    if (!lesson || loading) return;
    window.speechSynthesis?.cancel();
    setStepIndex(0);
    setPlaying(true);
  };

  const startVoiceQuestion = () => {
    if (!SpeechRecognition || loading) return;
    window.speechSynthesis?.cancel();
    setPlaying(false);
    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.lang = navigator.language || "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuestion(transcript);
        loadLesson(transcript);
      }
    };
    recognition.onerror = () => setError("Could not hear that. You can type your question instead.");
    recognition.onend = () => setListening(false);
    setError("");
    setListening(true);
    try {
      recognition.start();
    } catch (_) {
      setListening(false);
      setError("Microphone could not start. You can type your question instead.");
    }
  };

  return createPortal(
    <div className="tutor-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="tutor-dialog" role="dialog" aria-modal="true" aria-labelledby="tutor-title">
        <header className="tutor-header">
          <div>
            <div className="tutor-eyebrow">SMARTDOCQ · LIVE TUTOR</div>
            <h2 id="tutor-title">{lesson?.title || "Let’s learn together"}</h2>
            <p>{documentName || "Your document"}</p>
          </div>
          <button className="tutor-close" type="button" onClick={onClose} aria-label="Close tutor">×</button>
        </header>

        <div className="tutor-board-wrap">
          <svg className="tutor-board" viewBox="0 0 800 450" role="img" aria-label="Animated tutor whiteboard">
            <defs>
              <pattern id="tutor-dots" width="24" height="24" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1" fill="rgba(241, 240, 235, 0.14)" />
              </pattern>
            </defs>
            <rect width="800" height="450" fill="url(#tutor-dots)" />
            {visibleDrawings.map(({ shape, key }, index) => <BoardShape key={key} shape={shape} index={index} containers={getShapeBounds(drawings)} />)}
            {loading && <text className="tutor-loading-text" x="400" y="230" textAnchor="middle">Preparing your lesson…</text>}
            {!loading && !drawings.length && currentStep && <text className="tutor-loading-text" x="400" y="230" textAnchor="middle">Listen to the explanation</text>}
          </svg>
        </div>

        <div className="tutor-caption" aria-live="polite">
          <span className={`tutor-speaking-dot${playing ? " is-speaking" : ""}`} />
          <p>{error || currentStep?.narration || (loading ? "Finding the right ideas in your document…" : "Ask a question to keep learning.")}</p>
        </div>

        <div className="tutor-controls">
          <div className="tutor-playback-controls">
            <button
              type="button"
              className="tutor-control-button tutor-replay-btn"
              onClick={handleReplay}
              disabled={loading || !lesson}
              aria-label="Replay lesson"
              title="Replay lesson"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="1 4 1 10 7 10" />
                <path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10" />
              </svg>
            </button>
            <button
              type="button"
              className="tutor-control-button tutor-primary tutor-play-btn"
              onClick={togglePlayback}
              disabled={loading || !lesson}
              aria-label={playing ? "Pause" : "Resume"}
              title={playing ? "Pause" : "Resume"}
            >
              <span className="tutor-btn-icon" aria-hidden="true">
                {playing ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <rect x="6" y="4" width="4" height="16" rx="1" />
                    <rect x="14" y="4" width="4" height="16" rx="1" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="6 4 20 12 6 20 6 4" />
                  </svg>
                )}
              </span>
              <span className="tutor-btn-label">
                {playing ? "Pause" : stepIndex >= (lesson?.steps.length || 0) - 1 ? "Replay" : "Continue"}
              </span>
            </button>
            <button
              type="button"
              className="tutor-control-button tutor-voice-btn"
              onClick={toggleVoice}
              aria-label={voiceEnabled ? "Voice on, tap to mute" : "Voice off, tap to unmute"}
              title={voiceEnabled ? "Voice on" : "Voice off"}
            >
              <span className="tutor-btn-icon" aria-hidden="true">
                {voiceEnabled ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <line x1="23" y1="9" x2="17" y2="15" />
                    <line x1="17" y1="9" x2="23" y2="15" />
                  </svg>
                )}
              </span>
              <span className="tutor-btn-label">{voiceEnabled ? "Voice on" : "Voice off"}</span>
            </button>
            <span className="tutor-step-count">{lesson ? `${Math.min(stepIndex + 1, lesson.steps.length)} / ${lesson.steps.length}` : "—"}</span>
          </div>
          <form className="tutor-ask-form" onSubmit={submitQuestion}>
            <input
              value={question}
              onChange={(event) => setQuestion(event.target.value.slice(0, 500))}
              placeholder="Ask about this document…"
              maxLength={500}
              aria-label="Ask the tutor a question"
            />
            {SpeechRecognition && (
              <button
                className="tutor-mic-button"
                type="button"
                onClick={startVoiceQuestion}
                disabled={loading || listening}
                aria-label={listening ? "Listening" : "Ask by voice"}
                title="Ask by voice using your browser"
              >
                <span className="tutor-btn-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                    <line x1="12" y1="19" x2="12" y2="23" />
                    <line x1="8" y1="23" x2="16" y2="23" />
                  </svg>
                </span>
                <span className="tutor-btn-label">{listening ? "Listening…" : "Mic"}</span>
              </button>
            )}
            <button type="submit" disabled={loading || !question.trim()}>{loading ? "Thinking…" : "Ask"}</button>
          </form>
        </div>
        <p className="tutor-footnote">Explanations are grounded in your document. Speech and microphone support depend on your browser and device.</p>
      </section>
    </div>,
    document.body
  );
}
