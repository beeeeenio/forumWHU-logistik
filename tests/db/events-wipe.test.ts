import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { prisma, seed } from "./helpers.ts";
import { bookMovements } from "../../src/services/movements.ts";
import { createPlan } from "../../src/services/plans.ts";
import { stockAt } from "../../src/services/stock.ts";
import { assignUnassigned, archiveEvent, createEvent, currentEventId, setCurrentEvent, updateEvent } from "../../src/services/events.ts";
import { renameValue, listValues } from "../../src/services/taxonomy.ts";
import { cancelWipe, executeWipe, openWipeToken, startWipe, wipeCounts } from "../../src/services/wipe.ts";
import { getJournal, journalWhere } from "../../src/services/reports.ts";
import { getConsumption } from "../../src/services/consumption.ts";
import { WIPE_COUNTDOWN_MS, WIPE_TOKEN_TTL_MS } from "../../src/lib/domain/wipe.ts";

let d: Awaited<ReturnType<typeof seed>>;
before(async () => { d = await seed(); });
after(async () => { await prisma.$disconnect(); });

const receipt = (qty: number) => bookMovements(d.user, [{ kind: "RECEIPT", articleId: d.wasser.id, quantity: qty, toLocationId: d.L004.id }]);

test("Events: ohne aktuelles Event bleibt eventId leer, danach bekommt jede Buchung und jeder Plan das aktuelle", async () => {
  assert.equal(await currentEventId(), null);
  const r0 = await receipt(5);
  assert.ok(r0.ok);
  const a = await createEvent(d.user, { name: "forumWHU 2026", startsOn: "2026-12-01", endsOn: "2026-12-03" }, true);
  assert.ok(a.ok);
  assert.equal(await currentEventId(), a.ok ? a.id : null);
  const r1 = await receipt(7);
  assert.ok(r1.ok);
  const [m0, m1] = await Promise.all([prisma.movement.findUniqueOrThrow({ where: { id: r0.ok ? r0.ids[0] : "" } }), prisma.movement.findUniqueOrThrow({ where: { id: r1.ok ? r1.ids[0] : "" } })]);
  assert.equal(m0.eventId, null); // bestehende Buchung bleibt unberührt
  assert.equal(m1.eventId, a.ok ? a.id : "x");
  const p = await createPlan(d.user, { articleId: d.wasser.id, quantity: 1, state: "FULL", fromLocationId: d.L004.id, toLocationId: d.SH.id, dueAt: new Date(Date.now() + 3600_000), phase: null, note: null });
  assert.ok(p.ok);
  assert.equal((await prisma.plan.findUniqueOrThrow({ where: { id: p.ok ? p.id : "" } })).eventId, a.ok ? a.id : "x");
});

test("Genau ein aktuelles Event (auch in der Datenbank), Wechsel, Archivieren entzieht „aktuell“", async () => {
  const a = await prisma.event.findFirstOrThrow({ where: { active: true } });
  const b = await createEvent(d.user, { name: "forumWHU 2027" }, false);
  assert.ok(b.ok);
  const dup = await createEvent(d.user, { name: "forumwhu 2027" }, false);
  assert.equal(dup.ok, false);
  await assert.rejects(prisma.event.update({ where: { id: b.ok ? b.id : "" }, data: { active: true } })); // Teil-Index: zwei aktive gehen nicht
  assert.ok((await setCurrentEvent(d.user, b.ok ? b.id : null)).ok);
  assert.equal(await prisma.event.count({ where: { active: true } }), 1);
  assert.equal(await currentEventId(), b.ok ? b.id : null);
  assert.ok((await archiveEvent(d.user, b.ok ? b.id : "", true)).ok);
  assert.equal(await currentEventId(), null);
  assert.equal((await setCurrentEvent(d.user, b.ok ? b.id : null)).ok, false); // archiviert
  assert.ok((await setCurrentEvent(d.user, a.id)).ok);
  assert.equal((await updateEvent(d.user, a.id, { name: "x", startsOn: "2026-12-05", endsOn: "2026-12-01" })).ok, false);
  assert.ok((await updateEvent(d.user, a.id, { name: "forumWHU 2026 (Kongress)" })).ok);
  assert.ok(await prisma.auditEvent.findFirst({ where: { action: "event.current" } }));
});

