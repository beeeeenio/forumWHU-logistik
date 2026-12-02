# Tool-Einstellungen (`/tool-einstellungen`)

Neue Seite für Events, Kategorien, Einheiten und „Alles leeren“. Rechte: `settings.view` (Seite), `events.manage`, `events.switch`, `catalog.merge` (Mitglied und Administrator), `data.wipe` (nur Administrator). Alles steht auch in `docs/hub-katalog.json` (erzeugt mit `npx tsx scripts/hub-katalog.mts`, per Test auf Gleichheit geprüft). Jede Änderung schreibt einen Eintrag ins Protokoll.

## Events

- Ein Event ordnet Buchungen und Pläne nur zu und filtert sie. **Der Bestand wird weiter aus allen Buchungen berechnet**, nie pro Event (die Ware liegt physisch da).
- Genau ein Event ist „aktuell“ (Teil-Index in der Datenbank erzwingt das). Neue Buchungen und Pläne bekommen es automatisch; ohne aktuelles Event bleibt das Feld leer.
- Wechseln: Auswahl in der Kopfzeile (nur mit `events.switch`). Anlegen, umbenennen, Zeitraum, archivieren: Tool-Einstellungen. Ein archiviertes Event ist nicht mehr aktuell.
- Die Migration `20261202000000_events_wipe` ist additiv und ordnet **nichts** automatisch zu. Bestehende Buchungen und Pläne ohne Event ordnet der Knopf „Bestehende Buchungen zuordnen“ einem gewählten Event zu (nur solche ohne Event; schon zugeordnete bleiben).
- Filter „Event“ in Journal (auch CSV), Auswertung (auch CSV) und Plan. Standard: alle Events; „ohne Event“ ist wählbar.

## Kategorien und Einheiten

Umbenennen ändert alle Artikel mit diesem Wert. Ein schon vorhandener Name legt beide zusammen (kein Rückgängig; im Protokoll steht alt, neu, Anzahl).

## Alles leeren (Gefahrenzone)

Löscht einmalig: Buchungen (mit Anhängen), Pläne, Import-Entwürfe, Artikel, Lagerorte, Lieferanten, Events. **Bleibt:** Personen, Sitzungen, Protokoll, Hub-Einstellungen (liegen in der Umgebung, nicht in der Datenbank).

Ablauf und Schutz:
1. Nur Rolle Administrator (`data.wipe`); ein Hub-Einzelrecht gibt es dafür nicht.
2. Die Seite zeigt vorab die Anzahl je Tabelle.
3. Eingabe von `ALLES-LOESCHEN` (genau) und der eigenen Anmelde-E-Mail, dann „Start“.
4. Der Server speichert eine Freigabe (`wipe_tokens`): erst **15 Sekunden** nach dem Start ausführbar (der Server lehnt früher ab), gültig **höchstens 5 Minuten**, **einmal**, nur für die auslösende Person. Ein neuer Start macht die alte Freigabe ungültig. Abbrechen jederzeit.
5. Ausführung in **einer Transaktion**; Protokoll `data.wipe` mit Zahlen (ohne Inhalte). Ratenbegrenzung: 5 Versuche je 15 Minuten und Person.

**Vorher eine Sicherung machen:** `deploy/backup.sh`. Danach zeigt die Seite „leer“.

## Rückfall

- Neue Version zurücknehmen: Die Spalten `event_id` und die Tabellen `events`, `wipe_tokens` stören die alte App nicht (additiv), sie darf also einfach wieder laufen.
- Falsche Zuordnung zu Events: harmlos für den Bestand; Zuordnung per Knopf nur für Buchungen ohne Event, sonst Event der Buchungen in der Datenbank zurücksetzen (`update movements set event_id = null where event_id = '<id>'`).
- Nach versehentlichem Leeren: nur aus der Sicherung (`deploy/backup.sh`-Dump einspielen). Ohne Sicherung gibt es kein Zurück.
