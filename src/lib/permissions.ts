// Einzelrechte der Logistik. Eine Liste für alles: Oberfläche, Server-Aktionen, API-Routen und der Katalog im Hub.
// Rein (keine Datenbank, kein server-only), damit sie getestet werden kann. Der Hub-Katalog (docs/hub-katalog.json)
// wird aus dieser Liste erzeugt und per Test auf Gleichheit geprüft.
//
// Ohne Hub (oder solange nie synchronisiert wurde) gilt nur die Rolle: defaultRoles je Recht = das bisherige Verhalten.
// Mit Hub: ADMIN darf alles, sonst gelten die einzeln gewährten Rechte aus der Hub-Antwort.

type R = "ADMIN" | "MEMBER" | "VIEWER";
const ALL: R[] = ["VIEWER", "MEMBER", "ADMIN"];
const WRITE: R[] = ["MEMBER", "ADMIN"];
const ADMIN: R[] = ["ADMIN"];

const p = <K extends string>(group: string, key: K, label: string, hint: string, defaultRoles: R[]) => ({ group, key, label, hint, defaultRoles });

export const PERMISSIONS = [
  // Lage und Bestand
  p("Lage und Bestand", "stock.view", "Lagebericht ansehen", "Die Seite Lage: wo liegt wie viel von welchem Artikel.", ALL),
  p("Lage und Bestand", "stock.export", "Bestand als Excel herunterladen", "Den aktuellen Bestand je Ort und Artikel als Tabelle speichern.", ALL),
  p("Lage und Bestand", "alerts.view", "Warnungen ansehen", "Hinweise zu Mindestbestand, Kühlung und Minusbeständen auf der Lage-Seite.", ALL),
  // Artikel
  p("Artikel", "articles.view", "Artikel ansehen", "Artikelseite mit Bestand je Ort und Buchungsverlauf.", ALL),
  p("Artikel", "articles.create", "Artikel anlegen", "Neue Artikel in den Stammdaten oder direkt beim Buchen anlegen.", WRITE),
  p("Artikel", "articles.edit", "Artikel ändern", "Name, Einheit, Pfand, Kühlung und Mindestbestand eines Artikels ändern.", WRITE),
  p("Artikel", "articles.archive", "Artikel archivieren und wiederherstellen", "Nicht mehr benötigte Artikel ausblenden und wieder einblenden.", WRITE),
  p("Artikel", "articles.delete", "Artikel endgültig löschen", "Nur möglich, solange noch nie etwas damit gebucht wurde.", WRITE),
  // Lieferanten
  p("Lieferanten", "suppliers.view", "Lieferanten ansehen", "Die Lieferantenliste in den Stammdaten.", WRITE),
  p("Lieferanten", "suppliers.create", "Lieferanten anlegen", "Neue Lieferanten in den Stammdaten anlegen.", WRITE),
  p("Lieferanten", "suppliers.edit", "Lieferanten ändern", "Name und Notiz eines Lieferanten ändern.", WRITE),
  p("Lieferanten", "suppliers.archive", "Lieferanten archivieren", "Nicht mehr benötigte Lieferanten ausblenden.", WRITE),
  p("Lieferanten", "suppliers.delete", "Lieferanten endgültig löschen", "Nur möglich, solange noch nie etwas damit gebucht wurde.", WRITE),
  // Lagerorte
  p("Lagerorte", "locations.view", "Lagerorte ansehen", "Ortsseiten mit Inhalt und Buchungsverlauf sowie die Ortsliste in den Stammdaten.", ALL),
  p("Lagerorte", "locations.create", "Lagerorte anlegen", "Neue Orte anlegen, auch die Standard-Orte beim ersten Start.", WRITE),
  p("Lagerorte", "locations.edit", "Lagerorte ändern", "Name, Kurzcode, Ebene, Kühlung und Reihenfolge eines Ortes ändern.", WRITE),
  p("Lagerorte", "locations.archive", "Lagerorte archivieren und wiederherstellen", "Nicht mehr benötigte Orte ausblenden und wieder einblenden.", WRITE),
  p("Lagerorte", "locations.delete", "Lagerorte endgültig löschen", "Nur möglich, solange noch nie etwas dort gebucht wurde.", WRITE),
  p("Lagerorte", "locations.qr", "QR-Etiketten drucken", "Etiketten für Türen und Regale ausdrucken.", ALL),
  // Buchungen erfassen
  p("Buchungen erfassen", "movements.receive", "Eingang buchen", "Ware, die ankommt, einlagern. Dabei wird ein neuer Lieferant bei Bedarf automatisch angelegt.", WRITE),
  p("Buchungen erfassen", "movements.transfer", "Umlagern", "Ware oder Leergut von einem Ort an einen anderen bringen.", WRITE),
  p("Buchungen erfassen", "movements.consume", "Verbrauch buchen", "Verbrauchte Ware abbuchen (bei Pfandartikeln wird aus voll leer).", WRITE),
  p("Buchungen erfassen", "movements.return", "Leergut zurückgeben", "Leergut aus dem System nehmen (Pfand zurück, Getränkemarkt, Lieferant).", WRITE),
  p("Buchungen erfassen", "movements.writeoff", "Abgang buchen", "Ware ausbuchen, die entsorgt, kaputt, verloren oder zurückgegeben wurde.", WRITE),
  p("Buchungen erfassen", "movements.adjust", "Bestand korrigieren", "Einen Bestand auf eine gezählte Menge setzen.", WRITE),
  p("Buchungen erfassen", "movements.backdate", "Mit anderem Zeitpunkt buchen", "Buchungen mit einem früheren Datum und einer früheren Uhrzeit erfassen.", WRITE),
  p("Buchungen erfassen", "movements.force", "Trotz zu wenig Bestand buchen", "Eine Buchung bestätigen, obwohl der Bestand dafür nicht reicht.", WRITE),
  p("Buchungen erfassen", "movements.quick", "Schnellerfassung nutzen", "Buchungen per Text oder Diktat vorschlagen lassen.", WRITE),
  p("Buchungen erfassen", "movements.void", "Buchungen stornieren", "Beliebige Buchungen im Journal oder Verlauf stornieren.", WRITE),
  p("Buchungen erfassen", "movements.undo", "Eigene Buchung direkt rückgängig machen", "Gerade erfasste Buchungen in den ersten Minuten zurücknehmen.", WRITE),
  // Plan
  p("Plan", "plans.view", "Plan ansehen", "Geplante Lieferungen und Umlagerungen mit Terminen.", ALL),
  p("Plan", "plans.create", "Plan anlegen", "Eine geplante Lieferung oder Umlagerung eintragen.", WRITE),
  p("Plan", "plans.complete", "Plan als erledigt buchen", "Einen Plan abhaken und dabei die Buchung auslösen.", WRITE),
  p("Plan", "plans.cancel", "Plan absagen", "Einen Plan absagen, ohne zu buchen.", WRITE),
  p("Plan", "plans.delete", "Plan löschen", "Einen Plan ganz entfernen.", WRITE),
  // Leergut
  p("Leergut und Pfand", "deposit.view", "Leergut und Pfand ansehen", "Übersicht über Leergut je Ort und den Pfandwert.", ALL),
  // Inventur
  p("Inventur", "inventory.history", "Inventurverlauf ansehen", "Frühere Zählungen und ihre Korrekturen.", ALL),
  p("Inventur", "inventory.count", "Inventur durchführen", "Einen Raum zählen und die Abweichungen buchen.", WRITE),
  p("Inventur", "inventory.void", "Inventur zurücknehmen", "Eine ganze Zählung oder einzelne Korrekturen daraus stornieren.", WRITE),
  // Journal und Auswertung
  p("Journal und Auswertung", "journal.view", "Journal ansehen", "Alle Buchungen mit Filtern.", ALL),
  p("Journal und Auswertung", "journal.export", "Journal als Excel herunterladen", "Die gefilterten Buchungen als Tabelle speichern.", ALL),
  p("Journal und Auswertung", "reports.view", "Auswertung ansehen", "Verbrauch je Tag und Artikel.", ALL),
  p("Journal und Auswertung", "reports.export", "Verbrauch als Excel herunterladen", "Die Auswertung als Tabelle speichern.", ALL),
  // Excel-Import
  p("Excel-Import", "imports.template", "Importvorlagen herunterladen", "Leere Vorlagen für die Importe.", ALL),
  p("Excel-Import", "imports.stock", "Bestand aus Excel importieren", "Anfangsbestand oder Zähllisten hochladen, prüfen und übernehmen.", WRITE),
  p("Excel-Import", "imports.articles", "Artikel aus Excel importieren", "Artikelstamm hochladen, prüfen und übernehmen.", WRITE),
  p("Excel-Import", "imports.locations", "Lagerorte aus Excel importieren", "Orte hochladen, prüfen und übernehmen.", WRITE),
  p("Excel-Import", "imports.suppliers", "Lieferanten aus Excel importieren", "Lieferanten hochladen, prüfen und übernehmen.", WRITE),
  // Anhänge
  p("Anhänge", "attachments.view", "Anhänge ansehen", "Fotos und PDFs an Buchungen öffnen.", ALL),
  p("Anhänge", "attachments.add", "Anhänge hinzufügen", "Fotos oder PDFs an eine Buchung hängen.", WRITE),
  p("Anhänge", "attachments.remove", "Anhänge entfernen", "Fotos oder PDFs von einer Buchung löschen.", WRITE),
  // Personen
  p("Personen", "users.view", "Personenseite ansehen", "Die Seite Personen (bei aktivem Hub nur der Hinweis auf den Hub).", ADMIN),
  p("Personen", "users.audit", "Protokoll ansehen", "Die letzten Ereignisse auf der Personenseite.", ADMIN),
  p("Personen", "users.create", "Personen eintragen", "Neue Personen mit E-Mail-Adresse und Rolle eintragen.", ADMIN),
  p("Personen", "users.role", "Rollen ändern", "Die Rolle einer Person ändern.", ADMIN),
  p("Personen", "users.deactivate", "Personen sperren und entsperren", "Den Zugang einer Person sperren oder wieder öffnen.", ADMIN),
  p("Personen", "users.signout", "Personen überall abmelden", "Alle Sitzungen einer Person beenden.", ADMIN),
  // Tool-Einstellungen
  p("Tool-Einstellungen", "settings.view", "Tool-Einstellungen öffnen", "Die Seite Tool-Einstellungen mit Events, Kategorien und Einheiten.", WRITE),
  p("Tool-Einstellungen", "events.manage", "Events verwalten", "Events anlegen, umbenennen, Zeitraum ändern, archivieren und bestehende Buchungen einem Event zuordnen.", WRITE),
  p("Tool-Einstellungen", "events.switch", "Aktuelles Event wechseln", "Das aktuelle Event (Kopfzeile) umstellen. Neue Buchungen und Pläne bekommen dieses Event.", WRITE),
  p("Tool-Einstellungen", "catalog.merge", "Kategorien und Einheiten umbenennen", "Artikel-Kategorien und Einheiten umbenennen oder zusammenlegen.", WRITE),
  p("Tool-Einstellungen", "data.wipe", "Alle Daten leeren", "Löscht einmalig alle Bestandsdaten (Gefahrenzone). Nur Administratoren, nie per Hub-Recht an andere vergebbar.", ADMIN),
] as const;

