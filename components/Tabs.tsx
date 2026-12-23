"use client";
import { ReactNode, useState } from "react";

export default function Tabs({ tabs }: { tabs: { id: string; label: string; content: ReactNode }[] }) {
  const [active, setActive] = useState(tabs[0].id);
  const [seen, setSeen] = useState<Set<string>>(new Set([tabs[0].id]));
  return (
    <div>
      <div role="tablist" className="-mx-3 mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-3 dark:border-slate-800 sm:mx-0 sm:px-0">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={active === t.id}
            onClick={() => {
              setActive(t.id);
              setSeen((s) => new Set(s).add(t.id));
            }}
            className={`-mb-px min-h-11 shrink-0 border-b-2 px-4 py-2 text-sm font-medium ${
              active === t.id ? "border-bch text-slate-900 dark:text-white" : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) =>
        seen.has(t.id) ? (
          <div key={t.id} role="tabpanel" hidden={active !== t.id}>
            {t.content}
          </div>
        ) : null
      )}
    </div>
  );
}
