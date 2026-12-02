import "server-only";
import { prisma } from "@/db/prisma";
import type { User } from "@/generated/prisma/client";
import { checkWipeConfirmation, WIPE_COUNTDOWN_MS, WIPE_TOKEN_TTL_MS, wipeTiming, type WipeCounts } from "@/lib/domain/wipe";
import { hasPermission } from "@/lib/permissions";
import { audit } from "./audit";

/**
 * „Alles leeren“. Löscht Buchungen (mit Anhängen), Pläne, Import-Entwürfe, Artikel, Lagerorte, Lieferanten und Events.
 * Bleibt: Personen, Sitzungen, Protokoll. Ablauf: start (Wort + eigene E-Mail) → Freigabe in der Datenbank → nach 15 s ausführbar,
 * höchstens 5 Minuten, nur einmal, nur von derselben Person → alles in EINER Transaktion. Die Zeiten prüft der Server.
 */
export type WipeRes<T = object> = ({ ok: true } & T) | { ok: false; error: string };

const allowed = (user: User) => hasPermission(user, "data.wipe", false);
const NOT_ALLOWED = { ok: false as const, error: "Dafür fehlt dir die Berechtigung." };

export async function wipeCounts(): Promise<WipeCounts> {
  const [movements, attachments, plans, importDrafts, articles, locations, suppliers, events] = await Promise.all([
    prisma.movement.count(), prisma.movementAttachment.count(), prisma.plan.count(), prisma.importDraft.count(),
    prisma.article.count(), prisma.location.count(), prisma.supplier.count(), prisma.event.count(),
  ]);
  return { movements, attachments, plans, importDrafts, articles, locations, suppliers, events };
}

/** Offene Freigabe dieser Person (neueste, nicht benutzt/abgebrochen/abgelaufen) oder null. */
export async function openWipeToken(user: User, now = new Date()) {
  return prisma.wipeToken.findFirst({ where: { userId: user.id, usedAt: null, cancelledAt: null, expiresAt: { gt: now } }, orderBy: { createdAt: "desc" } });
}

export async function startWipe(user: User, phrase: string, email: string, now = new Date()): Promise<WipeRes<{ tokenId: string; readyAt: Date; expiresAt: Date }>> {
  if (!allowed(user)) return NOT_ALLOWED;
  const c = checkWipeConfirmation(phrase, email, user.normalizedEmail);
  if (!c.ok) return c;
  const t = await prisma.$transaction(async (tx) => {
    await tx.wipeToken.updateMany({ where: { userId: user.id, usedAt: null, cancelledAt: null }, data: { cancelledAt: now } }); // immer nur eine offene Freigabe
    const created = await tx.wipeToken.create({ data: { userId: user.id, createdAt: now, readyAt: new Date(now.getTime() + WIPE_COUNTDOWN_MS), expiresAt: new Date(now.getTime() + WIPE_TOKEN_TTL_MS) } });
    await audit("data.wipe.start", { userId: user.id, entity: "wipe_token", entityId: created.id }, tx);
    return created;
  });
  return { ok: true, tokenId: t.id, readyAt: t.readyAt, expiresAt: t.expiresAt };
}

export async function cancelWipe(user: User, tokenId: string, now = new Date()): Promise<WipeRes> {
  if (!allowed(user)) return NOT_ALLOWED;
  const { count } = await prisma.wipeToken.updateMany({ where: { id: tokenId, userId: user.id, usedAt: null, cancelledAt: null }, data: { cancelledAt: now } });
  if (count) await audit("data.wipe.cancel", { userId: user.id, entity: "wipe_token", entityId: tokenId });
  return { ok: true };
}

class Refuse extends Error {}

export async function executeWipe(user: User, tokenId: string, now = new Date()): Promise<WipeRes<{ counts: WipeCounts }>> {
  if (!allowed(user)) return NOT_ALLOWED;
  try {
    const counts = await prisma.$transaction(async (tx) => {
      // Freigabe sperren: zwei gleichzeitige Ausführungen laufen nacheinander, die zweite sieht „benutzt“
      const rows = await tx.$queryRaw<{ id: string }[]>`select id from wipe_tokens where id = ${tokenId}::uuid and user_id = ${user.id}::uuid for update`;
      if (!rows.length) throw new Refuse("Diese Freigabe gibt es nicht (oder sie gehört einer anderen Person). Bitte neu starten.");
      const t = await tx.wipeToken.findUniqueOrThrow({ where: { id: tokenId } });
      const timing = wipeTiming(t, now);
      if (timing.state === "wait") throw new Refuse(`Noch nicht freigegeben: bitte noch ${timing.secondsLeft} Sekunden warten.`);
      if (timing.state === "expired") throw new Refuse("Die Freigabe ist abgelaufen (höchstens 5 Minuten). Bitte neu starten.");
      if (timing.state === "used") throw new Refuse("Diese Freigabe wurde schon benutzt.");
      if (timing.state === "cancelled") throw new Refuse("Der Vorgang wurde abgebrochen.");
      await tx.wipeToken.update({ where: { id: tokenId }, data: { usedAt: now } });

      const c: WipeCounts = {
        movements: await tx.movement.count(), attachments: await tx.movementAttachment.count(), plans: await tx.plan.count(), importDrafts: await tx.importDraft.count(),
        articles: await tx.article.count(), locations: await tx.location.count(), suppliers: await tx.supplier.count(), events: await tx.event.count(),
      };
      await tx.movementAttachment.deleteMany();
      await tx.plan.deleteMany();
      await tx.movement.deleteMany();
      await tx.importDraft.deleteMany();
      await tx.article.deleteMany();
      await tx.location.updateMany({ data: { parentId: null } }); // Baum auflösen, dann alle Orte löschen
      await tx.location.deleteMany();
      await tx.supplier.deleteMany();
      await tx.event.deleteMany();
      await audit("data.wipe", { userId: user.id, entity: "data", detail: { ...c } }, tx); // nur Zahlen, keine Inhalte
      return c;
    }, { timeout: 120_000 });
    return { ok: true, counts };
  } catch (e) {
    if (e instanceof Refuse) return { ok: false, error: e.message };
    throw e;
  }
}
