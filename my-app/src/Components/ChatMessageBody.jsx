import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

const SAFE_URL_RE = /^(https?:|mailto:|#|\/[^/])/i;

function safeUrlTransform(url) {
  if (!url) return "";
  const trimmed = String(url).trim();
  return SAFE_URL_RE.test(trimmed) ? trimmed : "";
}

/**
 * Prevent multi-part section numbers (e.g. "5.12. Overview") from being parsed as
 * ordered lists, while leaving real numbered lists and fenced code blocks untouched.
 */
function preserveSectionNumbers(markdown) {
  if (!markdown) return "";
  const lines = String(markdown).replace(/\r\n/g, "\n").split("\n");
  let inFence = false;

  return lines
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      return line.replace(/^(\s*\d+(?:\.\d+)+)\.(?=\s)/, "$1\\.");
    })
    .join("\n");
}

const MARKDOWN_COMPONENTS = {
  table: ({ children }) => (
    <div className="chat-table-scroll">
      <table>{children}</table>
    </div>
  ),
  pre: ({ children }) => <pre className="chat-code-block">{children}</pre>,
  a: ({ href, children }) =>
    href ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
};

export default function ChatMessageBody({ text, role }) {
  const content = text ? String(text) : "";

  if (role === "user") {
    return <p className="chat-user-text">{content}</p>;
  }

  if (
    content.includes("Chat unavailable in demo") ||
    content.includes("Query failed") ||
    content.includes("Error contacting assistant")
  ) {
    return (
      <div>
        <strong style={{ display: "block", fontSize: "0.95rem", fontWeight: 600, marginBottom: "2px" }}>
          Chat unavailable in demo
        </strong>
        <span style={{ display: "block", fontSize: "0.8rem", opacity: 0.85, lineHeight: 1.3 }}>
          AI responses aren&apos;t enabled in this deployment.
        </span>
      </div>
    );
  }

  const gkPrefix = "Not from your document\n\n";
  const isGeneralKnowledge = content.startsWith(gkPrefix);
  const bodyMarkdown = isGeneralKnowledge ? content.slice(gkPrefix.length) : content;

  return (
    <>
      {isGeneralKnowledge && (
        <div className="general-knowledge-label">Not from your document</div>
      )}
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        urlTransform={safeUrlTransform}
        components={MARKDOWN_COMPONENTS}
      >
        {preserveSectionNumbers(bodyMarkdown)}
      </ReactMarkdown>
    </>
  );
}