test("Zuordnen: nur Buchungen ohne Event; Bestand und Filter stimmen", async () => {
  const a = await prisma.event.findFirstOrThrow({ where: { active: true } });
  const before = await stockAt(prisma, d.wasser.id, d.L004.id, "FULL");
  const old = await prisma.event.create({ data: { name: "Altes Event" } });
  await prisma.movement.updateMany({ where: { eventId: a.id }, data: { eventId: old.id } });
  const r = await assignUnassigned(d.user, a.id);
  assert.ok(r.ok && r.movements === 1);
  assert.equal(await prisma.movement.count({ where: { eventId: null } }), 0);
  assert.equal(await prisma.movement.count({ where: { eventId: old.id } }), 1); // schon zugeordnete bleiben
  assert.equal(await stockAt(prisma, d.wasser.id, d.L004.id, "FULL"), before); // Bestand rechnet über ALLE Buchungen
  const locations = await prisma.location.findMany();
  assert.equal((await prisma.movement.count({ where: journalWhere({ eventId: old.id }, locations) })), 1);
  assert.equal((await prisma.movement.count({ where: journalWhere({ eventId: "none" }, locations) })), 0);
  assert.equal((await getJournal({})).total, 2);
  const day = new Date().toISOString().slice(0, 10);
  const co = await getConsumption(day, day, false, old.id);
  assert.equal(co.rows[0]?.received, 7); // Auswertung filtert nach Event
  assert.equal((await getConsumption(day, day, false, a.id)).rows[0]?.received, 5);
  assert.equal((await getConsumption(day, day, false)).rows[0]?.received, 12); // Standard: alle
});

test("Kategorien und Einheiten: umbenennen und zusammenlegen mit Audit", async () => {
  await prisma.article.create({ data: { name: "Cola", category: "Getränke", unit: "Kasten" } });
  await prisma.article.create({ data: { name: "Saft", category: "Getraenke", unit: "Kiste" } });
  const r = await renameValue(d.user, "category", "Getraenke", "Getränke");
  assert.ok(r.ok && r.merged && r.count === 1);
  assert.equal((await listValues("category")).find((x) => x.value === "Getränke")?.count, 2);
  const u = await renameValue(d.user, "unit", "Kasten", "Kiste");
  assert.ok(u.ok && u.merged);
  assert.equal((await renameValue(d.user, "unit", "Kasten", "Kiste")).ok, false); // gibt es nicht mehr
  assert.equal((await renameValue(d.user, "unit", "Kiste", "  ")).ok, false);
  assert.ok(await prisma.auditEvent.findFirst({ where: { action: "category.rename" } }));
});

