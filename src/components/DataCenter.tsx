"use client";

import { SOURCES } from "@/lib/sources";
import { ago } from "@/lib/units";
import { useJson } from "@/lib/use-data";
import { Resource } from "./parts";

interface Status {
  checkedAt: string;
  checks: { id: string; ok: boolean; status: number; ms: number }[];
}

export default function DataCenter({ now, run }: { now: number; run: { run: string; publishedAt: string | null } | null }) {
  const state = useJson<Status>("/api/status", 300_000);
  const checks = state.data?.checks;
  return (
    <>
      <Resource state={state} what="source checks, up to 15 seconds">
        {(d) => (
          <p className="text-sm">
            {d.checks.filter((c) => c.ok).length} of {d.checks.length} sources answered, checked {ago(d.checkedAt, now)}.
          </p>
        )}
      </Resource>
      {run && (
        <p className="mt-1 text-sm text-muted">
          Weather model run {run.run.slice(0, 4)}-{run.run.slice(4, 6)}-{run.run.slice(6, 8)} {run.run.slice(8)}:00 UTC
          {run.publishedAt && `, published ${ago(run.publishedAt, now)}`}.
        </p>
      )}
      <ul className="mt-2">
        {Object.values(SOURCES).map((s) => {
          const c = checks?.find((x) => x.id === s.id);
          return (
            <li key={s.id} className="border-t border-line/60">
              <details className="py-2 text-sm">
                <summary className="flex items-center gap-2">
                  <span aria-hidden className={`size-2 shrink-0 rounded-full ${!c ? "bg-line" : c.ok ? "bg-good" : "bg-bad"}`} />
                  <span className="flex-1">{s.name}</span>
                  <span className="text-xs text-muted">{!c ? "Checking" : c.ok ? `${c.ms} ms` : c.status ? `Error ${c.status}` : "No answer"}</span>
                </summary>
                <dl className="mt-2 space-y-1 pl-4 text-xs text-muted">
                  {[["Data", s.dataset], ["Updates", s.cadence], ["Coverage", s.coverage], ["Detail", s.resolution], ["Licence", s.license]].map(([k, v]) => (
                    <div key={k}><dt className="inline text-ink">{k}: </dt><dd className="inline">{v}</dd></div>
                  ))}
                  <a href={s.url} target="_blank" rel="noreferrer" className="inline-block text-accent underline underline-offset-2">Documentation</a>
                </dl>
              </details>
            </li>
          );
        })}
      </ul>
    </>
  );
}
