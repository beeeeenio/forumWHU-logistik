# Datenbank-Rollen ohne Superuser (Betriebsanleitung)

Problem: Die App verband sich bisher als `logistik` (= `POSTGRES_USER`, Superuser). Bei einer SQL-Lücke hätte ein Angreifer volle Kontrolle über die Datenbank. Ziel (wie Speaker-CRM, ADR 0007):

| Rolle | Zweck | Rechte |
|---|---|---|
| `logistik_app` | die laufende App | nur SELECT/INSERT/UPDATE/DELETE, kein CREATE, kein Superuser, kein Zugriff auf `_prisma_migrations` |
| `logistik_owner` | Eigentümer der Tabellen, Migrationen | kein Superuser |
| `logistik` | Notfallzugang, Sicherung (`backup.sh` nutzt weiter `pg_dump -U logistik`) | Superuser, wird von der App nicht mehr verwendet |

Das Skript `deploy/db-app-rolle.sql` ist wiederholbar und ändert keine Daten. Es legt die Rollen an, übergibt bestehende Tabellen dem Eigentümer und setzt die App-Rechte samt Standardrechten für künftige Migrationen.

## Auf einem Bestandssystem anwenden (auf dem VPS, nichts davon ist bisher ausgeführt)
Voraussetzung: Compose-Datei und `.env.production.example` aus diesem Stand sind gepullt. **Die App läuft währenddessen normal weiter** (sie nutzt bis Schritt 5 noch `logistik`).
1. **Sicherung** und Wiederherstellungstest: `deploy/backup.sh`; Dateiname notieren. Ohne gültige Sicherung nicht weitermachen.
2. Passwörter erzeugen und in `deploy/.env` eintragen (nur Hex): `APP_DB_USER=logistik_app`, `APP_DB_PASSWORD=…`, `OWNER_DB_USER=logistik_owner`, `OWNER_DB_PASSWORD=…`. **Noch nicht** neu starten.
3. Skript ausführen (Passwörter nur aus der Umgebung):
   ```bash
   cd /opt/logistik/app/deploy && set -a && . ./.env && set +a
   docker compose --env-file .env exec -T -e APP_DB_PASSWORD -e OWNER_DB_PASSWORD db \
     sh -c 'psql -U logistik -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -f -' < db-app-rolle.sql
   ```
   Es läuft in einer Transaktion: bei einem Fehler wird nichts geändert. Die Kontrollausgabe am Ende muss zeigen: beide neuen Rollen `rolsuper = f`, `app_darf_anlegen = f`, `app_darf_users_loeschen = t`.
4. Rollen testen, bevor die App umgestellt wird:
   ```bash
   docker compose --env-file .env exec -T db sh -c 'PGPASSWORD="$0" psql -h 127.0.0.1 -U logistik_app -d "$POSTGRES_DB" -c "select count(*) from users; create table t_probe(x int);"' "$APP_DB_PASSWORD"
   ```
   Erwartet: die Zählung klappt, `create table` wird mit "permission denied" abgelehnt.
5. App umstellen: `docker compose --env-file .env up -d logistik-web`, dann `curl -I http://127.0.0.1:3200/login` (200) und `/api/health`, danach mit einem Konto anmelden, eine Buchung testen. Künftige Migrationen: `docker compose --env-file .env run --rm migrate` (läuft als `logistik_owner`).
6. Nach einigen Tagen Betrieb: Prüfen, dass nichts als `logistik` zugreift (`select usename, count(*) from pg_stat_activity group by 1;`).

## Rückfall
Die Variablen `APP_DB_*` und `OWNER_DB_*` in `deploy/.env` leeren oder löschen und `up -d logistik-web` ausführen: Die Compose-Datei fällt dann auf den Benutzer `logistik` zurück (der Superuser hat weiter alle Rechte, auch auf die jetzt `logistik_owner` gehörenden Tabellen). Das Skript muss dafür nicht zurückgenommen werden; die Rollen können unbenutzt bleiben. Nur bei Bedarf komplett entfernen (als `logistik`): `REASSIGN OWNED BY logistik_owner TO logistik; DROP OWNED BY logistik_app, logistik_owner; DROP ROLE logistik_app, logistik_owner;`, vorher Sicherung.

## Neue Installation
Gleiche Schritte, nur nach dem ersten `up -d db` und ohne Daten; danach zuerst `run --rm migrate`, dann die App starten.

## Grenzen und Hinweise
- Der Notfallbenutzer `logistik` bleibt Superuser (Bootstrap-Rolle der Postgres-Container-Vorlage). Er ist nur im Container über `docker exec` erreichbar, die Datenbank hat keinen Port nach außen. Sein Passwort ist `POSTGRES_PASSWORD`: sicher aufbewahren, nicht in der App verwenden.
- Skripte in `tools` (z. B. `create-user.mts`) laufen als App-Rolle; sie brauchen nur Lese-/Schreibrechte.
- Entwicklung lokal ist unverändert (eigener Benutzer, eigene Datenbank). `test:db` braucht eine Wegwerf-Datenbank, nie die Betriebsdatenbank.
- Nicht geprüft: das Skript wurde bisher nicht gegen eine Datenbank ausgeführt; vor dem Einsatz auf dem Server einmal gegen eine Kopie (Wiederherstellung der Sicherung in einen Testcontainer) probelaufen lassen.