test("Alles leeren: Fehlversuche (Zeit, Person, Recht, Ablauf, Abbruch, Wiederholung)", async () => {
  const t0 = new Date("2030-01-01T10:00:00Z");
  const other = await prisma.user.create({ data: { email: "o@x.de", normalizedEmail: "o@x.de", displayName: "Andere", role: "ADMIN", status: "ACTIVE" } });
  const member = await prisma.user.create({ data: { email: "m@x.de", normalizedEmail: "m@x.de", displayName: "Mitglied", role: "MEMBER", status: "ACTIVE" } });
  assert.equal((await startWipe(d.user, "alles-loeschen", "t@x.de", t0)).ok, false);
  assert.equal((await startWipe(d.user, "ALLES-LOESCHEN", "falsch@x.de", t0)).ok, false);
  assert.equal((await startWipe(member, "ALLES-LOESCHEN", "m@x.de", t0)).ok, false); // kein Recht
  const s = await startWipe(d.user, "ALLES-LOESCHEN", "T@X.de", t0);
  assert.ok(s.ok);
  const tid = s.ok ? s.tokenId : "";
  const early = await executeWipe(d.user, tid, new Date(t0.getTime() + WIPE_COUNTDOWN_MS - 1000)); // Server lehnt vor Ablauf ab
  assert.equal(early.ok, false);
  assert.equal((await executeWipe(other, tid, new Date(t0.getTime() + 20_000))).ok, false); // andere Person
  assert.equal((await executeWipe(member, tid, new Date(t0.getTime() + 20_000))).ok, false);
  assert.equal((await executeWipe(d.user, tid, new Date(t0.getTime() + WIPE_TOKEN_TTL_MS + 1))).ok, false); // abgelaufen
  assert.ok((await wipeCounts()).articles > 0); // nichts passiert
  // Abbrechen
  assert.ok((await cancelWipe(d.user, tid, new Date(t0.getTime() + 5_000))).ok);
  assert.equal((await executeWipe(d.user, tid, new Date(t0.getTime() + 20_000))).ok, false);
  // Neuer Start macht den alten ungültig
  const s1 = await startWipe(d.user, "ALLES-LOESCHEN", "t@x.de", t0);
  const s2 = await startWipe(d.user, "ALLES-LOESCHEN", "t@x.de", t0);
  assert.ok(s1.ok && s2.ok);
  assert.equal((await executeWipe(d.user, s1.ok ? s1.tokenId : "", new Date(t0.getTime() + 20_000))).ok, false);
  await prisma.wipeToken.updateMany({ data: { cancelledAt: new Date() } });
  await prisma.user.deleteMany({ where: { id: { in: [other.id, member.id] } } });
});

test("Alles leeren: eine Transaktion, Personen/Sitzungen/Protokoll bleiben, einmalig, Audit nur mit Zahlen", async () => {
  await prisma.session.create({ data: { tokenHash: "h", userId: d.user.id, expiresAt: new Date(Date.now() + 3600_000) } });
  await prisma.importDraft.create({ data: { userId: d.user.id, kind: "stock", fileName: "x.xlsx", sheets: [] } });
  const mv = await prisma.movement.findFirstOrThrow();
  await prisma.movementAttachment.create({ data: { movementId: mv.id, mime: "application/pdf", filename: "l.pdf", size: 3, data: Buffer.from("abc"), createdById: d.user.id } });
  const before = await wipeCounts();
  assert.ok(before.movements > 0 && before.attachments === 1 && before.events > 0 && before.importDrafts === 1);

  const t0 = new Date("2030-02-01T10:00:00Z");
  const s = await startWipe(d.user, "ALLES-LOESCHEN", "t@x.de", t0);
  assert.ok(s.ok);
  const tid = s.ok ? s.tokenId : "";
  assert.equal((await openWipeToken(d.user, t0))?.id, tid);
  const ok = await executeWipe(d.user, tid, new Date(t0.getTime() + WIPE_COUNTDOWN_MS));
  assert.ok(ok.ok);
  assert.deepEqual(await wipeCounts(), { movements: 0, attachments: 0, plans: 0, importDrafts: 0, articles: 0, locations: 0, suppliers: 0, events: 0 });
  assert.equal(await prisma.user.count(), 1);
  assert.equal(await prisma.session.count(), 1);
  assert.ok(await prisma.auditEvent.count() > 3);
  const ev = await prisma.auditEvent.findFirstOrThrow({ where: { action: "data.wipe" } });
  assert.equal(ev.userId, d.user.id);
  assert.deepEqual(ev.detail, before);
  // einmalig
  const again = await executeWipe(d.user, tid, new Date(t0.getTime() + 30_000));
  assert.equal(again.ok, false);
});
