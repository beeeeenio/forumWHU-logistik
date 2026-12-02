"use client";

import { useState, useTransition } from "react";
import { eventCurrentAction } from "@/app/actions/settings";

export interface EventOption { id: string; name: string }

/** Kopfzeile: aktuelles Event wählen (nur mit Recht; sonst nur Anzeige). Neue Buchungen und Pläne bekommen dieses Event. */
export function EventSwitch({ events, currentId, canSwitch, className }: { events: EventOption[]; currentId: string | null; canSwitch: boolean; className?: string }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const current = events.find((e) => e.id === currentId);
  if (!canSwitch) return current ? <p className={className}>Event: {current.name}</p> : null;
  if (!events.length) return null;
  return (
    <label className={className}>
      <span className="sr-only">Aktuelles Event</span>
      <select
        value={currentId ?? ""}
        disabled={pending}
        aria-label="Aktuelles Event"
        onChange={(e) => start(async () => { const r = await eventCurrentAction(e.target.value); setErr(r.ok ? null : (r.error ?? "Nicht möglich.")); })}
        className="min-h-9 w-full rounded-lg border border-white/15 bg-white/5 px-2 text-xs text-sidebar-fg [&>option]:text-black"
      >
        <option value="">Kein aktuelles Event</option>
        {events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
      </select>
      {err && <span role="alert" className="mt-1 block text-xs text-danger">{err}</span>}
    </label>
  );
}