export type PermissionKey = (typeof PERMISSIONS)[number]["key"];
export const PERMISSION_KEYS: PermissionKey[] = PERMISSIONS.map((x) => x.key);
const KEY_SET = new Set<string>(PERMISSION_KEYS);

/** Hub-Katalog: Rollen und Gruppen (gleiche Form wie seed/catalog-*.json im Hub). */
export function buildHubCatalog() {
  const groups: { title: string; items: { key: string; label: string; hint: string; defaultRoles: R[] }[] }[] = [];
  for (const x of PERMISSIONS) {
    let g = groups.find((y) => y.title === x.group);
    if (!g) groups.push((g = { title: x.group, items: [] }));
    g.items.push({ key: x.key, label: x.label, hint: x.hint, defaultRoles: [...x.defaultRoles].sort((a, b) => ["MEMBER", "VIEWER", "ADMIN"].indexOf(a) - ["MEMBER", "VIEWER", "ADMIN"].indexOf(b)) });
  }
  return {
    roles: [
      { key: "ADMIN", label: "Administrator", all: true },
      { key: "MEMBER", label: "Mitglied" },
      { key: "VIEWER", label: "Betrachter" },
    ],
    groups,
  };
}

/** Nur bekannte Schlüssel aus einer Hub-Antwort behalten (ohne Doppelte). Kein Array = null (nie synchronisiert). */
export function filterKnownPermissions(value: unknown): PermissionKey[] | null {
  if (!Array.isArray(value)) return null;
  return [...new Set(value.filter((v): v is PermissionKey => typeof v === "string" && KEY_SET.has(v)))];
}

