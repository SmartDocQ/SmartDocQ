import { useState } from 'react';
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import SimulationSection from "./SimulationSection";
import "./SimulationSection.css";

const MOBILE_STEPS = [
  {
    num: "1.",
    title: "Upload",
    desc: "Add a PDF, Word file, spreadsheet or text file."
  },
  {
    num: "2.",
    title: "Ask",
    desc: "Type your question in plain English."
  },
  {
    num: "3.",
    title: "Check",
    desc: "See the source behind the answer."
  }
];

const MORE_ROWS = [
  {
    title: "Instant summaries",
    desc: "Get the key points of a long document.",
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="6" y="4" width="20" height="24" rx="2" stroke="#F1F0EB" strokeWidth="1.4" />
        <line x1="10" y1="10" x2="22" y2="10" stroke="#7F9C93" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="10" y1="15" x2="22" y2="15" stroke="#F1F0EB" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.65" />
        <line x1="10" y1="19" x2="19" y2="19" stroke="#F1F0EB" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.65" />
        <line x1="10" y1="23" x2="16" y2="23" stroke="#F1F0EB" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.45" />
      </svg>
    )
  },
  {
    title: "Quizzes and flashcards",
    desc: "Practise with questions made from your files.",
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="5" y="9" width="17" height="18" rx="1.5" stroke="#F1F0EB" strokeWidth="1.3" strokeOpacity="0.55" />
        <rect x="10" y="5" width="17" height="18" rx="1.5" fill="#181A17" stroke="#F1F0EB" strokeWidth="1.4" />
        <line x1="14" y1="10" x2="23" y2="10" stroke="#7F9C93" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="14" y1="14" x2="22" y2="14" stroke="#F1F0EB" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.7" />
        <line x1="14" y1="18" x2="19" y2="18" stroke="#F1F0EB" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.7" />
      </svg>
    )
  },
  {
    title: "Spreadsheet editing",
    desc: "Change CSV and Excel files in your browser.",
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="4" y="6" width="24" height="20" rx="2" stroke="#F1F0EB" strokeWidth="1.4" />
        <line x1="4" y1="12" x2="28" y2="12" stroke="#F1F0EB" strokeWidth="1.2" />
        <line x1="4" y1="19" x2="28" y2="19" stroke="#F1F0EB" strokeWidth="1.2" strokeOpacity="0.6" />
        <line x1="13" y1="6" x2="13" y2="26" stroke="#F1F0EB" strokeWidth="1.2" />
        <rect x="13.8" y="12.8" width="13.4" height="5.4" fill="#7F9C93" fillOpacity="0.28" stroke="#7F9C93" strokeWidth="1.2" />
      </svg>
    )
  },
  {
    title: "Chat history",
    desc: "Pick up each document's chat where you left off.",
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path d="M5 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4 3.5V18H7a2 2 0 0 1-2-2V8Z" stroke="#F1F0EB" strokeWidth="1.4" strokeLinejoin="round" />
        <line x1="9" y1="10.5" x2="18" y2="10.5" stroke="#7F9C93" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="9" y1="14" x2="15" y2="14" stroke="#F1F0EB" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.65" />
        <path d="M23 13h2a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-1v3l-3.5-3H14a2 2 0 0 1-2-2v-1" stroke="#F1F0EB" strokeWidth="1.2" strokeOpacity="0.55" strokeLinejoin="round" />
      </svg>
    )
  },
  {
    title: "Sensitive data check",
    desc: "You're asked before files with personal details are processed.",
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path d="M16 4L6 8.5v7c0 6.1 4.2 10.9 10 12.5 5.8-1.6 10-6.4 10-12.5v-7L16 4Z" stroke="#F1F0EB" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M12 16l3 3 5.5-5.5" stroke="#7F9C93" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
];

function MobileHowItWorks() {
  return (
    <>
      <section id="feat" className="mobile-more-section" aria-labelledby="mobile-more-heading">
        <h2 id="mobile-more-heading" className="mobile-more-heading">
          More than answers
        </h2>

        <div className="mobile-more-rows">
          {MORE_ROWS.map((row) => (
            <div key={row.title} className="mobile-more-row">
              <div className="mobile-more-icon">{row.icon}</div>
              <div className="mobile-more-text">
                <h3 className="mobile-more-title">{row.title}</h3>
                <p className="mobile-more-desc">{row.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mobile-how-section" aria-labelledby="mobile-how-heading">
        <h2 id="mobile-how-heading" className="mobile-how-heading">
          How it works
        </h2>

        <ol className="mobile-how-steps">
          {MOBILE_STEPS.map((step) => (
            <li key={step.num} className="mobile-how-step">
              <span className="mobile-how-num" aria-hidden="true">{step.num}</span>
              <div className="mobile-how-body">
                <h3 className="mobile-how-title">{step.title}</h3>
                <p className="mobile-how-desc">{step.desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

/* ============================================================================
 * HOW IT WORKS SECTION COMPONENT
 * ============================================================================ */
function HowItWorksSection() {
  const [activeStep, setActiveStep] = useState(0);
  const isMobile = useMediaQuery("(max-width: 768px)");

  if (isMobile) {
    return <MobileHowItWorks />;
  }

  return (
    <>
      <div className="simple-header-wrap" style={{ marginTop: "-30px", marginBottom: "28px", display: "flex", flexDirection: "column", alignItems: "center", width: "100%", position: "relative", zIndex: 10 }}>
        <h2 id="howto-heading" className="premium-section-header">
          See SmartDocQ in <em className="howto-serif-word">Action</em>
        </h2>
      </div>

      <section className="how-to-use" aria-labelledby="howto-heading">
        <div className="howto-container">
          {/* Main Visualizer Mockup on the Left */}
          <SimulationSection 
            activeStep={activeStep}
            setActiveStep={setActiveStep}
          />

          {/* Open Editorial Steps on the Right */}
          <div className="sim-vertical-steps" role="list" aria-label="Getting started steps">
            <div className="sim-vertical-step-card" role="listitem">
              <div className="sim-step-num">UPLOAD</div>
              <h3 className="sim-step-title">Upload Your Documents</h3>
              <p className="sim-step-desc">
                Upload PDFs, Word documents, spreadsheets, or text files. SmartDocQ automatically processes and indexes them.
              </p>
            </div>

            <div className="sim-vertical-step-card" role="listitem">
              <div className="sim-step-num">INTERACT</div>
              <h3 className="sim-step-title">Ask AI About Your Documents</h3>
              <p className="sim-step-desc">
                Ask questions, generate summaries, flashcards, quizzes, and receive document-grounded answers with citations.
              </p>
            </div>

            <div className="sim-vertical-step-card" role="listitem">
              <div className="sim-step-num">MASTER</div>
              <h3 className="sim-step-title">Study Smarter</h3>
              <p className="sim-step-desc">
                Every response is grounded in your documents with highlighted citations for transparent and trustworthy learning.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export default HowItWorksSection;
