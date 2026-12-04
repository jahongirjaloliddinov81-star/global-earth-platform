"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { accountsAvailable, deleteCloudCopy, startSync, supabase, syncState } from "@/lib/account";
import { tr, trAny } from "@/i18n/text";
import { Block } from "@/ui/bits";

const STATUS = { off: "", syncing: "Syncing", synced: "Saved places and settings are synced", error: "" };

export function Account() {
  const s = useSyncExternalStore(syncState.subscribe, syncState.get, syncState.get);
  const [mode, setMode] = useState<"in" | "up">("in");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  // Also finishes the visit from a confirmation email, which lands on this page.
  useEffect(() => { void startSync(); }, []);
  if (!accountsAvailable) return null;

  async function submit(form: FormData) {
    setBusy(true);
    setNote(null);
    const credentials = { email: String(form.get("email")), password: String(form.get("password")) };
    try {
      const { auth } = await supabase();
      if (mode === "in") {
        const { error } = await auth.signInWithPassword(credentials);
        if (error) setNote({ bad: true, text: error.code === "email_not_confirmed" ? "Open the link in the confirmation email first." : "That email and password do not match an account." });
      } else {
        const { data, error } = await auth.signUp({ ...credentials, options: { emailRedirectTo: `${location.origin}/settings` } });
        if (error) setNote({ bad: true, text: error.message });
        else if (!data.session) setNote({ bad: false, text: "Check your email and open the link to finish." });
      }
    } catch {
      setNote({ bad: true, text: "Could not reach the account service. Try again." });
    }
    setBusy(false);
  }

  return (
    <Block title="Account (optional)">
      {s.email ? (
        <>
          <p className="text-[13.5px]">{s.email}</p>
          <p role="status" className={`text-[12.5px] ${s.error ? "text-bad" : "text-muted"}`}>{s.error ? trAny(s.error) : tr(STATUS[s.status])}</p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <button className="btn" onClick={async () => { await (await supabase()).auth.signOut(); }}>{tr("Sign out")}</button>
            <button className="btn" onClick={async () => { const e = await deleteCloudCopy(); setNote(e ? { bad: true, text: e } : { bad: false, text: "The synced copy is deleted. This browser keeps its own." }); }}>{tr("Delete synced copy")}</button>
          </div>
        </>
      ) : (
        <form action={submit} className="space-y-2.5">
          <p className="text-[12.5px] text-muted">{tr("Sign in to have saved places and settings on every device. Everything else works without an account.")}</p>
          <label className="block text-[12.5px] text-soft">{tr("Email")}<input name="email" type="email" required autoComplete="email" className="field mt-1 w-full" /></label>
          <label className="block text-[12.5px] text-soft">{tr("Password")}<input name="password" type="password" required minLength={mode === "up" ? 8 : undefined} autoComplete={mode === "up" ? "new-password" : "current-password"} className="field mt-1 w-full" /></label>
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn" data-on="true" disabled={busy}>{mode === "in" ? tr("Sign in") : tr("Create account")}</button>
            <button type="button" className="link text-[13px]" onClick={() => { setMode(mode === "in" ? "up" : "in"); setNote(null); }}>{mode === "in" ? tr("Create an account") : tr("I have an account")}</button>
          </div>
        </form>
      )}
      {note && <p role="status" className={`mt-2 text-[12.5px] ${note.bad ? "text-bad" : "text-soft"}`}>{trAny(note.text)}</p>}
    </Block>
  );
}
