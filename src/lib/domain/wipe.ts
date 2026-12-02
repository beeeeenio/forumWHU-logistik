// Regeln für „Alles leeren“: rein (ohne Datenbank), getestet in tests/unit/wipe.test.ts. Der Server erzwingt sie bei jedem Ausführen.

export const WIPE_PHRASE = "ALLES-LOESCHEN";
/** So lange muss zwischen „Start“ und „Ausführen“ mindestens vergehen (serverseitig geprüft). */
export const WIPE_COUNTDOWN_MS = 15_000;
/** So lange ist ein Start gültig, danach muss neu gestartet werden. */
export const WIPE_TOKEN_TTL_MS = 5 * 60_000;

/** Wort exakt (Großbuchstaben) und die eigene Anmelde-E-Mail (Groß-/Kleinschreibung egal). */
export function checkWipeConfirmation(phrase: string, email: string, ownNormalizedEmail: string): { ok: true } | { ok: false; error: string } {
  if (phrase.trim() !== WIPE_PHRASE) return { ok: false, error: `Bitte genau ${WIPE_PHRASE} eingeben.` };
  if (email.trim().toLowerCase() !== ownNormalizedEmail.trim().toLowerCase()) return { ok: false, error: "Die E-Mail-Adresse passt nicht zu deiner Anmeldung." };
  return { ok: true };
}

export interface WipeTokenState { readyAt: Date; expiresAt: Date; usedAt: Date | null; cancelledAt: Date | null }

export type WipeTiming =
  | { state: "wait"; secondsLeft: number }
  | { state: "ready" }
  | { state: "expired" | "used" | "cancelled" };

export function wipeTiming(t: WipeTokenState, now: Date): WipeTiming {
  if (t.usedAt) return { state: "used" };
  if (t.cancelledAt) return { state: "cancelled" };
  if (now >= t.expiresAt) return { state: "expired" };
  if (now < t.readyAt) return { state: "wait", secondsLeft: Math.ceil((t.readyAt.getTime() - now.getTime()) / 1000) };
  return { state: "ready" };
}

export const WIPE_TABLES = ["movements", "attachments", "plans", "importDrafts", "articles", "locations", "suppliers", "events"] as const;
export type WipeCounts = Record<(typeof WIPE_TABLES)[number], number>;
export const WIPE_LABEL: Record<keyof WipeCounts, string> = {
  movements: "Buchungen", attachments: "Anhänge", plans: "Pläne", importDrafts: "Import-Entwürfe", articles: "Artikel", locations: "Lagerorte", suppliers: "Lieferanten", events: "Events",
};
export const isEmptyCounts = (c: WipeCounts) => WIPE_TABLES.every((k) => c[k] === 0);
