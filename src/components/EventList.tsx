"use client";

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import type { EarthEvent } from "@/lib/events";
import { SOURCES } from "@/lib/sources";
import { ago, formatTime, show, type Units } from "@/lib/units";

const LEVEL_COLOR = { red: "bg-bad", orange: "bg-warn", green: "bg-good" } as const;
const PAGE = 40;

export default function EventList({
  events, selectedId, now, units, onOpen,
}: { events: EarthEvent[]; selectedId: string | null; now: number; units: Units; onOpen: (event: EarthEvent) => void }) {
  const [shown, setShown] = useState(PAGE);
  if (!events.length) return <p className="py-3 text-sm text-muted">No events match these filters.</p>;
  return (
    <>
      <ul>
        {events.slice(0, shown).map((e) => {
          const open = e.id === selectedId;
          return (
            <li key={e.id} className={`border-b border-line/60 ${open ? "-mx-2 rounded-md bg-raised px-2" : ""}`}>
              <button type="button" aria-expanded={open} onClick={() => onOpen(e)} className="flex w-full items-start gap-2.5 py-2 text-left">
                {e.magnitude !== undefined ? (
                  <span className="w-8 shrink-0 text-lg leading-6 font-medium">{e.magnitude.toFixed(1)}</span>
                ) : (
                  <span aria-hidden className={`mt-1.5 size-2.5 shrink-0 rounded-full ${e.level ? LEVEL_COLOR[e.level] : "bg-muted"}`} />
                )}
                <span className="min-w-0 text-sm">
                  {e.title}
                  <span className="block text-xs text-muted">
                    {e.magnitude === undefined && <>{e.category}{e.level && `, ${e.level} alert`}, </>}
                    {ago(e.magnitude !== undefined ? e.start : e.updated, now)}
                  </span>
                </span>
              </button>
              {open && (
                <div className="space-y-1 pb-3 text-sm">
                  {e.severity && <p>{e.severity}</p>}
                  {e.depthKm !== undefined && <p>Depth {show("depth", e.depthKm, units)}</p>}
                  {e.tsunami && <p className="text-warn">USGS links this event to tsunami information. Check your official warning service.</p>}
                  <p className="text-muted">
                    {e.magnitude !== undefined ? formatTime(e.start, units) : `${formatTime(e.start, units, "day")} to ${formatTime(e.updated, units, "day")}`}
                    {e.status && `, ${e.status === "reviewed" ? "reviewed by a seismologist" : "automatic, may change"}`}
                  </p>
                  <a href={e.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent underline underline-offset-2">
                    {SOURCES[e.source].name} report <ExternalLink aria-hidden className="size-3.5" />
                  </a>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {events.length > shown && (
        <button type="button" onClick={() => setShown(shown + PAGE)} className="mt-2 w-full rounded-md border border-line py-2 text-sm hover:bg-raised">
          Show more ({events.length - shown} left)
        </button>
      )}
    </>
  );
}
