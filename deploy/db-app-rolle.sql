-- Eigene Datenbank-Rollen für Logistik, ohne Superuser-Rechte (Befund 8 der Sicherheitsprüfung, Muster: Speaker-CRM ADR 0007).
--
--   logistik_owner  besitzt die Tabellen, führt Migrationen aus (kein Superuser, kann sich nicht anmelden außer für Migrationen)
--   logistik_app    die App: nur lesen/schreiben (SELECT, INSERT, UPDATE, DELETE), kein CREATE, kein Superuser
--   logistik        bleibt als Notfallzugang (Superuser aus POSTGRES_USER) für Sicherung (pg_dump) und Wartung; die App nutzt ihn nicht mehr
--
-- Sicher wiederholbar (idempotent) und ändert keine Daten. Aufruf (Passwörter nur über die Umgebung, nie in der Befehlszeile):
--   export APP_DB_PASSWORD="$(openssl rand -hex 24)" OWNER_DB_PASSWORD="$(openssl rand -hex 24)"   # und in deploy/.env eintragen
--   docker compose --env-file .env exec -T -e APP_DB_PASSWORD -e OWNER_DB_PASSWORD db \
--     sh -c 'psql -U logistik -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -f -' < db-app-rolle.sql
-- Nach JEDER Migration (migrate läuft als logistik_owner) sind die Rechte für neue Tabellen schon über DEFAULT PRIVILEGES gesetzt;
-- bei Zweifel dieses Skript erneut ausführen.
\set ON_ERROR_STOP on
\getenv app_pw APP_DB_PASSWORD
\getenv owner_pw OWNER_DB_PASSWORD
\if :{?app_pw} \else \echo 'APP_DB_PASSWORD fehlt'  \quit \endif
\if :{?owner_pw} \else \echo 'OWNER_DB_PASSWORD fehlt' \quit \endif

BEGIN;

-- Rollen anlegen (falls neu) und Passwörter setzen; ausdrücklich ohne Superuser, createdb, createrole
SELECT 'CREATE ROLE logistik_owner LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'logistik_owner') \gexec
SELECT 'CREATE ROLE logistik_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'logistik_app') \gexec
SELECT format('ALTER ROLE logistik_owner NOSUPERUSER PASSWORD %L', :'owner_pw') \gexec
SELECT format('ALTER ROLE logistik_app NOSUPERUSER PASSWORD %L', :'app_pw') \gexec

-- Zugriff auf die Datenbank nur für diese Rollen (PUBLIC verliert CONNECT; der Notfallbenutzer ist Superuser und braucht es nicht)
SELECT format('REVOKE CONNECT ON DATABASE %I FROM PUBLIC', current_database()) \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO logistik_app, logistik_owner', current_database()) \gexec
SELECT format('ALTER DATABASE %I OWNER TO logistik_owner', current_database()) \gexec

-- Schema: niemand außer dem Eigentümer darf Objekte anlegen
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO logistik_owner;
GRANT USAGE ON SCHEMA public TO logistik_app;

-- Bestehende Objekte (Bestandssystem: gehören bisher dem Benutzer logistik) dem Eigentümer übergeben.
-- Bewusst gezielt statt REASSIGN OWNED (das scheitert beim Gründungs-Superuser an Systemobjekten).
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT format('ALTER TABLE %I.%I OWNER TO logistik_owner', schemaname, tablename) AS q FROM pg_tables WHERE schemaname = 'public' AND tableowner <> 'logistik_owner' LOOP EXECUTE r.q; END LOOP;
  FOR r IN SELECT format('ALTER SEQUENCE %I.%I OWNER TO logistik_owner', sequence_schema, sequence_name) AS q FROM information_schema.sequences WHERE sequence_schema = 'public' LOOP EXECUTE r.q; END LOOP;
  FOR r IN SELECT format('ALTER VIEW %I.%I OWNER TO logistik_owner', schemaname, viewname) AS q FROM pg_views WHERE schemaname = 'public' AND viewowner <> 'logistik_owner' LOOP EXECUTE r.q; END LOOP;
  FOR r IN SELECT format('ALTER TYPE public.%I OWNER TO logistik_owner', t.typname) AS q FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
           WHERE n.nspname = 'public' AND t.typtype = 'e' AND pg_get_userbyid(t.typowner) <> 'logistik_owner' LOOP EXECUTE r.q; END LOOP;
  FOR r IN SELECT format('ALTER FUNCTION %s OWNER TO logistik_owner', p.oid::regprocedure) AS q FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.prokind = 'f' AND pg_get_userbyid(p.proowner) <> 'logistik_owner' AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e') LOOP EXECUTE r.q; END LOOP;
END $$;

-- App-Rechte: nur Daten lesen und schreiben, keine Struktur, kein TRUNCATE
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM logistik_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO logistik_app;
REVOKE ALL ON TABLE public._prisma_migrations FROM logistik_app;   -- Migrationsverlauf gehört nur dem Eigentümer
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO logistik_app;

-- Künftige Tabellen aus Migrationen (laufen als logistik_owner) bekommen dieselben App-Rechte automatisch
ALTER DEFAULT PRIVILEGES FOR ROLE logistik_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO logistik_app;
ALTER DEFAULT PRIVILEGES FOR ROLE logistik_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO logistik_app;

COMMIT;

-- Kontrolle (nur Ausgabe):
SELECT rolname, rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname IN ('logistik', 'logistik_owner', 'logistik_app') ORDER BY 1;
SELECT has_schema_privilege('logistik_app', 'public', 'CREATE') AS app_darf_anlegen, has_table_privilege('logistik_app', 'public.users', 'DELETE') AS app_darf_users_loeschen;
