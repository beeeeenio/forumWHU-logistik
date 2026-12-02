import { test } from "node:test";
import assert from "node:assert/strict";
import { createHubHealth, decideLogin, decideResync, hubConfigFrom, mapHubRole, queryHubAccess } from "../../src/integrations/hub/client.ts";

const cfg = { url: "https://hub.example", toolKey: "logistik", apiKey: "k", maxStaleMs: 3_600_000 };
const reply = (status: number, body: unknown) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const user = { id: "u", email: "a@b.de", displayName: "Anna", isHubAdmin: false };

test("Schalter: nur mit enabled=true und allen drei Werten aktiv", () => {
  const all = { HUB_ACCESS_ENABLED: "true", HUB_URL: "https://hub.example/", HUB_TOOL_KEY: "logistik", HUB_API_KEY: "k" };
  assert.deepEqual(hubConfigFrom(all), cfg);
  assert.equal(hubConfigFrom({ ...all, HUB_ACCESS_ENABLED: "false" }), null);
  assert.equal(hubConfigFrom({ ...all, HUB_ACCESS_ENABLED: undefined }), null);
  for (const k of ["HUB_URL", "HUB_TOOL_KEY", "HUB_API_KEY"]) assert.equal(hubConfigFrom({ ...all, [k]: "" }), null);
  assert.equal(hubConfigFrom({}), null);
});

test("Rollenmapping: Hub-Schlüssel = lokale Rolle, Unbekanntes = null", () => {
  assert.equal(mapHubRole("ADMIN"), "ADMIN");
  assert.equal(mapHubRole("MEMBER"), "MEMBER");
  assert.equal(mapHubRole("VIEWER"), "VIEWER");
  assert.equal(mapHubRole("SYSTEM_ADMIN"), null);
  assert.equal(mapHubRole(null), null);
});

test("Zugang gewährt: Rolle und Name aus der Antwort, Schlüssel nur im Header", async () => {
  let seen: { url: string; auth: string } | undefined;
  const f = async (url: string, init: { headers: Record<string, string> }) => {
    seen = { url, auth: init.headers.Authorization };
    return { ok: true, status: 200, json: async () => ({ hasAccess: true, role: "VIEWER", permissions: [], user }) };
  };
  const r = await queryHubAccess(cfg, { oid: "o1", email: "a@b.de" }, f as never);
  assert.deepEqual(r, { status: "granted", role: "VIEWER", permissions: [], email: "a@b.de", displayName: "Anna" });
  assert.equal(seen!.auth, "Bearer k");
  assert.ok(seen!.url.startsWith("https://hub.example/api/v1/access?tool=logistik&oid=o1") && !seen!.url.includes("apiKey") && !/[?&]key=/.test(seen!.url));
});

test("hasAccess=false und unbekannte Rolle: Login verweigert (hub_denied)", async () => {
  const denied = await queryHubAccess(cfg, { oid: "o" }, reply(200, { hasAccess: false, role: null, permissions: [] }) as never);
  assert.deepEqual(decideLogin(denied), { ok: false, reason: "hub_denied" });
  const odd = await queryHubAccess(cfg, { oid: "o" }, reply(200, { hasAccess: true, role: "SYSTEM_ADMIN", permissions: [], user }) as never);
  assert.deepEqual(decideLogin(odd), { ok: false, reason: "hub_denied" });
});

test("Hub-Ausfall (401, 500, Netzfehler, Müll, Timeout): fail closed beim Login", async () => {
  const bad = [reply(401, {}), reply(500, {}), reply(200, "x"), reply(200, null), async () => { throw new Error("net"); }];
  for (const f of bad) assert.deepEqual(decideLogin(await queryHubAccess(cfg, { oid: "o" }, f as never)), { ok: false, reason: "hub_unavailable" });
  const hang = (_u: string, init: { signal: AbortSignal }) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(new Error("abort"))));
  assert.equal((await queryHubAccess(cfg, { oid: "o" }, hang as never, 20)).status, "unavailable");
  assert.equal((await queryHubAccess(cfg, {}, reply(200, {}) as never)).status, "unavailable");
});

const cur = (role: "ADMIN" | "MEMBER" | "VIEWER", permissions: string[] | null = null) => ({ role, permissions });
const grant = (role: "ADMIN" | "MEMBER" | "VIEWER", permissions: string[] | null) => ({ status: "granted" as const, role, permissions, email: null, displayName: null });

test("Nachsync: Zugang weg = sperren, Rolle oder Rechte anders = übernehmen, Hub weg = nichts", () => {
  assert.deepEqual(decideResync({ status: "denied" }, cur("MEMBER")), { action: "deactivate" });
  assert.deepEqual(decideResync(grant("ADMIN", null), cur("MEMBER")), { action: "update", role: "ADMIN", permissions: null });
  assert.deepEqual(decideResync(grant("MEMBER", null), cur("MEMBER")), { action: "none" });
  assert.deepEqual(decideResync({ status: "unavailable" }, cur("VIEWER")), { action: "none" });
  // Rechte: Entzug eines Einzelrechts wird übernommen, gleiche Menge (andere Reihenfolge) nicht
  assert.deepEqual(decideResync(grant("MEMBER", ["a"]), cur("MEMBER", ["a", "b"])), { action: "update", role: "MEMBER", permissions: ["a"] });
  assert.deepEqual(decideResync(grant("MEMBER", ["b", "a"]), cur("MEMBER", ["a", "b"])), { action: "none" });
  // Erstmals Rechte bekommen (vorher null) = Änderung
  assert.deepEqual(decideResync(grant("MEMBER", ["a"]), cur("MEMBER", null)), { action: "update", role: "MEMBER", permissions: ["a"] });
});

