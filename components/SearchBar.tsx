"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { faMagnifyingGlass } from "@fortawesome/free-solid-svg-icons";
import Icon from "./Icon";
import TokenIcon from "./TokenIcon";
import { parseAddress } from "@/lib/cashaddr";

interface TokenSuggestion {
  category: string;
  name?: string;
  symbol?: string;
  iconUrl?: string;
}

const isTokenQuery = (query: string) => {
  const q = query.trim();
  return q.length >= 2 && !/^[0-9a-f]{64}$/i.test(q) && !parseAddress(q);
};

export default function SearchBar({ large = false }: { large?: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [suggestions, setSuggestions] = useState<TokenSuggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    requestRef.current?.abort();
    setSuggestions([]);
    setActiveIndex(-1);
    setError("");

    const query = q.trim();
    if (!isTokenQuery(query)) {
      setLoading(false);
      setOpen(false);
      return;
    }

    setLoading(true);
    const controller = new AbortController();
    requestRef.current = controller;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/tokens/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Token suggestions are unavailable.");
        setSuggestions(data.hits ?? []);
        setOpen(true);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setError(e instanceof Error ? e.message : "Token suggestions are unavailable.");
        setOpen(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q]);

  const selectSuggestion = (suggestion: TokenSuggestion) => {
    setOpen(false);
    setActiveIndex(-1);
    router.push(`/token/${suggestion.category}`);
  };

  const submitSearch = () => {
    const query = q.trim();
    if (!query) return;
    setOpen(false);
    router.push(`/search?q=${encodeURIComponent(query)}`);
  };

  return (
    <form
      role="search"
      className="relative flex w-full gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        submitSearch();
      }}
    >
      <div className="relative min-w-0 flex-1">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => {
            if (suggestions.length || error) setOpen(true);
          }}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (!open || !suggestions.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIndex((index) => (index + 1) % suggestions.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
            } else if (e.key === "Enter" && activeIndex >= 0) {
              e.preventDefault();
              selectSuggestion(suggestions[activeIndex]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          role="combobox"
          aria-expanded={open}
          aria-controls="token-search-suggestions"
          aria-autocomplete="list"
          aria-activedescendant={activeIndex >= 0 ? `token-search-option-${activeIndex}` : undefined}
          aria-label="Search by token name, symbol, ID, BCH address or transaction ID"
          placeholder="Token name, symbol, ID, address or txid"
          className={`input w-full ${large ? "py-3" : ""}`}
          spellCheck={false}
          autoComplete="off"
        />
        {open && (loading || suggestions.length > 0 || error) && (
          <div
            id="token-search-suggestions"
            role="listbox"
            aria-label="Token suggestions"
            className="absolute left-0 right-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-xl border border-violet-200 bg-white p-1 shadow-purze dark:border-violet-800 dark:bg-slate-900"
          >
            {loading && <p className="px-3 py-2 text-sm text-slate-500 dark:text-slate-400">Searching tokens...</p>}
            {!loading && error && <p className="px-3 py-2 text-sm text-rose-700 dark:text-rose-300">{error}</p>}
            {!loading && !error && suggestions.map((suggestion, index) => (
              <button
                key={suggestion.category}
                id={`token-search-option-${index}`}
                type="button"
                role="option"
                aria-selected={activeIndex === index}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-violet-50 dark:hover:bg-violet-950/50 ${activeIndex === index ? "bg-violet-50 dark:bg-violet-950/50" : ""}`}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectSuggestion(suggestion)}
              >
                <TokenIcon src={suggestion.iconUrl} label={suggestion.symbol ?? suggestion.name} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{suggestion.name ?? "Unnamed"} {suggestion.symbol && <span className="text-slate-500 dark:text-slate-400">({suggestion.symbol})</span>}</span>
                  <span className="block truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">{suggestion.category}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <button
        className={`btn ${large ? "px-4 sm:px-6" : "px-3 sm:px-4"}`}
        aria-label="Search"
      >
        <Icon icon={faMagnifyingGlass} />
        <span className="ml-2 hidden sm:inline">Search</span>
      </button>
    </form>
  );
}
