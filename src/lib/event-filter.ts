// Event-Filter aus der Adresse (?event=<id> | none). Standard: alle Events (kein Filter).
const UUID = /^[0-9a-f-]{36}$/;
export type EventFilter = string | "none" | undefined;

export function parseEventParam(v: string | string[] | undefined): EventFilter {
  if (typeof v !== "string") return undefined;
  if (v === "none") return "none";
  return UUID.test(v) ? v : undefined;
}

/** Prisma-where-Teil für movements/plans. */
export const eventWhere = (f: EventFilter): { eventId?: string | null } => (f === undefined ? {} : f === "none" ? { eventId: null } : { eventId: f });
