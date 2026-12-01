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

## Rollenmapping
Die Hub-Rollenschlüssel sind exakt die lokalen Rollen: `ADMIN`, `MEMBER`, `VIEWER` (Enum `UserRole`). Unbekannte Rollen gelten als kein Zugang. Der Hub kennt nur Rollen, keine Einzelrechte.

## Personenverwaltung
Die lokale Personenverwaltung bleibt vorhanden. Bei aktivem Schalter hat der Hub Vorrang: lokale Rollen- und Sperränderungen werden beim nächsten Login bzw. Nachsync überschrieben. Personen daher im Hub pflegen.

## Rückfall
`HUB_ACCESS_ENABLED=false` (oder eine Variable entfernen) und neu starten: Das Tool arbeitet wieder rein lokal, die zuletzt übernommenen Benutzer und Rollen bleiben bestehen.

## Einführung in Schritten
1. Im Hub das Tool anlegen (Rollen ADMIN, MEMBER, VIEWER, keine Einzelrechte) und API-Schlüssel erzeugen; Personen mit Rollen eintragen (mindestens eine Administration).
2. Variablen setzen, zunächst `HUB_ACCESS_ENABLED=false`; die Erreichbarkeit des Hubs vom Server prüfen.
3. Auf `true` schalten, neu starten, mit einer Admin-Person anmelden und Rolle prüfen.
4. Mit einer Person ohne Hub-Zugang testen (Meldung `hub_denied`).
5. Alle übrigen Personen im Hub freischalten.
