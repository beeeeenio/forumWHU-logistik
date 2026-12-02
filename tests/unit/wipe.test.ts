import { test } from "node:test";
import assert from "node:assert/strict";
import { checkWipeConfirmation, wipeTiming, WIPE_COUNTDOWN_MS, WIPE_TOKEN_TTL_MS, isEmptyCounts, type WipeCounts } from "../../src/lib/domain/wipe.ts";
import { eventWhere, parseEventParam } from "../../src/lib/event-filter.ts";

test("Bestätigung: Wort exakt, E-Mail ohne Beachtung der Schreibweise", () => {
  assert.equal(checkWipeConfirmation("ALLES-LOESCHEN", "A@X.de", "a@x.de").ok, true);
  assert.equal(checkWipeConfirmation("alles-loeschen", "a@x.de", "a@x.de").ok, false);
  assert.equal(checkWipeConfirmation("ALLES-LOESCHEN", "b@x.de", "a@x.de").ok, false);
  assert.equal(checkWipeConfirmation("", "", "a@x.de").ok, false);
});

test("Zeitfenster: erst nach 15 s, höchstens 5 min, nur einmal", () => {
  const created = new Date("2026-12-02T10:00:00Z");
  const t = { readyAt: new Date(created.getTime() + WIPE_COUNTDOWN_MS), expiresAt: new Date(created.getTime() + WIPE_TOKEN_TTL_MS), usedAt: null, cancelledAt: null };
  assert.deepEqual(wipeTiming(t, created), { state: "wait", secondsLeft: 15 });
  assert.deepEqual(wipeTiming(t, new Date(created.getTime() + 14_001)), { state: "wait", secondsLeft: 1 });
  assert.deepEqual(wipeTiming(t, new Date(created.getTime() + 15_000)), { state: "ready" });
  assert.deepEqual(wipeTiming(t, new Date(created.getTime() + WIPE_TOKEN_TTL_MS)), { state: "expired" });
  assert.deepEqual(wipeTiming({ ...t, usedAt: created }, new Date(created.getTime() + 20_000)), { state: "used" });
  assert.deepEqual(wipeTiming({ ...t, cancelledAt: created }, new Date(created.getTime() + 20_000)), { state: "cancelled" });
  assert.equal(WIPE_COUNTDOWN_MS, 15_000);
  assert.equal(WIPE_TOKEN_TTL_MS, 300_000);
});

test("leer erkennen", () => {
  const z: WipeCounts = { movements: 0, attachments: 0, plans: 0, importDrafts: 0, articles: 0, locations: 0, suppliers: 0, events: 0 };
  assert.equal(isEmptyCounts(z), true);
  assert.equal(isEmptyCounts({ ...z, plans: 1 }), false);
});

test("Event-Filter: Standard alle, none = ohne Event, ungültig ignoriert", () => {
  const id = "01990000-0000-7000-8000-000000000001";
  assert.equal(parseEventParam(undefined), undefined);
  assert.equal(parseEventParam("quatsch"), undefined);
  assert.equal(parseEventParam("none"), "none");
  assert.equal(parseEventParam(id), id);
  assert.deepEqual(eventWhere(undefined), {});
  assert.deepEqual(eventWhere("none"), { eventId: null });
  assert.deepEqual(eventWhere(id), { eventId: id });
});
