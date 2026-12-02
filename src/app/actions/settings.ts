"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { NOT_ALLOWED, fail, type ActionResult } from "@/lib/action-result";
import { rateLimit } from "@/lib/rate-limit";
import { actionUser } from "@/lib/session";
import { archiveEvent, assignUnassigned, createEvent, setCurrentEvent, updateEvent } from "@/services/events";
import { renameValue } from "@/services/taxonomy";
import { cancelWipe, executeWipe, startWipe } from "@/services/wipe";

const id = z.uuid();
const done = (message: string): ActionResult => { revalidatePath("/", "layout"); return { ok: true, message, nonce: Date.now() }; };
const text = (fd: FormData, k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
const throttled = (key: string, limit: number, windowMs: number): ActionResult | null => {
  const r = rateLimit(key, limit, windowMs);
  return r.ok ? null : fail(`Zu viele Versuche. Bitte in ${r.retryAfterSec} Sekunden noch einmal.`);
};

// ── Events ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function eventSaveAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await actionUser("events.manage");
  if (!user) return NOT_ALLOWED;
  const limited = throttled(`event:save:${user.id}`, 60, 60_000);
  if (limited) return limited;
  const eid = text(fd, "id");
  const input = { name: text(fd, "name"), startsOn: text(fd, "startsOn"), endsOn: text(fd, "endsOn") };
  if (eid) {
    if (!id.safeParse(eid).success) return fail("Event nicht gefunden.");
    const r = await updateEvent(user, eid, input);
    return r.ok ? done("Gespeichert.") : fail(r.error);
  }
  const r = await createEvent(user, input, fd.get("current") === "on");
  return r.ok ? done("Event angelegt.") : fail(r.error);
}

export async function eventArchiveAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await actionUser("events.manage");
  if (!user) return NOT_ALLOWED;
  const eid = id.safeParse(fd.get("id"));
  if (!eid.success) return fail("Event nicht gefunden.");
  const r = await archiveEvent(user, eid.data, fd.get("mode") !== "restore");
  return r.ok ? done(fd.get("mode") === "restore" ? "Wiederhergestellt." : "Archiviert.") : fail(r.error);
}

export async function eventAssignAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await actionUser("events.manage");
  if (!user) return NOT_ALLOWED;
  const eid = id.safeParse(fd.get("id"));
  if (!eid.success) return fail("Bitte ein Event wählen.");
  const r = await assignUnassigned(user, eid.data);
  return r.ok ? done(`${r.movements} Buchungen und ${r.plans} Pläne zugeordnet.`) : fail(r.error);
}

/** Aktuelles Event wechseln (Kopfzeile und Einstellungen). eventId leer = kein aktuelles Event. */
export async function eventCurrentAction(eventId: string): Promise<ActionResult> {
  const user = await actionUser("events.switch");
  if (!user) return NOT_ALLOWED;
  const limited = throttled(`event:current:${user.id}`, 30, 60_000);
  if (limited) return limited;
  if (eventId && !id.safeParse(eventId).success) return fail("Event nicht gefunden.");
  const r = await setCurrentEvent(user, eventId || null);
  return r.ok ? done(eventId ? "Aktuelles Event gewechselt." : "Kein aktuelles Event.") : fail(r.error);
}

// ── Kategorien und Einheiten ───────────────────────────────────────────────────────────────────────────────────────────────
export async function renameValueAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await actionUser("catalog.merge");
  if (!user) return NOT_ALLOWED;
  const field = fd.get("field") === "unit" ? "unit" : "category";
  const r = await renameValue(user, field, text(fd, "from"), text(fd, "to"));
  if (!r.ok) return fail(r.error);
  return done(r.merged ? `Zusammengelegt: ${r.count} Artikel.` : `Umbenannt: ${r.count} Artikel.`);
}

// ── Alles leeren ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function wipeStartAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await actionUser("data.wipe");
  if (!user) return NOT_ALLOWED;
  const limited = throttled(`wipe:start:${user.id}`, 5, 15 * 60_000);
  if (limited) return limited;
  const r = await startWipe(user, text(fd, "phrase"), text(fd, "email"));
  if (!r.ok) return fail(r.error);
  revalidatePath("/tool-einstellungen");
  return { ok: true, message: "Gestartet. Nach 15 Sekunden kannst du endgültig löschen – oder abbrechen.", nonce: Date.now() };
}

export async function wipeCancelAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await actionUser("data.wipe");
  if (!user) return NOT_ALLOWED;
  const tid = id.safeParse(fd.get("token"));
  if (!tid.success) return fail("Freigabe nicht gefunden.");
  await cancelWipe(user, tid.data);
  revalidatePath("/tool-einstellungen");
  return { ok: true, message: "Abgebrochen. Es wurde nichts gelöscht.", nonce: Date.now() };
}

export async function wipeExecuteAction(_p: ActionResult | null, fd: FormData): Promise<ActionResult> {
  const user = await actionUser("data.wipe");
  if (!user) return NOT_ALLOWED;
  const limited = throttled(`wipe:exec:${user.id}`, 5, 15 * 60_000);
  if (limited) return limited;
  const tid = id.safeParse(fd.get("token"));
  if (!tid.success) return fail("Freigabe nicht gefunden. Bitte neu starten.");
  const r = await executeWipe(user, tid.data);
  if (!r.ok) return fail(r.error);
  revalidatePath("/", "layout");
  return { ok: true, message: "Alles geleert. Die Seite zeigt jetzt „leer“.", nonce: Date.now() };
}
