import { useNavigate } from "react-router-dom";
import "./HeroSection.css";

const MobileHero = () => {
  const navigate = useNavigate();

  const handleGetStarted = () => {
    const user = localStorage.getItem("user");
    if (user) {
      navigate("/upload");
    } else {
      window.dispatchEvent(new Event("unauthorized"));
    }
  };

  return (
    <div className="mobile-only-hero">
      <div className="mobile-hero-container">
        {/* 1. HERO */}
        <section className="mobile-hero-block" aria-labelledby="mobile-hero-heading">
          <h1 id="mobile-hero-heading" className="mobile-hero-heading">
            Your documents.<br />
            Now you can <em className="hero-editorial-word">talk</em> to them.
          </h1>

          <p className="mobile-hero-subtext">
            Ask questions and get answers with sources.
          </p>

          <button
            type="button"
            className="mobile-open-btn"
            onClick={handleGetStarted}
          >
            Open SmartDocQ
          </button>

          <p className="mobile-formats-line">
            PDF, DOCX, XLSX, CSV, TXT
          </p>
        </section>

        {/* 2. ONE EXAMPLE (Paper Card) */}
        <section className="mobile-example-section" aria-label="Example question and answer">
          <div className="mobile-paper-card">
            <div className="mobile-paper-item">
              <span className="mobile-paper-label">QUESTION</span>
              <p className="mobile-paper-question">What is photosynthesis?</p>
            </div>

            <div className="mobile-paper-item">
              <span className="mobile-paper-label sage">ANSWER</span>
              <p className="mobile-paper-answer">
                Plants convert <mark className="mobile-paper-highlight">light energy</mark> into chemical energy.
              </p>
            </div>

            <div className="mobile-paper-footer">
              <span className="mobile-paper-source">Source: Chapter 04, Photosynthesis</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};

export default MobileHero;
