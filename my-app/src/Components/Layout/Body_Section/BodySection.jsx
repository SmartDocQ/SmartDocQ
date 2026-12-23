import { useRef, useLayoutEffect } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useReducedMotion } from "../../../hooks/useReducedMotion";
import { useMediaQuery } from "../../../hooks/useMediaQuery";
import "./BodySection.css";
import HowItWorksSection from "./HowItWorksSection";

gsap.registerPlugin(ScrollTrigger);

const PAPERS = [
  {
    id: "bio",
    title: "BIOLOGY_101.pdf",
    tag: "LECTURE NOTES",
    type: "PDF",
    date: "OCT 26",
    badge: "14 Key Concepts",
    accent: "#10b981",
    depth: 1.0,
    chaos: { x: -260, y: -40, z: 90, rotate: -8, scale: 1.02 },
    parallax: { yOffset: -180, xOffset: 35 },
    stackIndex: 0,
    content: {
      heading: "Photosynthesis",
      snippet: "Plants use sunlight, water, and carbon dioxide to make food.",
      meta: "Page 12 · Key concept",
      highlight: "Sunlight → plant energy",
      hasDiagram: true
    }
  },
  {
    id: "research",
    title: "CARBON_SEQUESTRATION.pdf",
    tag: "RESEARCH PAPER",
    type: "PDF",
    date: "SEP 14",
    badge: "128 Citations",
    accent: "#d97706",
    depth: 0.95,
    chaos: { x: 270, y: 50, z: 70, rotate: 6.5, scale: 0.98 },
    parallax: { yOffset: -160, xOffset: -45 },
    stackIndex: 1,
    content: {
      heading: "Carbon Storage",
      snippet: "The study found that biochar helped soil retain more carbon.",
      meta: "Page 4 · Research finding",
      highlight: "+18% carbon retained",
      hasChart: true
    }
  },
  {
    id: "finance",
    title: "Q3_FINANCIALS.xlsx",
    tag: "SPREADSHEET",
    type: "XLSX",
    date: "OCT 15",
    badge: "Tables Structured",
    accent: "#f59e0b",
    depth: 0.70,
    chaos: { x: -410, y: 110, z: -30, rotate: 10, scale: 0.92 },
    parallax: { yOffset: -110, xOffset: 60 },
    stackIndex: 2,
    content: {
      heading: "Q3 Revenue",
      snippet: "The company made $5.24M this quarter, up 12.8% from last year.",
      meta: "Sheet 2 · Financial summary",
      highlight: "$5.24M revenue",
      hasTable: true
    }
  },
  {
    id: "canvas",
    title: "URBAN_CANVAS.pdf",
    tag: "BOOK CHAPTER",
    type: "PDF",
    date: "AUG 22",
    badge: "Highlights Extracted",
    accent: "#a855f7",
    depth: 0.65,
    chaos: { x: 390, y: -100, z: -50, rotate: -11, scale: 0.90 },
    parallax: { yOffset: -95, xOffset: -55 },
    stackIndex: 3,
    content: {
      heading: "Urban Art",
      snippet: "Street art can bring communities together and highlight local issues.",
      meta: "Chapter 4 · Key passage",
      highlight: "Art → public conversation",
      hasHighlight: true
    }
  },
  {
    id: "arch",
    title: "SYSTEM_SPEC_v1.2.docx",
    tag: "PROJECT BRIEF",
    type: "DOCX",
    date: "OCT 20",
    badge: "Architecture Verified",
    accent: "#6366f1",
    depth: 0.55,
    chaos: { x: -60, y: -200, z: -80, rotate: 4.5, scale: 0.88 },
    parallax: { yOffset: -75, xOffset: 25 },
    stackIndex: 4,
    content: {
      heading: "How the System Works",
      snippet: "A request moves through the gateway, authentication, app, and database.",
      meta: "Section 3 · Architecture",
      highlight: "4-step request flow",
      hasChecklist: true
    }
  },
  {
    id: "legal",
    title: "COMPLIANCE_NDA.pdf",
    tag: "CONTRACT",
    type: "PDF",
    date: "JUL 08",
    badge: "PII Scanned & Clear",
    accent: "#f43f5e",
    depth: 0.35,
    chaos: { x: -300, y: 210, z: -150, rotate: -13, scale: 0.82 },
    parallax: { yOffset: -45, xOffset: 30 },
    stackIndex: 5,
    content: {
      heading: "Confidentiality Agreement",
      snippet: "The agreement protects private information shared between two parties.",
      meta: "Section 2 · Important clause",
      highlight: "Private information protected",
      hasStamp: true
    }
  },
  {
    id: "rag",
    title: "HYBRID_RETRIEVAL.pdf",
    tag: "TECHNICAL SPEC",
    type: "PDF",
    date: "OCT 02",
    badge: "RRF Index Active",
    accent: "#52525b",
    depth: 0.30,
    chaos: { x: 290, y: 190, z: -170, rotate: 7.5, scale: 0.80 },
    parallax: { yOffset: -40, xOffset: -30 },
    stackIndex: 6,
    content: {
      heading: "Smart Search",
      snippet: "SmartDocQ combines meaning-based and keyword search to find useful passages.",
      meta: "Section 2 · Search method",
      highlight: "Meaning + keyword search",
      hasFormula: true
    }
  },
  {
    id: "notes",
    title: "INTERVIEW_SYNTHESIS.txt",
    tag: "RAW TEXT",
    type: "TXT",
    date: "OCT 25",
    badge: "Key Themes Mapped",
    accent: "#ec4899",
    depth: 0.25,
    chaos: { x: 160, y: -230, z: -210, rotate: -6, scale: 0.78 },
    parallax: { yOffset: -30, xOffset: -15 },
    stackIndex: 7,
    content: {
      heading: "User Feedback",
      snippet: "Users want answers across many documents without opening each file.",
      meta: "4 key themes extracted",
      highlight: "One search across all documents",
      hasNotes: true
    }
  }
];

