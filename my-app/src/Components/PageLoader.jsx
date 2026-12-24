import React from "react";
import "./PageLoader.css";

/**
 * Simple centered loading indicator matching the SmartDocQ slate/sage theme.
 */
export default function PageLoader({ subtitle = "Loading…" }) {
  return (
    <div className="sd-page-loader" role="status" aria-live="polite" aria-label={subtitle}>
      <div className="sd-loader-core">
        <div className="sd-loader-spinner" aria-hidden="true" />
        <p className="sd-loader-subtitle">{subtitle}</p>
      </div>
    </div>
  );
}
