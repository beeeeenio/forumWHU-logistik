import "server-only";
import { prisma } from "@/db/prisma";
import type { Db } from "@/db/prisma";
import type { User } from "@/generated/prisma/client";
import { audit } from "./audit";

export type EvRes<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const clean = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ");
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const day = (s: string | null | undefined): Date | null | "bad" => {
  const v = (s ?? "").trim();
  if (!v) return null;
  if (!YMD.test(v)) return "bad";
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? "bad" : d;
};

/** Das aktuelle Event (genau eines oder keines). Neue Buchungen und Pläne bekommen es automatisch. */
export async function currentEventId(db: Db = prisma): Promise<string | null> {
  return (await db.event.findFirst({ where: { active: true, archivedAt: null }, select: { id: true } }))?.id ?? null;
}

export async function listEvents(db: Db = prisma) {
  const rows = await db.event.findMany({ orderBy: [{ createdAt: "desc" }] });
  return rows.sort((a, b) => Number(Boolean(a.archivedAt)) - Number(Boolean(b.archivedAt)) || b.createdAt.getTime() - a.createdAt.getTime());
}

export interface EventInput { name: string; startsOn?: string | null; endsOn?: string | null }

function validate(d: EventInput): EvRes<{ name: string; startsOn: Date | null; endsOn: Date | null }> {
  const name = clean(d.name);
  if (name.length < 2 || name.length > 80) return { ok: false, error: "Bitte einen Namen eingeben (2 bis 80 Zeichen)." };
  const s = day(d.startsOn), e = day(d.endsOn);
  if (s === "bad" || e === "bad") return { ok: false, error: "Bitte gültige Daten eingeben." };
  if (s && e && e < s) return { ok: false, error: "Das Ende liegt vor dem Beginn." };
  return { ok: true, name, startsOn: s, endsOn: e };
}

async function nameTaken(name: string, exceptId: string | null): Promise<boolean> {
  return Boolean(await prisma.event.findFirst({ where: { name: { equals: name, mode: "insensitive" }, archivedAt: null, ...(exceptId ? { id: { not: exceptId } } : {}) }, select: { id: true } }));
}

export async function createEvent(user: User, d: EventInput, makeCurrent: boolean): Promise<EvRes<{ id: string }>> {
  const v = validate(d);
  if (!v.ok) return v;
  if (await nameTaken(v.name, null)) return { ok: false, error: "Ein Event mit diesem Namen gibt es schon." };
  const ev = await prisma.$transaction(async (tx) => {
    if (makeCurrent) await tx.event.updateMany({ where: { active: true }, data: { active: false } });
    const created = await tx.event.create({ data: { name: v.name, startsOn: v.startsOn, endsOn: v.endsOn, active: makeCurrent } });
    await audit("event.create", { userId: user.id, entity: "event", entityId: created.id, detail: { name: v.name, current: makeCurrent } }, tx);
    return created;
  });
  return { ok: true, id: ev.id };
}

export async function updateEvent(user: User, id: string, d: EventInput): Promise<EvRes> {
  const v = validate(d);
  if (!v.ok) return v;
  const before = await prisma.event.findUnique({ where: { id } });
  if (!before) return { ok: false, error: "Event nicht gefunden." };
  if (await nameTaken(v.name, id)) return { ok: false, error: "Ein Event mit diesem Namen gibt es schon." };
  await prisma.event.update({ where: { id }, data: { name: v.name, startsOn: v.startsOn, endsOn: v.endsOn } });
  await audit("event.update", { userId: user.id, entity: "event", entityId: id, detail: { from: before.name, name: v.name } });
  return { ok: true };
}

/** Aktuelles Event setzen (id) oder keines (null). Ein archiviertes Event kann nicht aktuell sein. */
export async function setCurrentEvent(user: User, id: string | null): Promise<EvRes> {
  return prisma.$transaction(async (tx) => {
    const before = await tx.event.findFirst({ where: { active: true }, select: { id: true } });
    if (id) {
      const ev = await tx.event.findUnique({ where: { id } });
      if (!ev) return { ok: false as const, error: "Event nicht gefunden." };
      if (ev.archivedAt) return { ok: false as const, error: "Ein archiviertes Event kann nicht aktuell sein." };
    }
    await tx.event.updateMany({ where: { active: true }, data: { active: false } });
    if (id) await tx.event.update({ where: { id }, data: { active: true } });
    await audit("event.current", { userId: user.id, entity: "event", entityId: id ?? undefined, detail: { from: before?.id ?? null, to: id } }, tx);
    return { ok: true as const };
  });
}

export async function archiveEvent(user: User, id: string, archive: boolean): Promise<EvRes> {
  const ev = await prisma.event.findUnique({ where: { id } });
  if (!ev) return { ok: false, error: "Event nicht gefunden." };
  await prisma.event.update({ where: { id }, data: archive ? { archivedAt: new Date(), active: false } : { archivedAt: null } });
  await audit(archive ? "event.archive" : "event.restore", { userId: user.id, entity: "event", entityId: id, detail: { name: ev.name } });
  return { ok: true };
}

/** Ordnet alle Buchungen und Pläne OHNE Event diesem Event zu (nur diese; schon zugeordnete bleiben). Der Bestand ändert sich dadurch nicht. */
export async function assignUnassigned(user: User, id: string): Promise<EvRes<{ movements: number; plans: number }>> {
  return prisma.$transaction(async (tx) => {
    const ev = await tx.event.findUnique({ where: { id } });
    if (!ev) return { ok: false as const, error: "Event nicht gefunden." };
    const [m, p] = [await tx.movement.updateMany({ where: { eventId: null }, data: { eventId: id } }), await tx.plan.updateMany({ where: { eventId: null }, data: { eventId: id } })];
    await audit("event.assign", { userId: user.id, entity: "event", entityId: id, detail: { name: ev.name, movements: m.count, plans: p.count } }, tx);
    return { ok: true as const, movements: m.count, plans: p.count };
  });
}

export async function countUnassigned(): Promise<{ movements: number; plans: number }> {
  const [movements, plans] = await Promise.all([prisma.movement.count({ where: { eventId: null } }), prisma.plan.count({ where: { eventId: null } })]);
  return { movements, plans };
}
