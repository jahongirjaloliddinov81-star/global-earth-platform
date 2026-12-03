"use client";
import { useState } from "react";
import { useApi } from "@/lib/api";
import { DATASETS, type DatasetId } from "@/lib/datasets";
import { FIELD, FIELD_START, FIELDS } from "@/lib/fields";
import { GIBS, GIBS_BY_ID, gibsDate, gibsLatest } from "@/lib/gibs";
import { DEFAULT_PREFS, set, setPrefs, useStore } from "@/lib/store";
import type { Dataset } from "@/lib/types";
import type { Health } from "@/server/upstream";
import { flyTo } from "@/map/controller";
import { LANGUAGES, useT } from "@/i18n";
import { goTo } from "@/ui/Search";
import { ago, Async, Block, Empty, Row, useNow, utcText } from "@/ui/bits";
import { Account } from "./Account";
import { Intro } from "./shared";

// ─── Satellite ────────────────────────────────────────────────────────────

export function Satellite() {
  const gibs = useStore((s) => s.gibs);
  const time = useStore((s) => s.time);
  const opacity = useStore((s) => s.gibsOpacity);
  const now = useNow();
  const g = gibs ? GIBS_BY_ID[gibs] : undefined;
  const want = time == null ? null : new Date(time).toISOString().slice(0, 10);
  return (
    <>
      <Intro title="Seen from orbit">Daily images from NASA. Each is stitched from passes hours apart, so nothing here is live video. Move the timeline to change the day.</Intro>
      <ul>
        {GIBS.map((l) => (
          <li key={l.id}><button aria-pressed={gibs === l.id} onClick={() => set({ gibs: gibs === l.id ? null : l.id, field: null })} className={`-mx-2 w-[calc(100%+16px)] rounded-md px-2 py-2 text-left hover:bg-raised/70 ${gibs === l.id ? "bg-raised" : ""}`}>
            <span className="flex items-baseline justify-between gap-3"><span className="text-[13.5px]">{l.label}</span><span className="num shrink-0 text-[12px] text-muted">{l.resolution}</span></span>
            <span className="block text-[12.5px] text-muted">{l.about}</span>
          </button></li>
        ))}
      </ul>
      {g && now > 0 && (
        <div className="mt-5"><Block title={g.label}>
          <dl>
            <Row label="Image day">{gibsDate(g, want, now)}{g.yearly ? " (whole year)" : ""}</Row>
            <Row label="Available">{g.from} to {gibsLatest(g, now)}</Row>
            <Row label="Instrument">{g.instrument}</Row>
            <Row label="Resolution">{g.resolution}</Row>
            <Row label="Credit">NASA EOSDIS GIBS</Row>
          </dl>
          {want && want > gibsLatest(g, now) && <p className="mt-2 text-[12.5px] text-warn">No image exists yet for {want}. Showing {gibsLatest(g, now)}.</p>}
          <label className="mt-2 flex items-center gap-3 text-[13px] text-soft">Opacity<input type="range" className="flex-1" min={0.1} max={1} step={0.05} value={opacity} onChange={(e) => set({ gibsOpacity: Number(e.target.value) })} /></label>
        </Block></div>
      )}
    </>
  );
}

// ─── Time machine ─────────────────────────────────────────────────────────

/** Documented events, each inside the archive of the layer it opens. */
const MOMENTS = [
  { name: "Hurricane Ian nears Florida", when: "2022-09-28T12:00:00Z", field: "wind", lat: 26, lon: -82, zoom: 4 },
  { name: "European heatwave", when: "2022-07-19T15:00:00Z", field: "temperature", lat: 50, lon: 2, zoom: 3.4 },
  { name: "Typhoon Hinnamnor", when: "2022-08-31T12:00:00Z", field: "pressure", lat: 25, lon: 133, zoom: 3.6 },
  { name: "El Niño peak, sea temperature", when: "2023-12-15T12:00:00Z", field: "sstanom", lat: 0, lon: -130, zoom: 1.8 },
];