export interface PermissionSubject { role: R; hubPermissions?: unknown }

/**
 * Die eine zentrale Prüfung. Hub aktiv und synchronisiert: ADMIN alles, sonst nur die gewährten Rechte.
 * Sonst (Schalter aus oder Spalte leer): bisheriges Verhalten über die Rolle.
 */
export function hasPermission(user: PermissionSubject, key: PermissionKey, hubActive: boolean): boolean {
  // Alles leeren: ausschließlich die Rolle ADMIN, nie über Hub-Einzelrechte an andere
  if (key === "data.wipe") return user.role === "ADMIN";
  if (hubActive) {
    const granted = filterKnownPermissions(user.hubPermissions);
    if (granted) return user.role === "ADMIN" || granted.includes(key);
  }
  const def = PERMISSIONS.find((x) => x.key === key);
  return !!def && (def.defaultRoles as readonly R[]).includes(user.role);
}

export const hasAnyPermission = (user: PermissionSubject, keys: readonly PermissionKey[], hubActive: boolean): boolean => keys.some((k) => hasPermission(user, k, hubActive));

export const MOVEMENT_PERMISSION = {
  RECEIPT: "movements.receive",
  TRANSFER: "movements.transfer",
  CONSUME: "movements.consume",
  RETURN: "movements.return",
  WRITE_OFF: "movements.writeoff",
  ADJUST: "movements.adjust",
} as const satisfies Record<string, PermissionKey>;

export const IMPORT_PERMISSION = { stock: "imports.stock", articles: "imports.articles", locations: "imports.locations", suppliers: "imports.suppliers" } as const satisfies Record<string, PermissionKey>;

/** Buchungsmaske nutzbar mit mindestens einem dieser Rechte. */
export const BOOK_KEYS: PermissionKey[] = Object.values(MOVEMENT_PERMISSION);
export const IMPORT_KEYS: PermissionKey[] = Object.values(IMPORT_PERMISSION);
export const ARTICLE_EDIT_KEYS: PermissionKey[] = ["articles.create", "articles.edit", "articles.archive", "articles.delete"];
export const LOCATION_EDIT_KEYS: PermissionKey[] = ["locations.create", "locations.edit", "locations.archive", "locations.delete"];
export const SUPPLIER_EDIT_KEYS: PermissionKey[] = ["suppliers.view", "suppliers.create", "suppliers.edit", "suppliers.archive", "suppliers.delete"];
/** Stammdaten-Seite: mindestens eines dieser Rechte. */
export const CATALOG_KEYS: PermissionKey[] = [...ARTICLE_EDIT_KEYS, ...LOCATION_EDIT_KEYS, ...SUPPLIER_EDIT_KEYS];
