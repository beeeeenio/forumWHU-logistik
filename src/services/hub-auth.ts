import "server-only";
import { prisma } from "@/db/prisma";
import { Prisma, type User } from "@/generated/prisma/client";
import { decideLogin, decideResync, queryHubAccess, type HubConfig } from "@/integrations/hub/client";
import { hubConfig } from "@/lib/env";
import { filterKnownPermissions } from "@/lib/permissions";

export type HubLinkResult = { ok: true; userId: string } | { ok: false; reason: "hub_denied" | "hub_unavailable" | "identity_mismatch" | "no_email" };

/** Login mit Hub-Entscheidung: legt den lokalen Benutzer bei Bedarf an bzw. verknüpft ihn und übernimmt die Rolle. */
export async function linkMicrosoftLoginViaHub(cfg: HubConfig, p: { oid: string; tid: string; email: string | null; displayName: string | null }): Promise<HubLinkResult> {
  const email = p.email?.trim().toLowerCase() || null;
  const d = decideLogin(await queryHubAccess(cfg, { oid: p.oid, email }));
  if (!d.ok) return d;
  const mail = email ?? d.email?.trim().toLowerCase() ?? null;
  const now = new Date();
  const hubPermissions = filterKnownPermissions(d.permissions) ?? Prisma.DbNull;
  const byOid = await prisma.user.findUnique({ where: { microsoftOid: p.oid } });
  if (byOid) {
    if (byOid.tenantId && byOid.tenantId.toLowerCase() !== p.tid.toLowerCase()) return { ok: false, reason: "identity_mismatch" };
    await prisma.user.update({ where: { id: byOid.id }, data: { role: d.role, hubPermissions, status: "ACTIVE", lastLoginAt: now, lastSeenAt: now } });
    return { ok: true, userId: byOid.id };
  }
  if (!mail) return { ok: false, reason: "no_email" };
  const candidate = await prisma.user.findUnique({ where: { normalizedEmail: mail } });
  if (candidate) {
    if (candidate.microsoftOid && candidate.microsoftOid !== p.oid) return { ok: false, reason: "identity_mismatch" };
    const { count } = await prisma.user.updateMany({
      where: { id: candidate.id, microsoftOid: null },
      data: { microsoftOid: p.oid, tenantId: p.tid, role: d.role, hubPermissions, status: "ACTIVE", lastLoginAt: now, lastSeenAt: now },
    });
    return count === 1 ? { ok: true, userId: candidate.id } : { ok: false, reason: "identity_mismatch" };
  }
  const created = await prisma.user.create({
    data: { microsoftOid: p.oid, tenantId: p.tid, email: mail, normalizedEmail: mail, displayName: p.displayName ?? d.displayName ?? mail, role: d.role, hubPermissions, status: "ACTIVE", lastLoginAt: now, lastSeenAt: now },
  });
  return { ok: true, userId: created.id };
}

/** Nachsynchronisieren einer laufenden Sitzung. Gibt den aktualisierten Benutzer zurück oder null, wenn der Zugang entfallen ist. */
export async function resyncSessionUser(user: User): Promise<User | null> {
  const cfg = hubConfig();
  if (!cfg) return user;
  const result = await queryHubAccess(cfg, { oid: user.microsoftOid, email: user.normalizedEmail });
  const act = decideResync(result, { role: user.role, permissions: filterKnownPermissions(user.hubPermissions) }, filterKnownPermissions);
  if (act.action === "none") return user;
  if (act.action === "deactivate") {
    await prisma.$transaction([prisma.user.update({ where: { id: user.id }, data: { status: "DEACTIVATED" } }), prisma.session.deleteMany({ where: { userId: user.id } })]);
    return null;
  }
  return prisma.user.update({ where: { id: user.id }, data: { role: act.role, hubPermissions: act.permissions ?? Prisma.DbNull } });
}