export function TimeMachine() {
  const field = useStore((s) => s.field);
  const gibs = useStore((s) => s.gibs);
  const time = useStore((s) => s.time);
  const now = useNow();
  const def = field ? FIELD[field] : undefined;
  return (
    <>
      <Intro title="Any hour, any day">Choose a layer, then use the timeline below the Earth. Each dataset moves in its own real steps, and nothing is invented in between.</Intro>
      <label className="block text-[13px] text-soft">Layer
        <select className="field mt-1 w-full" value={field ?? ""} onChange={(e) => set({ field: e.target.value || null, gibs: null })}>
          <option value="">No data layer</option>
          {FIELDS.filter((f) => f.dataset !== "aurora").map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      </label>
      <div className="mt-5">
        <Block title="Real moments">
          <ul>{MOMENTS.map((m) => <li key={m.name}><button className="-mx-2 w-[calc(100%+16px)] rounded-md px-2 py-2 text-left hover:bg-raised/70" onClick={() => { set({ field: m.field, gibs: null, time: Date.parse(m.when) }); flyTo(m.lat, m.lon, m.zoom); }}><span className="block text-[13.5px]">{m.name}</span><span className="num text-[12px] text-muted">{utcText(m.when)}, {FIELD[m.field]!.label.toLowerCase()}</span></button></li>)}</ul>
        </Block>
        <Block title="What this layer covers">
          {def ? (
            <dl>
              <Row label="Dataset">{DATASETS[def.dataset].name}</Row>
              <Row label="Starts">{FIELD_START[def.dataset] ?? "current only"}</Row>
              <Row label="Steps">{DATASETS[def.dataset].temporal}</Row>
              <Row label="Showing">{time == null ? "the newest available" : utcText(time)}</Row>
            </dl>
          ) : gibs ? <p className="text-[13px] text-soft">Satellite image: {GIBS_BY_ID[gibs]?.label}, one per day from {GIBS_BY_ID[gibs]?.from}.</p> : <p className="text-[13px] text-soft">With no layer, the timeline moves the Sun.</p>}
        </Block>
        {time != null && now > 0 && <button className="btn" onClick={() => set({ time: null })}>Return to now</button>}
      </div>
    </>
  );
}

// ─── Data center ──────────────────────────────────────────────────────────

interface Status { cacheEntries: number; providers: { id: DatasetId; health: Health; credential: "none" | "configured" | "missing" | "optional" }[] }

export function DataCenter() {
  const r = useApi<Status>("/api/status", 15_000);
  const now = useNow();
  const [q, setQ] = useState("");
  return (
    <>
      <Intro title="Where the data comes from">Every dataset in ATMOSPHERE, with its licence and how it is doing on this server since it started.</Intro>
      <Async of={r} height={500}>{(d) => {
        const bad = d.providers.filter((p) => p.health.lastFailure && p.health.lastFailure > (p.health.lastSuccess ?? ""));
        const idle = d.providers.filter((p) => !p.health.requests);
        const list = d.providers.filter((p) => { const x = DATASETS[p.id]; return `${x.provider} ${x.name}`.toLowerCase().includes(q.toLowerCase()); });
        return (
          <>
            <dl className="border-t border-line pt-3">
              <Row label="Datasets">{d.providers.length}</Row>
              <Row label="Answering">{d.providers.length - bad.length - idle.length}</Row>
              <Row label="Failing">{bad.length ? <span className="text-bad">{bad.map((p) => DATASETS[p.id].provider).join(", ")}</span> : "none"}</Row>
              <Row label="Not requested yet">{idle.length}</Row>
              <Row label="Responses in cache">{d.cacheEntries}</Row>
            </dl>
            <input type="search" aria-label="Filter datasets" placeholder="Filter datasets" className="field my-4 w-full" value={q} onChange={(e) => setQ(e.target.value)} />
            <ul>{list.map(({ id, health: h, credential }) => {
              const x: Dataset = DATASETS[id];
              const failing = bad.some((b) => b.id === id);
              // Imagery and bundled files never pass through this server.
              const direct = id === "gibs" || id === "geography" || id === "plates";
              const state = direct ? (id === "gibs" ? "Loaded by the browser" : "Bundled") : failing ? "Failing" : h.requests ? "Answering" : "Not requested yet";
              return (
                <li key={id} className="border-t border-line"><details>
                  <summary className="flex items-baseline justify-between gap-3 rounded py-2.5"><span><span className="block text-[13.5px]">{x.name}</span><span className="text-[12px] text-muted">{x.provider}</span></span><span className={`shrink-0 text-[12.5px] ${failing ? "text-bad" : state === "Answering" ? "text-good" : "text-muted"}`}>{state}</span></summary>
                  <dl className="mb-3 rounded-md bg-deep px-3 py-1.5 text-[12.5px]">
                    {!direct && <>
                      <Row label="Last success">{h.lastSuccess && now ? ago(h.lastSuccess, now) : "never"}</Row>
                      <Row label="Newest data">{h.lastDataTime ? utcText(h.lastDataTime) : "not applicable"}</Row>
                      <Row label="Latency">{h.latencyMs == null ? "—" : `${h.latencyMs} ms`}</Row>
                      <Row label="Requests, cache hits">{h.requests}, {h.cacheHits}</Row>
                      <Row label="Failures, rate limited">{h.failures}, {h.rateLimited}</Row>
                      {h.lastError && <Row label="Last error">{h.lastError}{h.lastFailure && now ? `, ${ago(h.lastFailure, now)}` : ""}</Row>}
                      <Row label="Kept for">{x.ttl >= 86400 ? `${Math.round(x.ttl / 86400)} days` : x.ttl >= 3600 ? `${x.ttl / 3600} h` : `${Math.round(x.ttl / 60)} min`}</Row>
                    </>}
                    <Row label="Class">{x.classification.toLowerCase()}</Row>
                    <Row label="Key">{credential === "none" ? "not needed" : credential === "configured" ? "configured" : credential === "missing" ? "missing" : "optional, not set"}</Row>
                    <Row label="Coverage">{x.coverage}</Row><Row label="Resolution">{x.spatial}</Row><Row label="Period">{x.temporal}</Row><Row label="Updates">{x.updates}</Row><Row label="Licence">{x.license}</Row><Row label="Credit">{x.attribution}</Row>
                    <a className="link my-1.5 inline-block" href={x.url} target="_blank" rel="noreferrer">Provider page</a>
                  </dl>
                </details></li>
              );
            })}</ul>
            {!list.length && <Empty>No dataset matches that filter.</Empty>}
          </>
        );
      }}</Async>
    </>
  );
}

// ─── Settings ─────────────────────────────────────────────────────────────

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <fieldset className="border-t border-line py-4">
      <legend className="float-left w-full pb-2 text-[13px] text-soft">{label}</legend>
      <div className="clear-both flex flex-wrap gap-1.5">{options.map(([v, l]) => <button key={v} className="btn" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}</div>
    </fieldset>
  );
}

