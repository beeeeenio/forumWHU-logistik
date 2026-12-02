import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PERMISSIONS, PERMISSION_KEYS, buildHubCatalog, filterKnownPermissions, hasPermission, MOVEMENT_PERMISSION, IMPORT_PERMISSION } from "../../src/lib/permissions.ts";
import { decideResync } from "../../src/integrations/hub/client.ts";

const user = (role: "ADMIN" | "MEMBER" | "VIEWER", hubPermissions?: unknown) => ({ role, hubPermissions });

test("Hub-Katalog (docs/hub-katalog.json) und lokale Liste sind identisch", () => {
  const file = JSON.parse(readFileSync(new URL("../../docs/hub-katalog.json", import.meta.url), "utf8"));
  assert.deepEqual(file, JSON.parse(JSON.stringify(buildHubCatalog())));
});

test("Katalog: Schlüssel eindeutig, Muster bereich.aktion, Texte vorhanden, ADMIN mit all", () => {
  assert.equal(new Set(PERMISSION_KEYS).size, PERMISSION_KEYS.length);
  for (const x of PERMISSIONS) {
    assert.match(x.key, /^[a-z]+\.[a-zA-Z]+$/);
    assert.ok(x.label.length > 3 && x.hint.length > 10, x.key);
    assert.ok(x.defaultRoles.includes("ADMIN"), `${x.key}: ADMIN darf immer`);
  }
  assert.equal(buildHubCatalog().roles.find((r) => r.key === "ADMIN")?.all, true);
});

test("Rollen-Voreinstellung = bisheriges Verhalten (Betrachter nur ansehen, Mitglied alles außer Personen, Admin alles)", () => {
  const viewerDenied = ["movements.receive", "articles.create", "plans.create", "inventory.count", "imports.stock", "attachments.add", "users.view", "movements.void", "locations.edit"] as const;
  for (const k of viewerDenied) assert.equal(hasPermission(user("VIEWER"), k, false), false, k);
  for (const k of ["stock.view", "journal.view", "reports.view", "locations.qr", "deposit.view", "plans.view", "articles.view", "locations.view", "attachments.view", "imports.template", "inventory.history"] as const) assert.equal(hasPermission(user("VIEWER"), k, false), true, k);
  for (const x of PERMISSIONS) {
    assert.equal(hasPermission(user("ADMIN"), x.key, false), true, x.key);
    assert.equal(hasPermission(user("MEMBER"), x.key, false), !x.key.startsWith("users.") && x.key !== "data.wipe", x.key);
  }
});

test("data.wipe: nur ADMIN, auch nicht per Hub-Recht an andere", () => {
  assert.equal(hasPermission(user("ADMIN"), "data.wipe", false), true);
  assert.equal(hasPermission(user("ADMIN", []), "data.wipe", true), true);
  for (const hub of [false, true]) {
    assert.equal(hasPermission(user("MEMBER", ["data.wipe"]), "data.wipe", hub), false);
    assert.equal(hasPermission(user("VIEWER", ["data.wipe"]), "data.wipe", hub), false);
  }
  assert.deepEqual(PERMISSIONS.find((x) => x.key === "data.wipe")?.defaultRoles, ["ADMIN"]);
});

test("Hub aktiv: ADMIN alles, sonst nur gewährte Rechte; Entzug wirkt sofort", () => {
  assert.equal(hasPermission(user("ADMIN", []), "movements.void", true), true);
  assert.equal(hasPermission(user("MEMBER", ["stock.view"]), "stock.view", true), true);
  assert.equal(hasPermission(user("MEMBER", ["stock.view"]), "movements.receive", true), false); // Rolle allein reicht nicht
  assert.equal(hasPermission(user("MEMBER", ["movements.receive"]), "movements.receive", true), true);
  assert.equal(hasPermission(user("MEMBER", ["movements.receive"]), "movements.void", true), false);
  assert.equal(hasPermission(user("VIEWER", ["movements.void"]), "movements.void", true), true); // Einzelrecht über Rolle hinaus
});

test("Schalter aus oder nie synchronisiert (null): nur die Rolle zählt", () => {
  assert.equal(hasPermission(user("MEMBER", []), "movements.receive", false), true); // Schalter aus ignoriert gespeicherte Rechte
  assert.equal(hasPermission(user("MEMBER", null), "movements.receive", true), true);
  assert.equal(hasPermission(user("MEMBER", undefined), "movements.receive", true), true);
  assert.equal(hasPermission(user("VIEWER", null), "movements.receive", true), false);
  assert.equal(hasPermission(user("MEMBER", "kaputt"), "movements.receive", true), true); // ungültiger Wert = wie null
});

test("Filter: nur bekannte Schlüssel, ohne Doppelte; kein Array = null", () => {
  assert.deepEqual(filterKnownPermissions(["stock.view", "gibt.es.nicht", 5, "stock.view", null]), ["stock.view"]);
  assert.deepEqual(filterKnownPermissions([]), []);
  assert.equal(filterKnownPermissions(undefined), null);
  assert.equal(filterKnownPermissions("x"), null);
});

test("Entzug im Nachsync: gespeicherte, gefilterte Rechte ersetzen die alten", () => {
  const known = (v: unknown) => filterKnownPermissions(v);
  const a = decideResync({ status: "granted", role: "MEMBER", permissions: ["stock.view", "unbekannt"], email: null, displayName: null }, { role: "MEMBER", permissions: ["stock.view", "movements.void"] }, known);
  assert.deepEqual(a, { action: "update", role: "MEMBER", permissions: ["stock.view"] });
});

test("Zuordnungen Buchungsart und Importart zu Rechten sind vollständig und gültig", () => {
  for (const k of ["RECEIPT", "TRANSFER", "CONSUME", "RETURN", "WRITE_OFF", "ADJUST"] as const) assert.ok(PERMISSION_KEYS.includes(MOVEMENT_PERMISSION[k]));
  for (const k of ["stock", "articles", "locations", "suppliers"] as const) assert.ok(PERMISSION_KEYS.includes(IMPORT_PERMISSION[k]));
});

// Umgehungen verhindern: keine direkten Rollenvergleiche und kein ungeprüfter Zugriff in Seiten, Aktionen und API-Routen
function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) { const p = join(dir, f); if (statSync(p).isDirectory()) walk(p, out); else if (/\.(ts|tsx)$/.test(f)) out.push(p); }
  return out;
}
test("Durchsetzung: keine Rollenvergleiche außerhalb der zentralen Prüfung, jede Aktion und Route prüft ein Recht", () => {
  const root = fileURLToPath(new URL("../../src/", import.meta.url));
  const files = walk(root).filter((f) => !f.includes("/generated/"));
  const allowedRole = ["lib/permissions.ts", "lib/roles.ts", "services/users.ts", "integrations/hub/client.ts"];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    if (allowedRole.some((a) => f.endsWith(a))) continue;
    assert.ok(!/\b(canWrite|isAdmin|requireWriter|requireAdminPage)\b/.test(src), `${f}: alter Rollen-Check`);
    assert.ok(!/\.role\s*[!=]==/.test(src), `${f}: direkter Rollenvergleich`);
    assert.ok(!/actionUser\(\s*"(write|admin)"/.test(src), `${f}: alter actionUser-Aufruf`);
  }
  const guarded = files.filter((f) => /app\/actions\/|app\/api\/(attachments|movements|export|import)\//.test(f));
  assert.ok(guarded.length >= 10);
  for (const f of guarded) assert.ok(/actionUser\(/.test(readFileSync(f, "utf8")), `${f}: keine Rechteprüfung`);
});
