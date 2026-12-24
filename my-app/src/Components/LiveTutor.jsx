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

  useEffect(() => {
    if (!playing || !currentStep || loading) return undefined;
    if (!voiceEnabled || !("speechSynthesis" in window)) {
      const timer = window.setTimeout(() => {
        if (stepIndex < lesson.steps.length - 1) setStepIndex((value) => value + 1);
        else setPlaying(false);
      }, Math.max(3200, currentStep.narration.length * 48));
      return () => window.clearTimeout(timer);
    }
    const utterance = new SpeechSynthesisUtterance(currentStep.narration);
    const voices = window.speechSynthesis.getVoices();
    const femaleVoice =
      voices.find((v) => /zira|samantha|victoria|karen|aria|jenny|natasha|susan|female/i.test(v.name) && /en/i.test(v.lang)) ||
      voices.find((v) => /google us english|natural/i.test(v.name) && /en/i.test(v.lang)) ||
      voices.find((v) => /en/i.test(v.lang));
    if (femaleVoice) utterance.voice = femaleVoice;
    utterance.pitch = 1.08;
    utterance.rate = 0.96;
    utterance.onend = () => {
      advanceTimerRef.current = window.setTimeout(() => {
        if (stepIndex < lesson.steps.length - 1) setStepIndex((value) => value + 1);
        else setPlaying(false);
      }, 550);
    };
    utterance.onerror = () => setPlaying(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    return () => {
      window.clearTimeout(advanceTimerRef.current);
      window.speechSynthesis.cancel();
    };
  }, [currentStep, lesson, loading, playing, stepIndex, voiceEnabled]);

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
            <button type="button" className="tutor-control-button tutor-primary" onClick={togglePlayback} disabled={loading || !lesson}>
              {playing ? "Pause" : stepIndex >= (lesson?.steps.length || 0) - 1 ? "Replay" : "Continue"}
            </button>
            <button type="button" className="tutor-control-button" onClick={() => setVoiceEnabled((value) => !value)}>
              {voiceEnabled ? "Voice on" : "Voice off"}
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
            {SpeechRecognition && <button className="tutor-mic-button" type="button" onClick={startVoiceQuestion} disabled={loading || listening} aria-label="Ask by voice" title="Ask by voice using your browser">{listening ? "Listening…" : "Mic"}</button>}
            <button type="submit" disabled={loading || !question.trim()}>{loading ? "Thinking…" : "Ask"}</button>
          </form>
        </div>
        <p className="tutor-footnote">Explanations are grounded in your document. Speech and microphone support depend on your browser and device.</p>
      </section>
    </div>,
    document.body
  );
}
