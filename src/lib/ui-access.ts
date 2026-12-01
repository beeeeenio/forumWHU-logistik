import "server-only";
import type { User } from "@/generated/prisma/client";
import { BOOK_KEYS } from "./permissions";
import { can, canAny } from "./session";

/** Was die Buchungszeilen (Journal, Artikel, Ort) dieser Person anzeigen dürfen. Alles läuft über die zentrale Prüfung. */
export interface MovementUi { canVoid: boolean; canBook: boolean; attachView: boolean; attachAdd: boolean; attachRemove: boolean }
export function movementUi(user: User): MovementUi {
  return { canVoid: can(user, "movements.void"), canBook: canAny(user, BOOK_KEYS), attachView: can(user, "attachments.view"), attachAdd: can(user, "attachments.add"), attachRemove: can(user, "attachments.remove") };
}

/** Schnellaktionen neben Bestandszeilen. */
export interface StockUi { transfer: boolean; consume: boolean; return: boolean; adjust: boolean }
export function stockUi(user: User): StockUi {
  return { transfer: can(user, "movements.transfer"), consume: can(user, "movements.consume"), return: can(user, "movements.return"), adjust: can(user, "movements.adjust") };
}