function ChaosToClaritySection() {
  const sectionRef = useRef(null);
  const viewportRef = useRef(null);
  const papersRef = useRef([]);
  const heroCardRef = useRef(null);
  const finalMessageRef = useRef(null);

  const reduceMotion = useReducedMotion();
  const isMobile = useMediaQuery("(max-width: 900px)");

  useLayoutEffect(() => {
    if (reduceMotion || isMobile) return;

    const section = sectionRef.current;
    const viewport = viewportRef.current;
    const paperElements = papersRef.current.filter(Boolean);
    const heroCard = heroCardRef.current;
    const finalMessage = finalMessageRef.current;

    if (!section || !viewport || paperElements.length === 0) return;

    let ctx = gsap.context(() => {
      // Main Master Timeline pinned to scroll
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: section,
          start: "top top",
          end: "bottom bottom",
          pin: viewport,
          pinSpacing: false,
          scrub: 1.8,
          invalidateOnRefresh: true,
          fastScrollEnd: false
        }
      });

      // Initial Setup
      gsap.set(heroCard, { opacity: 0, y: 35, scale: 0.95 });
      gsap.set(finalMessage, { opacity: 0, y: 25 });

      // Initial scatter positions
      paperElements.forEach((paper, i) => {
        const config = PAPERS[i];
        gsap.set(paper, {
          x: config.chaos.x,
          y: config.chaos.y,
          z: config.chaos.z,
          rotationZ: config.chaos.rotate,
          rotationX: (config.chaos.rotate * 0.4),
          rotationY: (config.chaos.rotate * -0.5),
          scale: config.chaos.scale,
          opacity: Math.max(0.45, config.depth),
          filter: config.depth < 0.5 ? `blur(${(0.5 - config.depth) * 6}px)` : "blur(0px)"
        });
      });

      // Phase 1 (0.00 -> 0.26): Parallax Drift & Chaos Expansion
      paperElements.forEach((paper, i) => {
        const config = PAPERS[i];
        tl.to(
          paper,
          {
            x: config.chaos.x + config.parallax.xOffset,
            y: config.chaos.y + config.parallax.yOffset,
            rotationZ: config.chaos.rotate * 1.25,
            ease: "none",
            duration: 0.26
          },
          0
        );
      });

      // Phase 2 (0.18 -> 0.40): Papers sharpen and clarify at a uniform pace
      paperElements.forEach((paper, i) => {
        const scanStart = 0.18 + (i * 0.015);
        
        tl.to(
          paper,
          {
            filter: "blur(0px)",
            opacity: 0.95,
            duration: 0.14,
            ease: "none"
          },
          scanStart
        );

        const badges = paper.querySelectorAll(".paper-micro-badge, .paper-highlight-pill");
        if (badges.length) {
          tl.to(
            badges,
            {
              opacity: 1,
              scale: 1,
              duration: 0.10,
              ease: "none"
            },
            scanStart + 0.03
          );
        }
      });

      // Phase 3 (0.28 -> 0.66): Uniform, Slow-Mo Convergence & Physical Stacking
      paperElements.forEach((paper, i) => {
        const config = PAPERS[i];
        // Stack target offsets (3D layered physical cascade)
        const stackY = 36 + (config.stackIndex * 6);
        const stackZ = (8 - config.stackIndex) * 12;
        const stackRotate = (config.stackIndex % 2 === 0 ? 1 : -1) * (config.stackIndex * 0.7);
        const stackStart = 0.28 + (config.stackIndex * 0.009);

        tl.to(
          paper,
          {
            x: 0,
            y: stackY,
            z: stackZ,
            rotationZ: stackRotate,
            rotationX: 10,
            rotationY: 0,
            scale: 0.98 - (config.stackIndex * 0.02),
            opacity: config.stackIndex < 4 ? 1 - (config.stackIndex * 0.15) : 0.25,
            boxShadow: "0 22px 50px rgba(0, 0, 0, 0.7)",
            ease: "none",
            duration: 0.32
          },
          stackStart
        );
      });

      // Phase 4 (0.64 -> 0.84): Smooth, Unhurried Workspace Elevation
      // Lower papers settle gently into background underlay
      tl.to(
        paperElements.slice(1),
        {
          opacity: 0.1,
          y: "+=25",
          scale: 0.92,
          duration: 0.16,
          ease: "none"
        },
        0.64
      );

      tl.to(
        paperElements[0],
        {
          opacity: 0,
          scale: 0.95,
          duration: 0.14,
          ease: "none"
        },
        0.64
      );

      // Elevated workspace card smoothly rises and takes center stage
      tl.to(
        heroCard,
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.18,
          ease: "none"
        },
        0.66
      );

      // Narrative statement fades in smoothly
      tl.to(
        finalMessage,
        {
          opacity: 1,
          y: 0,
          duration: 0.16,
          ease: "none"
        },
        0.68
      );

      // Brief resting hold (0.84 -> 1.00) before scrolling below
      tl.to({}, { duration: 0.16 }, 0.84);
    });

    // Ensure ScrollTrigger accurately measures page dimensions after custom fonts & images load
    if (typeof document !== "undefined" && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        ScrollTrigger.refresh();
      });
    }

    const refreshTimer = setTimeout(() => {
      ScrollTrigger.refresh();
    }, 150);

    return () => {
      clearTimeout(refreshTimer);
      ctx.revert();
    };
  }, [reduceMotion, isMobile]);

  return (
    <section 
      className="chaos-clarity-section" 
      ref={sectionRef} 
      aria-label="From Chaos to Clarity transformation sequence"
    >
      <div className="chaos-clarity-viewport" ref={viewportRef}>
        
        {/* Ambient atmospheric backdrop */}
        <div className="chaos-ambient-bg" aria-hidden="true">
          <div className="chaos-grid-lines" />
        </div>

        {/* 3D Paper Field */}
        <div className="chaos-3d-stage" aria-hidden="true">
          {/* Floating Papers */}
          <div className="chaos-papers-container">
            {PAPERS.map((p, idx) => (
              <article
                key={p.id}
                className={`paper-sheet paper-type-${p.type.toLowerCase()}`}
                ref={(el) => (papersRef.current[idx] = el)}
                style={{
                  '--paper-accent': p.accent,
                  '--paper-depth': p.depth
                }}
              >
                {/* Paper Header Strip */}
                <div className="paper-top-bar">
                  <div className="paper-file-identity">
                    <span className="paper-type-pill">{p.type}</span>
                    <span className="paper-filename">{p.title}</span>
                  </div>
                  <span className="paper-date">{p.date}</span>
                </div>

                <div className="paper-separator" />

                {/* Paper Body Content */}
                <div className="paper-content-area">
                  <div className="paper-title-row">
                    <h3 className="paper-inner-heading">{p.content.heading}</h3>
                  </div>

                  {p.content.hasDiagram && (
                    <div className="paper-micro-diagram">
                      <svg width="100%" height="38" viewBox="0 0 160 38" fill="none">
                        <ellipse cx="80" cy="19" rx="70" ry="15" stroke="#242522" strokeWidth="0.8" strokeDasharray="3 2" />
                        <ellipse cx="80" cy="19" rx="66" ry="12" stroke="#10b981" strokeWidth="0.9" strokeOpacity="0.8" />
                        <rect x="50" y="11" width="16" height="3" rx="1" fill="#10b981" fillOpacity="0.4" />
                        <rect x="50" y="16" width="16" height="3" rx="1" fill="#10b981" fillOpacity="0.4" />
                        <rect x="50" y="21" width="16" height="3" rx="1" fill="#10b981" fillOpacity="0.4" />
                        <rect x="74" y="9" width="16" height="3" rx="1" fill="#10b981" fillOpacity="0.5" />
                        <rect x="74" y="14" width="16" height="3" rx="1" fill="#10b981" fillOpacity="0.5" />
                        <rect x="74" y="19" width="16" height="3" rx="1" fill="#10b981" fillOpacity="0.5" />
                        <rect x="74" y="24" width="16" height="3" rx="1" fill="#10b981" fillOpacity="0.5" />
                        <rect x="98" y="11" width="16" height="3" rx="1" fill="#10b981" fillOpacity="0.4" />
                        <rect x="98" y="16" width="16" height="3" rx="1" fill="#10b981" fillOpacity="0.4" />
                        <rect x="98" y="21" width="16" height="3" rx="1" fill="#10b981" fillOpacity="0.4" />
                      </svg>
                    </div>
                  )}

                  {p.content.hasChart && (
                    <div className="paper-micro-chart">
                      <div className="chart-bar-group">
                        <span className="c-bar" style={{ height: "45%" }} />
                        <span className="c-bar active-bar" style={{ height: "85%" }} />
                        <span className="c-bar" style={{ height: "65%" }} />
                        <span className="c-bar" style={{ height: "75%" }} />
                      </div>
                    </div>
                  )}

                  {p.content.hasTable && (
                    <div className="paper-micro-table">
                      <div className="table-row head-row">
                        <span>Metric</span>
                        <span>Q1</span>
                        <span>Q3</span>
                        <span>Var%</span>
                      </div>
                      <div className="table-row">
                        <span>Revenue</span>
                        <span>$3.8M</span>
                        <span>$5.2M</span>
                        <span className="text-pos">+12.8%</span>
                      </div>
                      <div className="table-row">
                        <span>EBITDA</span>
                        <span>$0.9M</span>
                        <span>$1.2M</span>
                        <span className="text-pos">+17.9%</span>
                      </div>
                    </div>
                  )}

                  {p.content.hasChecklist && (
                    <div className="paper-micro-checklist">
                      <div className="chk-item">✓ API Gateway & Auth Verified</div>
                      <div className="chk-item">✓ Vector Cosine Index 99.9%</div>
                    </div>
                  )}

                  <p className="paper-snippet">{p.content.snippet}</p>

                  <div className="paper-highlight-pill">
                    <span className="pill-pulse" />
                    <span>{p.content.highlight}</span>
                  </div>
                </div>

                {/* Paper Footer Strip */}
                <div className="paper-bottom-bar">
                  <span className="paper-meta-text">{p.content.meta}</span>
                  <span className="paper-micro-badge">{p.badge}</span>
                </div>
              </article>
            ))}
          </div>

          {/* Final Elevated SmartDocQ Workspace Card Artifact — Classic Premium Research Desk */}
          <div 
            className="clarity-workspace-card-wrapper" 
            ref={heroCardRef} 
            tabIndex={0} 
            role="region" 
            aria-label="SmartDocQ document intelligence workspace"
          >
            {/* Physical Layered Stationery Underlay Sheets */}
            <div className="card-underlay-sheet sheet-deep" aria-hidden="true" />
            <div className="card-underlay-sheet sheet-mid" aria-hidden="true" />

            {/* Main Tactile Archival Paper Card Surface */}
            <div className="clarity-workspace-card">
              {/* Top Bar */}
              <div className="desk-top-bar">
                <div className="desk-brand">
                  <span className="desk-brand-name">SMARTDOCQ</span>
                </div>
                <span className="desk-doc-count">08 DOCUMENTS</span>
              </div>

              <div className="desk-rule" />

              {/* Asymmetrical 2-Column Grid */}
              <div className="desk-main-grid">
                {/* Left Column: Stacked Document Slips */}
                <div className="desk-index-col">
                  <div className="desk-col-header">DOCUMENTS</div>
                  <div className="desk-slips-stack" role="list">
                    <div className="desk-slip-item active" role="listitem">
                      <span className="slip-num">01</span>
                      <span className="slip-name">Biology_101.pdf</span>
                    </div>
                    <div className="desk-slip-item" role="listitem">
                      <span className="slip-num">02</span>
                      <span className="slip-name">Carbon_Research.pdf</span>
                    </div>
                    <div className="desk-slip-item" role="listitem">
                      <span className="slip-num">03</span>
                      <span className="slip-name">Q3_Financials.xlsx</span>
                    </div>
                    <div className="desk-slip-item" role="listitem">
                      <span className="slip-num">04</span>
                      <span className="slip-name">System_Spec.docx</span>
                    </div>
                    <div className="desk-slip-more">+4 more indexed</div>
                  </div>
                </div>

                {/* Vertical Column Divider */}
                <div className="desk-vertical-rule" />

                {/* Right Column: Research Synthesis */}
                <div className="desk-synthesis-col">
                  <div className="desk-col-header">SYNTHESIS</div>
                  
                  <h4 className="desk-query-title">
                    What do these documents tell us?
                  </h4>

                  <p className="desk-answer-paragraph">
                    The biology notes explain how plants use sunlight for energy, while the research paper shows how soil can retain more carbon.
                  </p>

                  <div className="desk-sub-rule" />

                  {/* Clean Editorial Footnote Citations */}
                  <div className="desk-citations-block">
                    <div className="desk-citation-row">
                      <span className="cite-num">1</span>
                      <span className="cite-doc">Biology 101</span>
                      <span className="cite-dot">·</span>
                      <span className="cite-loc">Page 12</span>
                    </div>
                    <div className="desk-citation-row">
                      <span className="cite-num">2</span>
                      <span className="cite-doc">Carbon Research</span>
                      <span className="cite-dot">·</span>
                      <span className="cite-loc">Page 4</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="desk-rule" />

              {/* Bottom Bar */}
              <div className="desk-bottom-bar">
                <span className="desk-bottom-statement">ONE WORKSPACE · EVERY FORMAT · CITATION BACKED</span>
              </div>
            </div>
          </div>

        </div>

        {/* Concluding Narrative Message — Classic Premium Editorial */}
        <div className="chaos-final-statement" ref={finalMessageRef}>
          <p className="final-main-text">One workspace. <em>Every document.</em></p>
          <span className="final-sub-text">Search, synthesize, and research across your entire library in seconds.</span>
        </div>

      </div>
    </section>
  );
}

