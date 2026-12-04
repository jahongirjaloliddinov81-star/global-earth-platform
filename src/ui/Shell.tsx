"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { hasSession, startSync } from "@/lib/account";
import { useApi } from "@/lib/api";
import { SECTIONS, sectionFromPath } from "@/lib/sections";
import { applySection, fromQuery, getState, readPrefs, set, toQuery, useStore } from "@/lib/store";
import { createMap, getView, mapReady, openEvent, resetView, resting, setPadding, toggleTilt, zoomBy } from "@/map/controller";
import type { EventsResponse } from "@/server/events";
import { useT } from "@/i18n";
import { languageVersion, setLanguage, tr, trAny } from "@/i18n/text";
import { Ground } from "./Ground";
import { Icon } from "./Icon";
import { Legend, Readout } from "./Legend";
import { MapMenu } from "./MapMenu";
import { Search } from "./Search";
import { Timeline } from "./Timeline";
import { ago, useNow } from "./bits";

const media = (q: string) => (f: () => void) => { const m = matchMedia(q); m.addEventListener("change", f); return () => m.removeEventListener("change", f); };
const useMedia = (q: string) => useSyncExternalStore(media(q), () => matchMedia(q).matches, () => false);

export function Shell({ children }: { children: ReactNode }) {
  const t = useT();
  const path = usePathname();
  const section = sectionFromPath(path);
  const lang = useStore((s) => s.prefs.lang);
  useSyncExternalStore(languageVersion.subscribe, languageVersion.get, () => 0); // draws everything below again once a dictionary has arrived
  const selection = useStore((s) => s.selection);
  const holder = useRef<HTMLDivElement>(null);
  const ready = useSyncExternalStore(mapReady.subscribe, mapReady.get, () => "loading" as const);
  const tilted = useSyncExternalStore(resting.subscribe, () => (resting.get()?.pitch ?? 0) > 10, () => false);
  const phone = useMedia("(max-width: 759px)");
  const tablet = useMedia("(max-width: 1139px)");
  const [nav, setNav] = useState(false);
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState(true);
  const [tall, setTall] = useState(false);
  const first = useRef(true);

  // Start once: preferences, then whatever the link asks for, then the Earth.
  useEffect(() => {
    let prefs = null;
    try { prefs = localStorage.getItem("atmosphere.prefs"); } catch { /* storage blocked: defaults */ }
    const link = fromQuery(location.search, Date.now());
    set({ prefs: readPrefs(prefs) });
    applySection(sectionFromPath(location.pathname) === "explore" ? "" : location.pathname.slice(1));
    set(link.patch);
    if (hasSession()) void startSync();
    let stop: (() => void) | undefined, gone = false;
    createMap(holder.current!, link.view ?? (link.patch.selection ? { ...link.patch.selection, zoom: 4 } : null)).then((f) => { if (gone) f(); else stop = f; }, (e) => { console.error(e); if (!gone) mapReady.set("failed"); });
    return () => { gone = true; stop?.(); };
  }, []);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    applySection(section === "explore" ? "" : section);
  }, [section]);

  useEffect(() => {
    document.documentElement.lang = lang;
    void setLanguage(lang).catch(() => { /* offline: English until the next visit */ });
  }, [lang]);
  useEffect(() => { if (lang !== "en") document.title = section === "explore" ? "ATMOSPHERE" : `${t(section)} | ATMOSPHERE`; });

  // Picking a place is a request for information: bring the panel back if it was hidden.
  const [seen, setSeen] = useState(selection);
  if (seen !== selection) { setSeen(selection); if (selection) setPanel(true); }

  const panelW = phone || !panel ? 0 : tablet ? 340 : 400;
  useEffect(() => {
    if (ready !== "ready") return;
    setPadding(phone ? { left: 0, right: 0, top: 56, bottom: panel ? Math.round(innerHeight * 0.42) : 130 } : { left: tablet ? 56 : 176, right: panelW, top: 56, bottom: 110 });
  }, [ready, phone, tablet, panelW, panel]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setMenu(false); setNav(false); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  const navList = (compact: boolean) => (
    <ul className="space-y-px">
      {SECTIONS.map((s) => (
        <li key={s.id}>
          <Link href={s.path} aria-current={s.id === section ? "page" : undefined} title={compact ? t(s.id) : undefined} onClick={() => { setNav(false); setPanel(true); }}
            className={`flex min-h-9 items-center gap-3 rounded-md px-2.5 text-[13.5px] transition-colors ${s.id === section ? "bg-raised/90 text-ink [&_svg]:text-accent" : "text-soft hover:bg-raised/50 hover:text-ink"} ${s.id === "time-machine" ? "mt-3" : ""}`}>
            <Icon name={s.id} className="shrink-0" />{compact ? <span className="sr-only">{t(s.id)}</span> : t(s.id)}
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="fixed inset-0 overflow-hidden">
      <a href="#panel" className="btn absolute left-2 top-2 z-50 -translate-y-20 bg-panel focus:translate-y-0">{t("skip")}</a>
      <div ref={holder} className="earth !absolute inset-0" style={{ "--panel": `${panelW}px` } as CSSProperties} role="application" aria-label={tr("Interactive Earth. Use arrow keys to move and plus or minus to zoom.")} />
      {ready === "unsupported" && (
        <div className="absolute inset-0 grid place-items-center bg-space p-8 text-center">
          <div className="max-w-sm"><h2 className="text-lg font-semibold">{tr("The 3D Earth needs WebGL 2")}</h2><p className="mt-2 text-soft">{tr("This browser or device does not offer it. Search, forecasts, charts and event lists still work in the panel.")}</p></div>
        </div>
      )}
      {ready === "failed" && (
        <div role="alert" className="absolute inset-0 grid place-items-center p-8 text-center">
          <div className="max-w-sm"><h2 className="text-lg font-semibold">{tr("The Earth could not be downloaded")}</h2><p className="mt-2 text-soft">{tr("The connection keeps dropping. Search, forecasts and lists still work in the panel.")}</p><button className="btn mt-4" onClick={() => location.reload()}>{t("retry")}</button></div>
        </div>
      )}
      {ready === "loading" && <div aria-hidden="true" className="poster"><i /></div>}
      {ready === "loading" && <p role="status" className="breathe pointer-events-none absolute inset-0 grid place-items-center text-muted">{t("loading")}</p>}

      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex h-14 items-center gap-3 px-3 [&>*]:pointer-events-auto [&_.icon-btn]:text-ink [&_.icon-btn]:[filter:drop-shadow(0_0_2px_#050914)_drop-shadow(0_0_3px_#050914)]">
        {phone && <button className="icon-btn" aria-label={t("menu")} aria-expanded={nav} onClick={() => setNav(!nav)}><Icon name={nav ? "close" : "menu"} /></button>}
        <Link href="/" className="rounded px-1 text-[15px] font-semibold tracking-[0.14em] [text-shadow:0_0_6px_#050914,0_1px_3px_#050914] max-sm:sr-only">ATMOSPHERE</Link>
        <div className="!pointer-events-none flex min-w-0 flex-1 justify-center [&>*]:pointer-events-auto" style={phone ? undefined : { paddingRight: Math.max(0, panelW - 260) }}><Search /></div>
        <Alerts />
        <Share />
        {!phone && <button className="icon-btn" aria-label={t("fullscreen")} title={t("fullscreen")} onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen?.(); }}><Icon name="full" /></button>}
      </header>

      {!phone && <nav aria-label={tr("Sections")} className={`glass absolute left-2 top-16 z-10 max-h-[calc(100%-76px)] overflow-y-auto rounded-lg p-1 ${tablet ? "w-12" : "w-[168px]"}`}>{navList(tablet)}</nav>}
      {phone && nav && <nav aria-label={tr("Sections")} className="glass absolute inset-x-2 top-14 z-40 max-h-[75vh] overflow-y-auto rounded-lg p-2">{navList(false)}</nav>}

      <div className="pointer-events-none absolute z-10 flex flex-col gap-2 [&>*]:pointer-events-auto" style={phone ? { left: 8, right: 8, bottom: panel ? "calc(42vh + 8px)" : 56 } : { left: tablet ? 64 : 184, right: panelW + 12, bottom: 12 }}>
        <div className="!pointer-events-none flex items-end justify-between gap-3">
          <div className="pointer-events-auto w-[300px] max-w-[calc(100%-52px)] space-y-2"><Ground /><Legend /></div>
          <div className="pointer-events-auto relative flex flex-col items-end gap-1.5">
            {!phone && <Readout />}
            {menu && <div className="glass absolute bottom-0 right-12 z-30 max-h-[min(70vh,640px)] w-[290px] overflow-y-auto rounded-lg p-4 shadow-2xl"><MapMenu /></div>}
            <div className="glass flex flex-col rounded-lg">
              <button className="icon-btn" aria-label={`${t("map")}, ${t("layers")}`} title={`${t("map")}, ${t("layers")}`} aria-expanded={menu} onClick={() => setMenu(!menu)}><Icon name="layers" /></button>
              <button className="icon-btn" aria-label={t("zoomIn")} onClick={() => zoomBy(1)}><Icon name="plus" /></button>
              <button className="icon-btn" aria-label={t("zoomOut")} onClick={() => zoomBy(-1)}><Icon name="minus" /></button>
              <button className="icon-btn text-[12.5px] font-semibold" aria-label={t("tilt")} title={t("tilt")} aria-pressed={tilted} onClick={toggleTilt}>3D</button>
              <button className="icon-btn" aria-label={t("reset")} title={t("reset")} onClick={resetView}><Icon name="explore" /></button>
            </div>
          </div>
        </div>
        {!(phone && panel) && <Timeline />}
      </div>

      <aside id="panel" tabIndex={-1} aria-label={t(section)}
        className={phone ? "absolute inset-x-0 bottom-0 z-20 flex flex-col rounded-t-xl border-t border-line-strong bg-panel" : "absolute bottom-0 right-0 top-0 z-20 flex flex-col border-l border-line bg-panel"}
        style={phone ? { height: panel ? (tall ? "86vh" : "42vh") : 48, transition: "height .25s" } : { width: tablet ? 340 : 400, transform: panel ? undefined : "translateX(100%)", transition: "transform .25s", visibility: panel ? "visible" : "hidden" }}>
        {phone && (
          <div className="flex shrink-0 items-center justify-between border-b border-line pl-4 pr-1">
            <p className="text-[13.5px] font-semibold">{t(section)}</p>
            <div>
              <button className="icon-btn h-11 w-11" aria-label={panel && !tall ? tr("Expand panel") : tr("Raise panel")} disabled={panel && tall} onClick={() => { if (!panel) setPanel(true); else setTall(true); }}><Icon name="up" /></button>
              <button className="icon-btn h-11 w-11" aria-label={tr("Lower panel")} disabled={!panel} onClick={() => { if (tall) setTall(false); else setPanel(false); }}><Icon name="down" /></button>
            </div>
          </div>
        )}
        <div className={`min-h-0 flex-1 overflow-y-auto px-5 pb-10 ${phone ? "pt-4" : "mt-14 pt-2"}`}>{children}</div>
      </aside>
      {!phone && (
        <button className="glass absolute top-16 z-20 grid h-11 w-6 place-items-center rounded-l-md border-r-0 text-soft hover:text-ink" style={{ right: panelW, transition: "right .25s" }} aria-label={panel ? tr("Hide panel") : tr("Show panel")} aria-expanded={panel} aria-controls="panel" onClick={() => setPanel(!panel)}>
          <Icon name={panel ? "forward" : "back"} size={14} />
        </button>
      )}
    </div>
  );
}

function Share() {
  const t = useT();
  const path = usePathname();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <div className="relative">
      <button className="icon-btn" aria-label={t("share")} title={t("share")} onClick={async () => {
        const v = getView();
        const url = `${location.origin}${path}${v ? `?${toQuery(getState(), v)}` : ""}`;
        history.replaceState(null, "", url);
        try { await navigator.clipboard.writeText(url); setState("copied"); } catch { setState("failed"); }
        setTimeout(() => setState("idle"), 3000);
      }}><Icon name="share" /></button>
      <p role="status" className={state === "idle" ? "sr-only" : "glass absolute right-0 top-11 whitespace-nowrap rounded-md px-3 py-1.5 text-[12.5px]"}>{state === "copied" ? t("copied") : state === "failed" ? tr("Copying is blocked. The link is in the address bar.") : ""}</p>
    </div>
  );
}

/** Orange and red alerts only, exactly as GDACS and USGS grade them. */
function Alerts() {
  const t = useT();
  const now = useNow();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const r = useApi<EventsResponse>("/api/events", 300_000);
  const serious = r.data?.data.filter((e) => e.alert === "red" || e.alert === "orange").sort((a, b) => Number(b.alert === "red") - Number(a.alert === "red")) ?? [];
  return (
    <div className="relative">
      <button className="icon-btn relative" aria-label={`${t("alerts")}: ${serious.length}`} title={t("alerts")} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="bell" />
        {serious.length > 0 && <span aria-hidden="true" className="num absolute right-0 top-0 min-w-4 rounded-full bg-warn px-1 text-center text-[10px] font-semibold leading-4 text-space">{serious.length}</span>}
      </button>
      {open && (
        <div className="glass absolute right-0 top-11 z-40 max-h-[60vh] w-[320px] max-w-[92vw] overflow-y-auto rounded-lg p-2 shadow-2xl">
          <h2 className="h px-2 py-1.5">{tr("Orange and red alerts")}</h2>
          {serious.length === 0 && <p className="px-2 pb-2 text-[13px] text-soft">{r.error ? trAny(r.error) : r.loading ? t("loading") : r.data?.sources.some((s) => s.status === "UNAVAILABLE") ? tr("Some alert providers did not answer, so this list may be incomplete.") : tr("No orange or red alerts right now.")}</p>}
          <ul>{serious.map((e) => (
            <li key={e.id}><button className="w-full rounded-md px-2 py-2 text-left hover:bg-raised" onClick={() => { setOpen(false); openEvent(e); router.push("/disasters"); }}>
              <span className="block text-[13.5px]">{trAny(e.title)}</span>
              <span className="text-[12px] text-muted"><span className={e.alert === "red" ? "text-bad" : "text-warn"}>{e.alert === "red" ? tr("Red") : tr("Orange")}</span> {tr("by {a}", { a: e.provider })}{now > 0 && `, ${tr("updated {t}", { t: ago(e.updatedAt ?? e.startedAt, now) })}`}</span>
            </button></li>
          ))}</ul>
        </div>
      )}
    </div>
  );
}

