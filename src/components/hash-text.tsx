"use client";

import { useState } from "react";

export function HashText({
  value,
  label,
  className = "",
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be unavailable in insecure contexts; the text is selectable.
    }
  }

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {label && (
        <span className="mono shrink-0 text-xs uppercase tracking-wide text-faint">
          {label}
        </span>
      )}
      <code className="hash min-w-0 flex-1 rounded-md border border-line bg-canvas/60 px-2.5 py-1.5 text-xs text-dim select-all">
        {value}
      </code>
      <button
        type="button"
        onClick={copy}
        className="shrink-0 rounded-md border border-line px-2 py-1.5 text-xs text-dim transition hover:border-line-2 hover:text-ink"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
