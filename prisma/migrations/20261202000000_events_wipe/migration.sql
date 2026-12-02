-- Additiv: neue Tabellen und je eine neue, leere Spalte. Bestehende Daten bleiben unverändert (keine automatische Zuordnung).
CREATE TABLE "events" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "starts_on" DATE,
    "ends_on" DATE,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- Höchstens ein aktuelles Event
CREATE UNIQUE INDEX "events_one_active" ON "events" ("active") WHERE "active";

CREATE TABLE "wipe_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ready_at" TIMESTAMP(3) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),

    CONSTRAINT "wipe_tokens_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "wipe_tokens_user_id_idx" ON "wipe_tokens"("user_id");
ALTER TABLE "wipe_tokens" ADD CONSTRAINT "wipe_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "movements" ADD COLUMN "event_id" UUID;
ALTER TABLE "plans" ADD COLUMN "event_id" UUID;
CREATE INDEX "movements_event_id_idx" ON "movements"("event_id");
CREATE INDEX "plans_event_id_idx" ON "plans"("event_id");
ALTER TABLE "movements" ADD CONSTRAINT "movements_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "plans" ADD CONSTRAINT "plans_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;
