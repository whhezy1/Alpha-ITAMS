"use client";

/**
 * Last-resort recovery page for failures in the root layout itself. Renders
 * its own html/body with inline styles because the app stylesheet and layout
 * may be exactly what failed.
 */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#F4F4F4",
          color: "#141414",
        }}
      >
        <div style={{ maxWidth: 420, padding: 24, textAlign: "center" }}>
          <p
            style={{
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: "#15803D",
            }}
          >
            Something went wrong
          </p>
          <h1 style={{ fontSize: 22, margin: "8px 0 0" }}>This page hit an error</h1>
          <p style={{ fontSize: 13, lineHeight: 1.6, color: "#5c5c5c" }}>
            ITAMS failed to load. Try again — if it keeps happening, reload the page or sign in
            again.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 8,
              padding: "8px 16px",
              borderRadius: 10,
              border: "1px solid #15803D",
              background: "#15803D",
              color: "#fff",
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
