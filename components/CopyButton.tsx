"use client";
import { useState } from "react";
import { faCheck, faCopy } from "@fortawesome/free-solid-svg-icons";
import Icon from "./Icon";

export default function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      aria-label={`${label} to clipboard`}
      className="min-h-10 min-w-10 rounded border border-slate-300 px-1.5 py-1 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 sm:min-h-0 sm:min-w-0 sm:px-1.5 sm:py-0.5"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setOk(true);
          setTimeout(() => setOk(false), 1200);
        } catch {
          /* clipboard unavailable */
        }
      }}
    >
      <Icon icon={ok ? faCheck : faCopy} className={ok ? "text-bch" : ""} />
      <span className="sr-only sm:not-sr-only sm:ml-1">{ok ? "Copied" : label}</span>
    </button>
  );
}