test("Schalter aus: keine Konfiguration, also kein Hub-Aufruf (altes Verhalten)", () => {
  assert.equal(hubConfigFrom({ HUB_ACCESS_ENABLED: "false", HUB_URL: "https://h", HUB_TOOL_KEY: "t", HUB_API_KEY: "k" }), null);
});

import { readFileSync } from "node:fs";
import { HUB_MANAGED_MESSAGE, hubOrigin } from "../../src/integrations/hub/client.ts";

test("Hub-Hinweis und Link: nur der Origin der Hub-Adresse", () => {
  assert.equal(HUB_MANAGED_MESSAGE, "Personen und Rechte werden im Hub verwaltet.");
  assert.equal(hubOrigin("https://hub.example/pfad?x=1"), "https://hub.example");
  assert.equal(hubOrigin("kein url"), null);
});

test("Hub-Dienste nutzen die gesperrte Personenverwaltung nicht; diese ist gesperrt", () => {
  const hubAuth = readFileSync(new URL("../../src/services/hub-auth.ts", import.meta.url), "utf8");
  assert.ok(!/services\/users|from "\.\/users"/.test(hubAuth));
  const users = readFileSync(new URL("../../src/services/users.ts", import.meta.url), "utf8");
  for (const fn of ["createUser", "setRole", "setActive", "signOutEverywhere"]) {
    const body = users.slice(users.indexOf(`export async function ${fn}`));
    assert.ok(body.slice(0, 400).includes("hubBlock()"), fn);
  }
});

test("HUB_MAX_STALE_MINUTES: Standard 60, gültige Werte übernommen, Unsinn = Standard", () => {
  const base = { HUB_ACCESS_ENABLED: "true", HUB_URL: "https://h", HUB_TOOL_KEY: "t", HUB_API_KEY: "k" };
  assert.equal(hubConfigFrom(base)!.maxStaleMs, 3_600_000);
  assert.equal(hubConfigFrom({ ...base, HUB_MAX_STALE_MINUTES: "15" })!.maxStaleMs, 900_000);
  for (const bad of ["0", "-5", "abc", "", "99999"]) assert.equal(hubConfigFrom({ ...base, HUB_MAX_STALE_MINUTES: bad })!.maxStaleMs, 3_600_000, bad);
});

test("Hub-Ausfall: nach der Obergrenze ohne erfolgreiche Antwort fail closed, jede gültige Antwort setzt zurück", () => {
  let t = 1_000_000;
  const h = createHubHealth(() => t, 60 * 60_000);
  assert.equal(h.isStale(), false); // Neustart = frischer Stand
  t += 59 * 60_000; h.record({ status: "unavailable" });
  assert.equal(h.isStale(), false); // kurzer Ausfall: letzter Stand gilt
  t += 2 * 60_000; h.record({ status: "unavailable", http: 503 });
  assert.equal(h.isStale(), true); // 61 Minuten still
  h.record({ status: "denied" }); // auch "kein Zugang" ist eine gültige Hub-Antwort
  assert.equal(h.isStale(), false);
  t += 61 * 60_000;
  assert.equal(h.isStale(), true);
  h.record({ status: "granted", role: "VIEWER", permissions: null, email: null, displayName: null });
  assert.equal(h.isStale(), false);
});

test("HTTP 401: Meldung höchstens einmal pro Stunde; andere Fehler melden nichts", () => {
  let t = 0;
  const h = createHubHealth(() => t, 60 * 60_000);
  assert.equal(h.record({ status: "unavailable", http: 503 }), false);
  assert.equal(h.record({ status: "unavailable", http: 401 }), true);
  t += 30 * 60_000;
  assert.equal(h.record({ status: "unavailable", http: 401 }), false);
  t += 31 * 60_000;
  assert.equal(h.record({ status: "unavailable", http: 401 }), true);
  assert.equal(h.record({ status: "denied" }), false);
});

test("401 vom Hub wird als Ausfall mit Statuscode gemeldet (Login bleibt fail closed)", async () => {
  const r = await queryHubAccess(cfg, { oid: "o" }, reply(401, {}) as never);
  assert.deepEqual(r, { status: "unavailable", http: 401 });
  assert.deepEqual(decideLogin(r), { ok: false, reason: "hub_unavailable" });
});

test("Sitzungsprüfung nutzt die Obergrenze: bei Stillstand wird sofort nachgefragt, bei weiterem Schweigen enden die Sitzungen", () => {
  const session = readFileSync(new URL("../../src/lib/session.ts", import.meta.url), "utf8");
  assert.ok(/due \|\| hubIsStale\(\)/.test(session));
  const svc = readFileSync(new URL("../../src/services/hub-auth.ts", import.meta.url), "utf8");
  assert.ok(/status === "unavailable" && hubHealth\(cfg\)\.isStale\(\)/.test(svc) && svc.includes("session.deleteMany"));
});
