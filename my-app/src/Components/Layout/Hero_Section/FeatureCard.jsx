const CARD_ILLUSTRATIONS = [
  // 01 // UPLOAD — Document sheet descending into an archival tray
  (
    <svg width="180" height="56" viewBox="0 0 180 56" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M74 6H98L106 14V34H74V6Z" stroke="#242522" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M98 6V14H106" stroke="#242522" strokeWidth="1.5" strokeLinejoin="round" />
      <line x1="81" y1="18" x2="99" y2="18" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <line x1="81" y1="24" x2="95" y2="24" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <path d="M90 29V43M85 38L90 43L95 38" stroke="#55756F" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M58 41V49H122V41" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  // 02 // ASK — Magnifying lens inspecting a highlighted passage on paper
  (
    <svg width="180" height="56" viewBox="0 0 180 56" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="58" y="8" width="44" height="40" rx="2" stroke="#242522" strokeWidth="1.5" />
      <line x1="65" y1="17" x2="94" y2="17" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <line x1="65" y1="24" x2="90" y2="24" stroke="#55756F" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="65" y1="31" x2="95" y2="31" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <line x1="65" y1="38" x2="84" y2="38" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <circle cx="104" cy="25" r="11" fill="#D8D4C8" stroke="#242522" strokeWidth="1.5" />
      <circle cx="104" cy="25" r="6.5" stroke="#55756F" strokeWidth="1.5" strokeOpacity="0.7" />
      <line x1="112" y1="33" x2="122" y2="43" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  // 03 // SUMMARIZE — Full page distilling into three concise points
  (
    <svg width="180" height="56" viewBox="0 0 180 56" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="44" y="8" width="34" height="40" rx="2" stroke="#242522" strokeWidth="1.5" />
      <line x1="51" y1="16" x2="71" y2="16" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <line x1="51" y1="22" x2="71" y2="22" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <line x1="51" y1="28" x2="71" y2="28" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <line x1="51" y1="34" x2="71" y2="34" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <line x1="51" y1="40" x2="64" y2="40" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <path d="M84 28H96M92 24L96 28L92 32" stroke="#55756F" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="102" y="13" width="34" height="30" rx="2" stroke="#242522" strokeWidth="1.5" />
      <circle cx="110" cy="21" r="1.5" fill="#55756F" />
      <line x1="115" y1="21" x2="129" y2="21" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="110" cy="28" r="1.5" fill="#55756F" />
      <line x1="115" y1="28" x2="127" y2="28" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="110" cy="35" r="1.5" fill="#55756F" />
      <line x1="115" y1="35" x2="125" y2="35" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  // 04 // STUDY — Stacked study index cards
  (
    <svg width="180" height="56" viewBox="0 0 180 56" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="54" y="14" width="60" height="34" rx="2" stroke="#242522" strokeWidth="1.5" strokeOpacity="0.45" />
      <rect x="64" y="8" width="60" height="34" rx="2" fill="#D8D4C8" stroke="#242522" strokeWidth="1.5" />
      <path d="M108 8V20L112 17L116 20V8" stroke="#55756F" strokeWidth="1.5" strokeLinejoin="round" />
      <line x1="73" y1="20" x2="101" y2="20" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="73" y1="27" x2="112" y2="27" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <line x1="73" y1="33" x2="98" y2="33" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
    </svg>
  ),
  // 05 // REMEMBER — Connected memory thread linking past notes
  (
    <svg width="180" height="56" viewBox="0 0 180 56" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M46 28H134" stroke="#55756F" strokeWidth="1.5" strokeDasharray="3 3" />
      <rect x="44" y="18" width="24" height="20" rx="2" fill="#D8D4C8" stroke="#242522" strokeWidth="1.5" strokeOpacity="0.55" />
      <line x1="50" y1="25" x2="62" y2="25" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <line x1="50" y1="31" x2="58" y2="31" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
      <rect x="78" y="15" width="26" height="26" rx="2" fill="#D8D4C8" stroke="#242522" strokeWidth="1.5" />
      <line x1="84" y1="24" x2="98" y2="24" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="84" y1="30" x2="95" y2="30" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.5" />
      <circle cx="126" cy="28" r="10" fill="#D8D4C8" stroke="#55756F" strokeWidth="1.5" />
      <circle cx="126" cy="28" r="3.5" fill="#55756F" />
    </svg>
  ),
  // 06 // IMPROVE — Circular refinement loop over a document
  (
    <svg width="180" height="56" viewBox="0 0 180 56" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M62 24C65 13 76 7 90 7C102 7 112 12 116 20" stroke="#55756F" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M111 19L116.5 21.5L118.5 15.5" stroke="#55756F" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M118 32C115 43 104 49 90 49C78 49 68 44 64 36" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.55" />
      <path d="M69 37L63.5 34.5L61.5 40.5" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.55" />
      <rect x="76" y="16" width="28" height="24" rx="2" fill="#D8D4C8" stroke="#242522" strokeWidth="1.5" />
      <path d="M84 28.5L88 32.5L96 23.5" stroke="#55756F" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  // 07 // ORGANIZE — Archival folder holding neatly filed sheets
  (
    <svg width="180" height="56" viewBox="0 0 180 56" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M56 14H80L85 20H124V46H56V14Z" stroke="#242522" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M64 14V10H116V20" stroke="#242522" strokeWidth="1.5" strokeLinejoin="round" strokeOpacity="0.5" />
      <line x1="66" y1="28" x2="114" y2="28" stroke="#55756F" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="66" y1="35" x2="104" y2="35" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.45" />
    </svg>
  ),
  // 08 // PROTECT — Protective shield over a sealed document
  (
    <svg width="180" height="56" viewBox="0 0 180 56" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M90 7L112 15V28C112 39 102 46 90 50C78 46 68 39 68 28V15L90 7Z" stroke="#242522" strokeWidth="1.5" strokeLinejoin="round" />
      <circle cx="90" cy="26" r="3.5" stroke="#55756F" strokeWidth="1.5" />
      <path d="M90 29.5V35" stroke="#55756F" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
];

const FeatureCard = ({ index, tag, title, desc, metaText }) => {
  const defaultTags = [
    "01 // UPLOAD",
    "02 // ASK",
    "03 // SUMMARIZE",
    "04 // STUDY",
    "05 // REMEMBER",
    "06 // IMPROVE",
    "07 // ORGANIZE",
    "08 // PROTECT"
  ];
  const cardTag = tag || defaultTags[index] || `0${index + 1} // MODULE`;
  const illustration = CARD_ILLUSTRATIONS[index] || CARD_ILLUSTRATIONS[0];

  // Render product preview directly on paper
  const renderConsoleContent = () => {
    if (index === 0) {
      // 01 — UPLOAD
      return (
        <div className="specimen-container specimen-upload-box">
          <div className="specimen-dropzone">
            <span className="specimen-drop-title">Drop your document</span>
            <span className="specimen-drop-formats">PDF · DOCX · XLSX</span>
          </div>

          <div className="specimen-upload-divider" />

          <div className="specimen-file-status">
            <div className="specimen-file-info">
              <span className="specimen-filename">smartdocq_report.pdf</span>
              <span className="specimen-percent">82%</span>
            </div>
            <div className="specimen-progress-track">
              <div className="specimen-progress-fill" style={{ width: "82%" }} />
            </div>
          </div>
        </div>
      );
    }

    if (index === 1) {
      // 02 — ASK (Grounded Q&A)
      return (
        <div className="specimen-container specimen-qa-box">
          <div className="specimen-qa-entry question-entry">
            <span className="specimen-qa-label q-label">Q</span>
            <span className="specimen-qa-content q-content">What is photosynthesis?</span>
          </div>

          <div className="specimen-qa-entry answer-entry">
            <span className="specimen-qa-label a-label">A</span>
            <div className="specimen-qa-content a-content">
              Photosynthesis is the process by which plants convert{" "}
              <mark className="specimen-highlight">light energy</mark>
              {" "}into chemical energy...
            </div>
          </div>

          <div className="specimen-qa-citation">
            <span className="specimen-cite-tag">SOURCE</span>
            <span className="specimen-cite-ref">Page 12 · Photosynthesis</span>
          </div>
        </div>
      );
    }

    if (index === 2) {
      // 03 — SUMMARIZE (Document -> Summary)
      return (
        <div className="specimen-container specimen-summary-box">
          <div className="specimen-summary-doc">
            <span className="specimen-section-tag">DOCUMENT</span>
            <div className="specimen-skeleton-group">
              <div className="specimen-skeleton-bar bar-1" />
              <div className="specimen-skeleton-bar bar-2" />
              <div className="specimen-skeleton-bar bar-3" />
            </div>
          </div>

          <div className="specimen-summary-output">
            <span className="specimen-section-tag summary-tag">SUMMARY</span>
            <ul className="specimen-summary-list">
              <li><span className="bullet">•</span> Main concept</li>
              <li><span className="bullet">•</span> Key findings</li>
              <li><span className="bullet">•</span> Important details</li>
            </ul>
          </div>
        </div>
      );
    }

    if (index === 3) {
      // 04 — STUDY (Flashcards & Quiz)
      return (
        <div className="specimen-container specimen-flashcard-box">
          <div className="specimen-flashcard-header">
            <span className="specimen-section-tag">FLASHCARD</span>
            <span className="specimen-card-counter">04 / 12</span>
          </div>

          <div className="specimen-flashcard-question">
            <span className="flashcard-q-text">What is photosynthesis?</span>
          </div>

          <div className="specimen-flashcard-divider" />

          <div className="specimen-flashcard-answer-revealed">
            <span className="flashcard-answer-label">ANSWER</span>
            <span className="flashcard-a-text">Plants convert light energy into chemical energy.</span>
          </div>

          <div className="specimen-flashcard-controls">
            <span className="flashcard-btn again">
              <span className="btn-bullet">○</span> Again
            </span>
            <span className="flashcard-btn good active">
              <span className="btn-bullet">●</span> Good
            </span>
            <span className="flashcard-btn easy">
              <span className="btn-bullet">○</span> Easy
            </span>
          </div>
        </div>
      );
    }

    if (index === 4) {
      // 05 — REMEMBER: Visual memory chain directly on paper
      return (
        <div className="specimen-container specimen-memory-visual">
          <div className="memory-chain-stage">
            <div className="memory-source-doc" aria-hidden="true">
              <div className="memory-doc-fold" />
              <div className="memory-doc-lines">
                <span className="m-line" />
                <span className="m-line short" />
              </div>
            </div>

            <div className="memory-link-segment" />

            <div className="memory-bubbles-track" aria-hidden="true">
              <div className="memory-bubble b-old">
                <span className="bubble-skel s-1" />
              </div>

              <div className="memory-link-segment" />

              <div className="memory-bubble b-mid">
                <span className="bubble-skel s-2" />
                <span className="bubble-skel s-1" />
              </div>

              <div className="memory-link-segment bright" />

              <div className="memory-bubble b-active">
                <span className="bubble-skel s-sage" />
                <span className="bubble-skel s-sage short" />
              </div>

              <div className="memory-link-segment sage" />

              <div className="memory-core-node">
                <div className="node-center" />
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (index === 5) {
      // 06 — IMPROVE: Draft -> refinement -> polished result on paper
      return (
        <div className="specimen-container specimen-improve-visual">
          <div className="improve-loop-stage">
            <div className="refine-card card-draft" aria-hidden="true">
              <div className="refine-card-lines">
                <span className="r-line w-full" />
                <span className="r-line w-long" />
                <span className="r-line w-med" />
              </div>
            </div>

            <div className="refine-center-hub" aria-hidden="true">
              <div className="feedback-signal-chip">
                <svg width="11" height="11" viewBox="0 0 16 16" fill="none">
                  <path d="M3 8.5l3.5 3.5L13 4" stroke="#55756F" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="refine-flow-arrow">
                <svg width="18" height="10" viewBox="0 0 18 10" fill="none">
                  <path d="M1 5h14M11 1l4 4-4 4" stroke="#242522" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
            </div>

            <div className="refine-card card-polished" aria-hidden="true">
              <div className="refine-card-lines polished">
                <span className="r-line sage-full" />
                <span className="r-line sage-long" />
                <span className="r-line sage-med" />
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (index === 6) {
      // 07 — ORGANIZE: Document sheets sliding into a neat folder tray on paper
      return (
        <div className="specimen-container specimen-organize-visual">
          <div className="fanned-sheets-area" aria-hidden="true">
            <div className="fanned-sheet sheet-left">
              <div className="sheet-lines">
                <span className="line w-long" />
                <span className="line w-med" />
              </div>
            </div>
            <div className="fanned-sheet sheet-center">
              <div className="sheet-lines">
                <span className="line w-long" />
                <span className="line w-med" />
              </div>
            </div>
            <div className="fanned-sheet sheet-right">
              <div className="sheet-lines">
                <span className="line w-long" />
                <span className="line w-short" />
              </div>
            </div>
          </div>

          <div className="sheet-flow-vector" aria-hidden="true">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M6 1v8M2.5 5.5l3.5 3.5 3.5-3.5" stroke="#55756F" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>

          <div className="folder-dock-tray" aria-hidden="true">
            <div className="folder-tab" />
            <div className="folder-body">
              <div className="docked-sheet-stack">
                <div className="docked-sheet d-sheet-1" />
                <div className="docked-sheet d-sheet-2" />
                <div className="docked-sheet d-sheet-3">
                  <div className="sheet-lines mini">
                    <span className="line" />
                    <span className="line" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (index === 7) {
      // 08 — PROTECT: Document -> shield -> verified document on paper
      return (
        <div className="specimen-container specimen-protect-visual">
          <div className="protect-doc-sheet raw" aria-hidden="true">
            <div className="protect-doc-lines">
              <span className="p-line" />
              <span className="p-line short" />
            </div>
          </div>

          <div className="protect-shield-field" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#55756F" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
          </div>

          <div className="protect-doc-sheet safe" aria-hidden="true">
            <div className="protect-doc-lines">
              <span className="p-line safe-line" />
              <span className="p-line safe-line" />
            </div>
          </div>
        </div>
      );
    }

    return null;
  };

  return (
    <article
      className="box"
      role="listitem"
    >
      <div className="glass" tabIndex={0}>
        {/* 1. Header: existing step label */}
        <div className="card-header-row">
          <div className="card-tag">{cardTag}</div>
        </div>
        <div className="paper-card-rule" />

        {/* 2. Image: inline SVG line drawing */}
        <div className="paper-card-illustration" aria-hidden="true">
          {illustration}
        </div>

        {/* 3. Title & 4. Description */}
        <div className="content">
          <h3>{title}</h3>
          <p>{desc}</p>
        </div>

        {/* 5. Existing preview content */}
        <div className="feature-console-window" aria-hidden="true">
          {renderConsoleContent()}
        </div>

        {/* 6. Footer: existing footer text */}
        {metaText && (
          <div className="card-footer-meta">
            <span className="footer-meta-text">{metaText}</span>
            <span className="footer-meta-arrow" aria-hidden="true">→</span>
          </div>
        )}
      </div>
    </article>
  );
};

export default FeatureCard;
