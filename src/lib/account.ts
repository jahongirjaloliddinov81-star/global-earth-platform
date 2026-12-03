"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getState, readPrefs, set, subscribe, type Prefs, type SavedPlace } from "./store";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const accountsAvailable = Boolean(url && key);

let client: Promise<SupabaseClient> | null = null;
/** The library is only downloaded by people who use an account. */
export const supabase = () => (client ??= import("@supabase/supabase-js").then((m) => m.createClient(url!, key!)));

/** True when this browser has a stored session, without loading the library to find out. */
export function hasSession() {
  try { return Object.keys(localStorage).some((k) => k.startsWith("sb-") && k.endsWith("-auth-token")); } catch { return false; }
}

const samePlace = (a: SavedPlace, b: SavedPlace) => Math.abs(a.lat - b.lat) < 1e-4 && Math.abs(a.lon - b.lon) < 1e-4;
/** First sync on a device: the account's settings win, and nothing saved on either side is lost. */
export function mergePrefs(local: Prefs, remote: Prefs): Prefs {
  const places = (a: SavedPlace[], b: SavedPlace[]) => [...a, ...b.filter((x) => !a.some((y) => samePlace(x, y)))];
  return {
    ...remote,
    favorites: places(remote.favorites, local.favorites),
    favoriteFields: [...new Set([...remote.favoriteFields, ...local.favoriteFields])],
    history: local.history, // recent searches stay on the device they were made on
  };
}

export type SyncState = { status: "off" | "syncing" | "synced" | "error"; email: string | null; error: string | null };
let sync: SyncState = { status: "off", email: null, error: null };
const subs = new Set<() => void>();
export const syncState = { get: () => sync, subscribe: (f: () => void) => { subs.add(f); return () => void subs.delete(f); } };
const report = (s: Partial<SyncState>) => { sync = { ...sync, ...s }; subs.forEach((f) => f()); };

let stop: (() => void) | null = null;
let started = false;

async function push(db: SupabaseClient, userId: string) {
  const prefs = { ...getState().prefs, history: [] };
  const { error } = await db.from("user_settings").upsert({ user_id: userId, prefs, updated_at: new Date().toISOString() });
  report(error ? { status: "error", error: "Could not save to your account. Changes are still kept in this browser." } : { status: "synced", error: null });
}

async function begin(db: SupabaseClient, userId: string, email: string | null) {
  stop?.();
  report({ status: "syncing", email, error: null });
  const { data, error } = await db.from("user_settings").select("prefs").maybeSingle();
  // Never push after a failed read: that would overwrite the account with this device's copy.
  if (error) return report({ status: "error", error: "Could not read your account. Changes are kept in this browser." });
  if (data) set({ prefs: mergePrefs(getState().prefs, readPrefs(JSON.stringify(data.prefs))) });
  await push(db, userId);
  let last = getState().prefs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const off = subscribe(() => {
    if (getState().prefs === last) return;
    last = getState().prefs;
    clearTimeout(timer);
    timer = setTimeout(() => void push(db, userId), 1500);
  });
  stop = () => { off(); clearTimeout(timer); stop = null; };
}

/** Start following the signed-in user. Safe to call more than once. */
export async function startSync() {
  if (!accountsAvailable || started) return;
  started = true;
  const db = await supabase();
  let current: string | null = null;
  db.auth.onAuthStateChange((_event, session) => {
    const user = session?.user ?? null;
    if ((user?.id ?? null) === current) return;
    current = user?.id ?? null;
    // Supabase calls must not run inside this callback, or its lock deadlocks.
    setTimeout(() => {
      if (user) void begin(db, user.id, user.email ?? null);
      else { stop?.(); report({ status: "off", email: null, error: null }); }
    });
  });
}

export async function deleteCloudCopy(): Promise<string | null> {
  const db = await supabase();
  const { data } = await db.auth.getUser();
  if (!data.user) return "You are signed out.";
  stop?.();
  const { error } = await db.from("user_settings").delete().eq("user_id", data.user.id);
  if (error) return "Could not delete it. Try again.";
  await db.auth.signOut();
  return null;
}