const MOBILE_EXAMPLES = [
  {
    file: "Biology_101.pdf",
    question: "What do plants need to make food?",
    icon: (
      <svg width="26" height="30" viewBox="0 0 26 30" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M4 3H16L22 9V27H4V3Z" stroke="#F1F0EB" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M16 3V9H22" stroke="#F1F0EB" strokeWidth="1.4" strokeLinejoin="round" />
        <line x1="8" y1="15" x2="18" y2="15" stroke="#7F9C93" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="8" y1="20" x2="15" y2="20" stroke="#F1F0EB" strokeWidth="1.4" strokeLinecap="round" strokeOpacity="0.65" />
      </svg>
    )
  },
  {
    file: "Q3_Financials.xlsx",
    question: "How much did revenue grow?",
    icon: (
      <svg width="26" height="30" viewBox="0 0 26 30" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="4" y="4" width="18" height="22" rx="1.5" stroke="#F1F0EB" strokeWidth="1.4" />
        <line x1="4" y1="11" x2="22" y2="11" stroke="#F1F0EB" strokeWidth="1.3" strokeOpacity="0.65" />
        <line x1="11" y1="11" x2="11" y2="26" stroke="#F1F0EB" strokeWidth="1.3" strokeOpacity="0.65" />
        <line x1="14" y1="18" x2="19" y2="18" stroke="#7F9C93" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    )
  },
  {
    file: "System_Spec.docx",
    question: "What are the main requirements?",
    icon: (
      <svg width="26" height="30" viewBox="0 0 26 30" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M4 3H16L22 9V27H4V3Z" stroke="#F1F0EB" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M16 3V9H22" stroke="#F1F0EB" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M8 15.5L10 17.5L14 13.5" stroke="#7F9C93" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <line x1="8" y1="21" x2="17" y2="21" stroke="#F1F0EB" strokeWidth="1.4" strokeLinecap="round" strokeOpacity="0.65" />
      </svg>
    )
  }
];

function MobileBodySection() {
  return (
    <section className="mobile-ask-section" aria-labelledby="mobile-ask-heading">
      <h2 id="mobile-ask-heading" className="mobile-ask-heading">
        What would you ask?
      </h2>

      <div className="mobile-ask-rows">
        {MOBILE_EXAMPLES.map((item) => (
          <div key={item.file} className="mobile-ask-row">
            <div className="mobile-ask-icon">{item.icon}</div>
            <div className="mobile-ask-text">
              <span className="mobile-ask-file">{item.file}</span>
              <p className="mobile-ask-question">{item.question}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ============================================================================
 * BODY SECTION COMPONENT
 * ============================================================================ */
function BodySection() {
  const isMobile = useMediaQuery("(max-width: 768px)");

  return (
    <>
      {isMobile ? <MobileBodySection /> : <ChaosToClaritySection />}
      <HowItWorksSection />
    </>
  );
}

export default BodySection;
