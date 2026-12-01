// Anbindung an den forumWHU-Hub: "Darf diese Person in dieses Tool, und mit welcher Rolle?"
// Reine Logik ohne Datenbank und ohne server-only, damit sie mit injiziertem fetch getestet werden kann.
// Es wird nie der Schlüssel oder eine Antwort des Hubs geloggt.

export type HubConfig = { url: string; toolKey: string; apiKey: string };
export type LocalRole = "ADMIN" | "MEMBER" | "VIEWER";

export const HUB_TIMEOUT_MS = 3000;

/** Hub aktiv nur mit HUB_ACCESS_ENABLED=true UND allen drei Werten. Sonst null = Verhalten wie bisher. */
export function hubConfigFrom(e: Record<string, string | undefined>): HubConfig | null {
  if (e.HUB_ACCESS_ENABLED !== "true") return null;
  const url = e.HUB_URL?.trim().replace(/\/+$/, "");
  const toolKey = e.HUB_TOOL_KEY?.trim();
  const apiKey = e.HUB_API_KEY?.trim();
  if (!url || !toolKey || !apiKey) return null;
  return { url, toolKey, apiKey };
}

/** Rollenschlüssel des Hubs sind exakt die lokalen Rollen. Unbekannte Rolle = kein Zugang (fail closed). */
export function mapHubRole(role: unknown): LocalRole | null {
  return role === "ADMIN" || role === "MEMBER" || role === "VIEWER" ? role : null;
}

export type HubResult =
  | { status: "granted"; role: LocalRole; email: string | null; displayName: string | null }
  | { status: "denied" }
  | { status: "unavailable" };

type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal; cache: "no-store" }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export async function queryHubAccess(cfg: HubConfig, who: { oid?: string | null; email?: string | null }, fetchImpl: FetchLike = fetch as unknown as FetchLike, timeoutMs = HUB_TIMEOUT_MS): Promise<HubResult> {
  if (!who.oid && !who.email) return { status: "unavailable" };
  const q = new URLSearchParams({ tool: cfg.toolKey });
  if (who.oid) q.set("oid", who.oid);
  if (who.email) q.set("email", who.email);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${cfg.url}/api/v1/access?${q}`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) return { status: "unavailable" }; // u. a. 401 (falscher Schlüssel), 429, 5xx
    const body = (await res.json()) as { hasAccess?: unknown; role?: unknown; user?: { email?: unknown; displayName?: unknown } } | null;
    if (!body || typeof body.hasAccess !== "boolean") return { status: "unavailable" };
    if (!body.hasAccess) return { status: "denied" };
    const role = mapHubRole(body.role);
    if (!role) return { status: "denied" };
    return {
      status: "granted",
      role,
      email: typeof body.user?.email === "string" ? body.user.email : null,
      displayName: typeof body.user?.displayName === "string" ? body.user.displayName : null,
    };
  } catch {
    return { status: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

export type ResyncAction = { action: "none" } | { action: "deactivate" } | { action: "setRole"; role: LocalRole };

/** Nachsynchronisieren laufender Sitzungen: Zugang weg = sperren, Rolle anders = übernehmen, Hub nicht erreichbar = nichts ändern. */
export function decideResync(result: HubResult, currentRole: LocalRole): ResyncAction {
  if (result.status === "unavailable") return { action: "none" };
  if (result.status === "denied") return { action: "deactivate" };
  return result.role === currentRole ? { action: "none" } : { action: "setRole", role: result.role };
}

export type LoginDecision = { ok: true; role: LocalRole; email: string | null; displayName: string | null } | { ok: false; reason: "hub_denied" | "hub_unavailable" };

export function decideLogin(result: HubResult): LoginDecision {
  if (result.status === "granted") return { ok: true, role: result.role, email: result.email, displayName: result.displayName };
  return { ok: false, reason: result.status === "denied" ? "hub_denied" : "hub_unavailable" };
}

export const HUB_MANAGED_MESSAGE = "Personen und Rechte werden im Hub verwaltet.";

/** Nur der Origin der Hub-Adresse (für den Link in der Oberfläche). */
export function hubOrigin(url: string): string | null {
  try { return new URL(url).origin; } catch { return null; }
}
