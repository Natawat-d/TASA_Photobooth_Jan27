"use client";

import { useState } from "react";
import { btn } from "@/components/ui";

/**
 * A small button that copies `value` (a name, an email, a phone number) and says "Copied" for a
 * moment. The click stops here, so a copy button inside a card that opens on click does not open it.
 */
export function CopyButton({ value, label = "Copy", className = "" }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard not available: the text can still be selected by hand
    }
  };
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        void copy();
      }}
      title={`Copy "${value}"`}
      aria-label={`${label}: ${value}`}
      className={`${btn.small} shrink-0 ${className}`}
    >
      {copied ? "Copied ✓" : label}
    </button>
  );
}
