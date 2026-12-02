import "server-only";
import { prisma } from "@/db/prisma";
import type { User } from "@/generated/prisma/client";
import { audit } from "./audit";

/** Kategorien und Einheiten sind Texte am Artikel. Umbenennen auf einen schon vorhandenen Wert legt beide zusammen. */
export type Field = "category" | "unit";
const MAX: Record<Field, number> = { category: 60, unit: 40 };
const LABEL: Record<Field, string> = { category: "Kategorie", unit: "Einheit" };

const clean = (s: string | null | undefined) => (s ?? "").trim().replace(/\s+/g, " ");

export async function listValues(field: Field): Promise<{ value: string; count: number }[]> {
  const rows = await prisma.article.groupBy({ by: [field], _count: { _all: true } });
  return rows.map((r) => ({ value: r[field], count: r._count._all })).sort((a, b) => a.value.localeCompare(b.value, "de"));
}

export async function renameValue(user: User, field: Field, from: string, to: string): Promise<{ ok: true; count: number; merged: boolean } | { ok: false; error: string }> {
  const next = clean(to);
  if (!next) return { ok: false, error: `Bitte eine neue ${LABEL[field]} eingeben.` };
  if (next.length > MAX[field]) return { ok: false, error: `Höchstens ${MAX[field]} Zeichen.` };
  if (next === from) return { ok: false, error: "Das ist schon der aktuelle Name." };
  return prisma.$transaction(async (tx) => {
    const existing = await tx.article.count({ where: { [field]: from } });
    if (!existing) return { ok: false as const, error: `Diese ${LABEL[field]} gibt es nicht mehr.` };
    const merged = (await tx.article.count({ where: { [field]: next } })) > 0;
    const { count } = await tx.article.updateMany({ where: { [field]: from }, data: { [field]: next } });
    await audit(`${field}.rename`, { userId: user.id, entity: "article", detail: { field, from, to: next, count, merged } }, tx);
    return { ok: true as const, count, merged };
  });
}
