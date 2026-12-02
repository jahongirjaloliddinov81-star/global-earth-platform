"use client";

import type { ReactNode } from "react";
import { SOURCES, type DataKind, type SourceId } from "@/lib/sources";
import type { Loaded } from "@/lib/use-data";

const KIND_TEXT: Record<DataKind, string> = {
  OBSERVED: "Observed",
  MODELLED: "Model output",
  FORECAST: "Forecast",
  REANALYSIS: "Reanalysis",
  SATELLITE: "Satellite",
  ESTIMATED: "Estimate",
  EVENT: "Published event",
};

const KIND_HELP: Record<DataKind, string> = {
  OBSERVED: "Measured or reported directly",
  MODELLED: "Calculated by a numerical model, not measured here",
  FORECAST: "A prediction from a numerical model",
  REANALYSIS: "History rebuilt by combining observations and a model",
  SATELLITE: "Derived from satellite instruments",
  ESTIMATED: "Derived or interpolated",
  EVENT: "An event reported by an official service",
};

/** Says where numbers come from, what kind they are and when they apply. Shown with every data block. */
export function Provenance({ source, kind, children }: { source: SourceId; kind?: DataKind; children?: ReactNode }) {
  const s = SOURCES[source];
  const k = kind ?? s.kind;
  return (
    <p className="text-xs leading-relaxed text-muted">
      <span title={KIND_HELP[k]} className="mr-1.5 rounded-sm border border-line px-1 py-px text-ink">
        {KIND_TEXT[k]}
      </span>
      <a href={s.url} target="_blank" rel="noreferrer" className="underline decoration-line underline-offset-2 hover:text-ink">
        {s.name}
      </a>
      {children && <>. {children}</>}
    </p>
  );
}

/** Shows loading and failure the same way everywhere, then the content. */
export function Resource<T>({
  state, what, children,
}: { state: Loaded<T> & { retry: () => void }; what: string; children: (data: T) => ReactNode }) {
  return (
    <>
      {state.loading && <p role="status" className="py-3 text-sm text-muted">Loading {what}</p>}
      {state.error && (
        <div role="alert" className="my-2 border-l-2 border-warn pl-3 text-sm">
          <p>{state.data ? `Could not refresh ${what}. Showing the last good data.` : `Could not load ${what}.`}</p>
          <p className="text-muted">{state.error}</p>
          <button type="button" onClick={state.retry} className="mt-1 text-accent underline underline-offset-2">Try again</button>
        </div>
      )}
      {state.data && children(state.data)}
    </>
  );
}

export function Facts({ items, columns = 2 }: { items: [string, ReactNode][]; columns?: 1 | 2 }) {
  return (
    <dl className={`grid gap-x-5 ${columns === 2 ? "grid-cols-2" : ""}`}>
      {items.map(([name, value]) => (
        <div key={name} className="flex items-baseline justify-between gap-2 border-b border-line/60 py-1.5">
          <dt className="text-sm text-muted">{name}</dt>
          <dd className="text-right text-sm">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1.5 text-sm">
      {label}
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-accent" />
    </label>
  );
}

export function Slider({
  label, value, min, max, step, text, onChange,
}: { label: string; value: number; min: number; max: number; step: number; text: string; onChange: (value: number) => void }) {
  return (
    <label className="block py-1.5 text-sm">
      <span className="flex justify-between"><span>{label}</span><span className="text-muted">{text}</span></span>
      <input
        type="range" value={value} min={min} max={max} step={step} aria-valuetext={text}
        onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-accent"
      />
    </label>
  );
}

export function Choice<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T; options: readonly (readonly [T, string])[]; onChange: (value: T) => void }) {
  return (
    <fieldset className="py-2">
      <legend className="mb-1.5 text-sm text-muted">{label}</legend>
      <div className="flex rounded-md border border-line bg-deep p-0.5">
        {options.map(([id, name]) => (
          <button
            key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
            className={`min-h-8 flex-1 rounded-sm px-2 text-sm ${value === id ? "bg-raised text-ink" : "text-muted hover:text-ink"}`}
          >
            {name}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export const Heading = ({ children }: { children: ReactNode }) => <h3 className="mt-5 mb-1 text-sm font-semibold">{children}</h3>;
