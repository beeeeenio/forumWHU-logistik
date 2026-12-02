"use client";

import { Archive, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { eventArchiveAction, eventAssignAction, eventSaveAction, renameValueAction, wipeCancelAction, wipeExecuteAction, wipeStartAction } from "@/app/actions/settings";
import { WIPE_PHRASE } from "@/lib/domain/wipe";
import { ActionForm, SubmitButton } from "./action-form";

export interface EventValues { id?: string; name?: string; startsOn?: string; endsOn?: string }

export function EventForm({ values = {}, canSwitch = false }: { values?: EventValues; canSwitch?: boolean }) {
  return (
    <ActionForm action={eventSaveAction} className="grid gap-3 sm:grid-cols-2" keepOnSuccess={Boolean(values.id)}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <label className="sm:col-span-2"><span className="label">Name</span><input name="name" required minLength={2} maxLength={80} defaultValue={values.name} className="field" placeholder="z. B. forumWHU 2027" /></label>
      <label><span className="label">Beginn (optional)</span><input type="date" name="startsOn" defaultValue={values.startsOn} className="field" /></label>
      <label><span className="label">Ende (optional)</span><input type="date" name="endsOn" defaultValue={values.endsOn} className="field" /></label>
      {!values.id && canSwitch && <label className="flex min-h-11 items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="current" className="size-6" />Gleich als aktuelles Event setzen</label>}
      <div className="sm:col-span-2"><SubmitButton>Speichern</SubmitButton></div>
    </ActionForm>
  );
}

export function EventArchiveButton({ id, archived }: { id: string; archived: boolean }) {
  return (
    <ActionForm action={eventArchiveAction} keepOnSuccess>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="mode" value={archived ? "restore" : "archive"} />
      <SubmitButton className="btn-secondary btn-sm">{archived ? <><RotateCcw className="size-3.5" />Wiederherstellen</> : <><Archive className="size-3.5" />Archivieren</>}</SubmitButton>
    </ActionForm>
  );
}

export function AssignForm({ events, movements, plans }: { events: { id: string; name: string }[]; movements: number; plans: number }) {
  return (
    <ActionForm action={eventAssignAction} keepOnSuccess confirm="Alle Buchungen und Pläne ohne Event diesem Event zuordnen? Der Bestand ändert sich dadurch nicht.">
      <p className="mb-3 text-sm text-muted-foreground">{movements} Buchungen und {plans} Pläne haben noch kein Event. Schon zugeordnete bleiben unverändert.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-48 flex-1"><span className="label">Zuordnen zu</span><select name="id" className="field" required defaultValue="">{<option value="" disabled>– Event wählen –</option>}{events.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
        <SubmitButton className="btn-secondary">Zuordnen</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Umbenennen; ein vorhandener Name legt beide zusammen. */
export function RenameForm({ field, value, options }: { field: "category" | "unit"; value: string; options: string[] }) {
  const list = `${field}-opts-${value}`;
  return (
    <ActionForm action={renameValueAction} keepOnSuccess confirm="Alle betroffenen Artikel ändern? Gibt es den neuen Namen schon, werden beide zusammengelegt.">
      <input type="hidden" name="field" value={field} />
      <input type="hidden" name="from" value={value} />
      <div className="flex flex-wrap items-center gap-2">
        <input name="to" list={list} required maxLength={field === "unit" ? 40 : 60} defaultValue={value} className="field min-w-40 flex-1" aria-label={`Neuer Name für ${value}`} />
        <datalist id={list}>{options.filter((o) => o !== value).map((o) => <option key={o} value={o} />)}</datalist>
        <SubmitButton className="btn-secondary btn-sm">Umbenennen / zusammenlegen</SubmitButton>
      </div>
    </ActionForm>
  );
}

// ── Alles leeren ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export function WipeStartForm() {
  return (
    <ActionForm action={wipeStartAction} className="space-y-3">
      <label><span className="label">Zur Bestätigung „{WIPE_PHRASE}“ eingeben</span><input name="phrase" required autoComplete="off" autoCapitalize="characters" spellCheck={false} className="field" /></label>
      <label><span className="label">Deine Anmelde-E-Mail-Adresse</span><input name="email" type="email" required autoComplete="off" className="field" /></label>
      <SubmitButton className="btn-secondary text-danger" pendingText="Starte …">Start</SubmitButton>
    </ActionForm>
  );
}

/** Countdown: Der Server gibt die Restzeit mit; ausgeführt wird erst, wenn der Server selbst „freigegeben“ sagt. */
export function WipePending({ token, secondsLeft, minutesValid }: { token: string; secondsLeft: number; minutesValid: number }) {
  const [left, setLeft] = useState(secondsLeft);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((x) => x - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <div className="space-y-3 rounded-xl border border-danger/40 p-4">
      <p className="font-medium text-danger" role="status">{left > 0 ? `Noch ${left} Sekunden, dann kannst du endgültig löschen.` : "Bereit. Das Löschen ist endgültig."}</p>
      <p className="text-xs text-muted-foreground">Die Freigabe gilt noch etwa {minutesValid} Minuten und nur einmal.</p>
      <div className="flex flex-wrap gap-2">
        <ActionForm action={wipeExecuteAction} keepOnSuccess>
          <input type="hidden" name="token" value={token} />
          <SubmitButton className="btn-primary !bg-danger" pendingText="Lösche …">{left > 0 ? `Warten (${left})` : "Jetzt alles endgültig löschen"}</SubmitButton>
        </ActionForm>
        <ActionForm action={wipeCancelAction} keepOnSuccess>
          <input type="hidden" name="token" value={token} />
          <SubmitButton className="btn-secondary">Abbrechen</SubmitButton>
        </ActionForm>
      </div>
    </div>
  );
}
