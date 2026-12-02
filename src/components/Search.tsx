"use client";

import { Search as SearchIcon, X } from "lucide-react";
import { useDeferredValue, useEffect, useId, useState, type KeyboardEvent } from "react";
import type { SearchResult } from "@/lib/places";
import { useJson, useStored } from "@/lib/use-data";

const NONE: SearchResult[] = [];

export default function Search({ onPick }: { onPick: (result: SearchResult) => void }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [history, setHistory] = useStored<SearchResult[]>("atmosphere.history", NONE);
  const listId = useId();

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 220);
    return () => clearTimeout(timer);
  }, [text]);

  const found = useJson<{ results: SearchResult[]; partial: boolean }>(
    query.length > 1 ? `/api/search?q=${encodeURIComponent(query)}` : null,
  );
  const typed = text.trim().length > 1;
  const results = useDeferredValue(typed ? (found.data?.results ?? NONE) : history);

  const pick = (result: SearchResult) => {
    setHistory([result, ...history.filter((h) => h.lat !== result.lat || h.lon !== result.lon)].slice(0, 6));
    setText("");
    setOpen(false);
    onPick(result);
  };
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false);
    if (e.key === "Enter" && open && results[active]) pick(results[active]);
    const move = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!move || !results.length) return;
    e.preventDefault();
    setOpen(true);
    setActive((a) => (a + move + results.length) % results.length);
  };

  return (
    <div className="relative w-full max-w-md" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
      <input
        type="text" role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={open && results[active] ? `${listId}-${active}` : undefined}
        aria-label="Search for a place, sea, mountain, river or coordinates"
        placeholder="Search places, seas, mountains, or 41.3, 69.2" autoComplete="off" spellCheck={false} maxLength={80}
        value={text} onFocus={() => setOpen(true)} onKeyDown={key}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        className="h-10 w-full rounded-md border border-line bg-panel/95 pr-9 pl-9 text-sm placeholder:text-muted"
      />
      {text && (
        <button type="button" aria-label="Clear search" onClick={() => setText("")} className="absolute top-1/2 right-2 -translate-y-1/2 p-1 text-muted hover:text-ink">
          <X aria-hidden className="size-4" />
        </button>
      )}
      {open && (typed || results.length > 0) && (
        <div className="surface absolute inset-x-0 top-11 z-30 max-h-96 overflow-y-auto rounded-md py-1 shadow-2xl">
          {!typed && <p className="px-3 py-1 text-xs text-muted">Recent</p>}
          <ul id={listId} role="listbox" aria-label="Search results">
            {results.map((r, i) => (
              <li key={`${r.name}${r.lat}${r.lon}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                <button
                  type="button" tabIndex={-1} onPointerMove={() => setActive(i)} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(r)}
                  className={`flex w-full items-baseline justify-between gap-3 px-3 py-1.5 text-left text-sm ${i === active ? "bg-raised" : ""}`}
                >
                  <span>{r.name}{r.detail && <span className="text-muted">, {r.detail}</span>}</span>
                  <span className="shrink-0 text-xs text-muted">{r.type}</span>
                </button>
              </li>
            ))}
          </ul>
          {typed && found.error && <p className="px-3 py-2 text-sm text-warn">Search is not answering: {found.error}</p>}
          {typed && found.data?.partial && <p className="px-3 py-2 text-xs text-warn">Towns are missing right now because the place name service did not answer.</p>}
          {typed && found.data && !results.length && <p className="px-3 py-2 text-sm text-muted">Nothing found. Try another spelling or type coordinates.</p>}
        </div>
      )}
    </div>
  );
}
