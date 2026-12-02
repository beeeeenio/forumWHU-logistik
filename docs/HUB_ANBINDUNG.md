# Anbindung an den forumWHU-Hub

Der Hub entscheidet zentral über Zugang, Rolle und Rechte. Das Tool behält seine Daten und die Tabelle `users`.

## Schalter und Umgebungsvariablen
Die Anbindung gilt nur, wenn `HUB_ACCESS_ENABLED=true` **und** `HUB_URL`, `HUB_TOOL_KEY`, `HUB_API_KEY` gesetzt sind. Sonst verhält sich das Tool wie vorher.
- `HUB_URL`: Basis-Adresse des Hubs (in Produktion zwingend https, sonst Startfehler).
- `HUB_TOOL_KEY`: Schlüssel des Tools im Hub (z. B. `logistik`).
- `HUB_API_KEY`: Geheimer API-Schlüssel (nur Server, nie loggen oder committen).

## Ablauf
1. Nach erfolgreichem Microsoft-Login fragt das Tool serverseitig `GET {HUB_URL}/api/v1/access?tool=…&oid=…&email=…` (Timeout 3 s).
2. `hasAccess=false` verweigert den Login (Fehlercode `hub_denied`). Hub nicht erreichbar oder Fehler: Login verweigert, Meldung "Hub nicht erreichbar" (`hub_unavailable`, fail closed).
3. `hasAccess=true`: Der lokale Benutzer wird angelegt (ACTIVE, kein create-user-Skript nötig) bzw. per OID/E-Mail verknüpft; die Rolle kommt aus der Antwort. Ein lokal gesperrter Benutzer wird bei Hub-Zugang wieder aktiviert.
4. Laufende Sitzungen werden etwa alle 5 Minuten (beim Sitzungs-Touch) nachgefragt: Zugang weg = Benutzer deaktiviert und Sitzungen gelöscht; neue Rolle = lokal übernommen. Ist der Hub dabei nicht erreichbar, bleibt der Stand unverändert; bestehende Sitzungen laufen weiter.

## Einzelrechte (57 Rechte)
Die Logistik hat zusätzlich zu den Rollen sehr feine Einzelrechte (Muster `<bereich>.<aktion>`, z. B. `movements.void`, `articles.edit`). Die Liste steht in `src/lib/permissions.ts`; der Hub-Katalog `docs/hub-katalog.json` wird daraus erzeugt und per Test auf Gleichheit geprüft (Änderungen immer in beiden, dann Katalog im Hub neu einspielen). `defaultRoles` je Recht entsprechen dem bisherigen Verhalten der Rollen.
- Es gibt eine zentrale Prüfung (`hasPermission`, in Seiten und Aktionen `can`, `requirePermission`, `actionUser`). Oberfläche, Server-Aktionen und API-Routen nutzen nur sie; ein Test sucht nach direkten Rollenvergleichen. Bewusste Ausnahme: der Dienst für die lokale Personenverwaltung (nur ohne Hub aktiv, dort entspricht das Recht der Rolle ADMIN).
- Neue Spalte `users.hub_permissions` (JSON, nullable). Login und Nachsync speichern dort die Rechte der Hub-Antwort, gefiltert auf bekannte Schlüssel. `null` = nie synchronisiert: es gilt nur die Rolle.
- Hub aktiv und Rechte vorhanden: ADMIN darf alles, alle anderen nur die einzeln gewährten Rechte (auch über die Rolle hinaus). Schalter aus oder Spalte `null`: exakt das alte Verhalten über die Rolle.
- Im Nachsync (ca. alle 5 Minuten) werden entzogene Rechte lokal entfernt; ist der Hub nicht erreichbar, bleibt der letzte Stand.
- Besonderheiten: Die Buchungsmaske prüft je Zeile Art, neuen Artikel (`articles.create`), anderen Zeitpunkt (`movements.backdate`) und "Trotzdem buchen" (`movements.force`). Ein neuer Lieferant entsteht beim Eingang automatisch (gehört zu `movements.receive`). Importe prüfen das Recht je Importart.
- Einführung: Zuerst Migration `20261201000000_hub_permissions` auf dem Server einspielen (`npm run db:migrate`, additiv, nur eine neue leere Spalte), dann die App, dann im Hub den Katalog aus `docs/hub-katalog.json` einspielen und Rechte vergeben. Vor dem Einspielen der Migration darf die neue App nicht laufen (die Spalte fehlt sonst).

## Hub-Ausfall: harte Obergrenze
`HUB_MAX_STALE_MINUTES` (Standard 60): Gab es so lange keine gültige Hub-Antwort (Zugang ja oder nein), werden hub-verwaltete Sitzungen beendet (fail closed). Bei jeder Anfrage nach Ablauf der Frist wird zuerst neu gefragt; antwortet der Hub, geht es normal weiter. Der Benutzer wird dabei nicht gesperrt, ein neuer Login klappt wieder, sobald der Hub antwortet. Neue Logins sind bei Hub-Ausfall immer gesperrt. Der Zeitstempel liegt nur im Prozess (keine Migration); ein Neustart zählt als frischer Stand. Bei HTTP 401 vom Hub (Schlüssel abgelehnt oder getauscht) gibt es höchstens einmal pro Stunde eine Logzeile und den Protokolleintrag `hub.unauthorized` (ohne Geheimnisse).

## Rollenmapping
Die Hub-Rollenschlüssel sind exakt die lokalen Rollen: `ADMIN`, `MEMBER`, `VIEWER` (Enum `UserRole`). Unbekannte Rollen gelten als kein Zugang. Der Hub kennt nur Rollen, keine Einzelrechte.

## Personenverwaltung
Bei aktivem Schalter findet Personen-, Rollen- und Rechteverwaltung nur im Hub statt. Die Seite "Personen" zeigt nur den Hinweis "Personen und Rechte werden im Hub verwaltet" mit Link zum Hub (Origin von `HUB_URL`); Protokoll bleibt sichtbar. Serverseitig lehnen `createUser`, `setRole`, `setActive` und `signOutEverywhere` (src/services/users.ts) mit dieser Meldung ab und ändern nichts. Die Hub-Dienste (src/services/hub-auth.ts) nutzen sie nicht. Fachliche Einstellungen und Stammdaten bleiben unverändert. Schalter aus: altes Verhalten mit lokaler Personenverwaltung.

**Risiko:** Entzieht der Hub allen Administratoren den Zugang, gibt es lokal keinen aktiven Administrator mehr und lokal lässt sich nichts reparieren. Abhilfe nur im Hub (mindestens eine Admin-Person dort absichern) oder durch Rückfall `HUB_ACCESS_ENABLED=false`. Ein Letzte-Admin-Schutz im Tool greift bei Hub-Entzug nicht.

## Rückfall
`HUB_ACCESS_ENABLED=false` (oder eine Variable entfernen) und neu starten: Das Tool arbeitet wieder rein lokal, die zuletzt übernommenen Benutzer und Rollen bleiben bestehen.

## Einführung in Schritten
1. Im Hub das Tool anlegen (Rollen ADMIN, MEMBER, VIEWER, keine Einzelrechte) und API-Schlüssel erzeugen; Personen mit Rollen eintragen (mindestens eine Administration).
2. Variablen setzen, zunächst `HUB_ACCESS_ENABLED=false`; die Erreichbarkeit des Hubs vom Server prüfen.
3. Auf `true` schalten, neu starten, mit einer Admin-Person anmelden und Rolle prüfen.
4. Mit einer Person ohne Hub-Zugang testen (Meldung `hub_denied`).
5. Alle übrigen Personen im Hub freischalten.