export function Settings() {
  const t = useT();
  const p = useStore((s) => s.prefs);
  const units = (x: Partial<typeof p.units>) => setPrefs({ units: { ...p.units, ...x } });
  return (
    <>
      <Intro title={t("settings")}>Saved in this browser. An account is only needed to sync between devices.</Intro>
      <Choice label="Language" value={p.lang} options={LANGUAGES.map((l) => [l.id, l.name])} onChange={(lang) => setPrefs({ lang })} />
      {p.lang !== "en" && <p className="pb-4 text-[12.5px] text-muted">Menus and controls are translated. Panel text is still in English.</p>}
      <Choice label="Temperature" value={p.units.temp} options={[["C", "Celsius"], ["F", "Fahrenheit"]]} onChange={(temp) => units({ temp })} />
      <Choice label="Wind speed" value={p.units.wind} options={[["ms", "m/s"], ["kmh", "km/h"], ["mph", "mph"], ["kn", "knots"]]} onChange={(wind) => units({ wind })} />
      <Choice label="Distance, rain and pressure" value={p.units.system} options={[["metric", "Metric"], ["imperial", "Imperial"]]} onChange={(system) => units({ system })} />
      <Choice label="Timeline clock" value={p.clock} options={[["device", "My time zone"], ["utc", "UTC"]]} onChange={(clock) => setPrefs({ clock })} />
      <Choice label="Motion" value={p.motion} options={[["auto", "Follow my system"], ["reduced", "Reduce motion"]]} onChange={(motion) => setPrefs({ motion })} />
      <Account />
      <Block title={t("saved")}>
        {p.favorites.length ? <ul>{p.favorites.map((f) => <li key={f.name + f.lat} className="row"><button className="!text-ink hover:underline" onClick={() => goTo({ ...f, type: "place" })}>{f.name}</button><button className="text-[12.5px] text-muted hover:text-ink" aria-label={`Remove ${f.name}`} onClick={() => setPrefs({ favorites: p.favorites.filter((x) => x !== f) })}>Remove</button></li>)}</ul> : <Empty>Use the star beside a place name to keep it here.</Empty>}
      </Block>
      <Block title="Favourite layers">
        {p.favoriteFields.length ? <div className="flex flex-wrap gap-1.5">{p.favoriteFields.map((id) => <button key={id} className="btn" onClick={() => set({ field: id })}>{FIELD[id]?.short}</button>)}</div> : <Empty>Layers you mark as favourites appear here.</Empty>}
      </Block>
      <Block title="Stored data"><div className="flex flex-wrap gap-1.5"><button className="btn" disabled={!p.history.length} onClick={() => setPrefs({ history: [] })}>Clear search history</button><button className="btn" onClick={() => setPrefs({ ...DEFAULT_PREFS, favorites: p.favorites, favoriteFields: p.favoriteFields, history: p.history })}>Reset settings</button></div></Block>
    </>
  );
}
