import { Pencil } from "lucide-react";
import { AssignForm, EventArchiveButton, EventForm, RenameForm, WipePending, WipeStartForm } from "@/components/settings-forms";
import { WIPE_LABEL, WIPE_TABLES, WIPE_TOKEN_TTL_MS, isEmptyCounts, wipeTiming } from "@/lib/domain/wipe";
import { can, requirePermission } from "@/lib/session";
import { countUnassigned, listEvents } from "@/services/events";
import { listValues } from "@/services/taxonomy";
import { openWipeToken, wipeCounts } from "@/services/wipe";

export const metadata = { title: "Tool-Einstellungen" };

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");
const de = (d: Date | null) => (d ? ymd(d).split("-").reverse().join(".") : "");

export default async function ToolEinstellungenPage() {
  const user = await requirePermission("settings.view");
  const [events, unassigned, categories, units] = await Promise.all([listEvents(), countUnassigned(), listValues("category"), listValues("unit")]);
  const manage = can(user, "events.manage");
  const canSwitch = can(user, "events.switch");
  const merge = can(user, "catalog.merge");
  const active = events.filter((e) => !e.archivedAt);

  return (
    <div className="page space-y-8">
      <div><h1 className="h1">Tool-Einstellungen</h1><p className="text-sm text-muted-foreground">Events, Kategorien und Einheiten. Der Bestand zählt immer alle Buchungen – Events ordnen sie nur zu.</p></div>

      <section className="space-y-3" aria-labelledby="events">
        <h2 id="events" className="text-lg">Events</h2>
        <p className="text-sm text-muted-foreground">Das aktuelle Event wählst du oben in der Kopfzeile. Neue Buchungen und Pläne bekommen es automatisch.</p>
        {manage && <details className="card p-4"><summary className="font-medium text-heading">Neues Event</summary><div className="mt-4"><EventForm canSwitch={canSwitch} /></div></details>}
        {events.length === 0 ? <p className="card p-4 text-sm text-muted-foreground">Noch kein Event angelegt.</p> : (
          <ul className="space-y-2">
            {events.map((e) => (
              <li key={e.id} className="card space-y-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div><p className="font-medium text-heading">{e.name}</p>{(e.startsOn || e.endsOn) && <p className="text-xs text-muted-foreground">{de(e.startsOn)} – {de(e.endsOn)}</p>}</div>
                  <div className="flex gap-2">{e.active && <span className="chip-ok">aktuell</span>}{e.archivedAt && <span className="chip-muted">archiviert</span>}</div>
                </div>
                {manage && (
                  <div className="flex flex-wrap items-start gap-2">
                    <details className="w-full"><summary className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm underline"><Pencil className="size-3.5" />Bearbeiten</summary><div className="mt-3"><EventForm values={{ id: e.id, name: e.name, startsOn: ymd(e.startsOn), endsOn: ymd(e.endsOn) }} /></div></details>
                    <EventArchiveButton id={e.id} archived={Boolean(e.archivedAt)} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {manage && active.length > 0 && (unassigned.movements > 0 || unassigned.plans > 0) && (
          <div className="card p-4"><h3 className="mb-2 font-medium text-heading">Bestehende Buchungen zuordnen</h3><AssignForm events={active} movements={unassigned.movements} plans={unassigned.plans} /></div>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="kategorien">
        <h2 id="kategorien" className="text-lg">Kategorien</h2>
        <p className="text-sm text-muted-foreground">Umbenennen ändert alle Artikel mit dieser Kategorie. Ein schon vorhandener Name legt beide zusammen.</p>
        {categories.length === 0 ? <p className="card p-4 text-sm text-muted-foreground">Keine Artikel.</p> : (
          <ul className="space-y-2">{categories.map((c) => <li key={c.value} className="card p-3"><p className="mb-2 text-sm"><span className="font-medium text-heading">{c.value}</span> <span className="text-muted-foreground">· {c.count} Artikel</span></p>{merge && <RenameForm field="category" value={c.value} options={categories.map((x) => x.value)} />}</li>)}</ul>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="einheiten">
        <h2 id="einheiten" className="text-lg">Einheiten</h2>
        <p className="text-sm text-muted-foreground">Einzahl, wie gebucht wird (Kiste, Stück). Umbenennen oder zusammenlegen wie bei Kategorien.</p>
        {units.length === 0 ? <p className="card p-4 text-sm text-muted-foreground">Keine Artikel.</p> : (
          <ul className="space-y-2">{units.map((c) => <li key={c.value} className="card p-3"><p className="mb-2 text-sm"><span className="font-medium text-heading">{c.value}</span> <span className="text-muted-foreground">· {c.count} Artikel</span></p>{merge && <RenameForm field="unit" value={c.value} options={units.map((x) => x.value)} />}</li>)}</ul>
        )}
      </section>

      {can(user, "data.wipe") && <DangerZone user={user} />}
    </div>
  );
}

async function DangerZone({ user }: { user: Parameters<typeof openWipeToken>[0] }) {
  const now = new Date();
  const [counts, token] = await Promise.all([wipeCounts(), openWipeToken(user, now)]);
  const empty = isEmptyCounts(counts);
  const timing = token ? wipeTiming(token, now) : null;
  return (
    <section className="space-y-3 rounded-2xl border-2 border-danger/50 p-4" aria-labelledby="gefahr">
      <h2 id="gefahr" className="text-lg text-danger">Gefahrenzone: Alles leeren</h2>
      <p className="text-sm">Löscht einmalig alle Daten unwiderruflich. Personen, Anmeldungen, Protokoll und Hub-Einstellungen bleiben. <strong>Vorher eine Sicherung machen</strong> (<code>deploy/backup.sh</code>).</p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {WIPE_TABLES.map((k) => <div key={k} className="card px-3 py-2"><dt className="label !mb-0">{WIPE_LABEL[k]}</dt><dd className="font-semibold tabular-nums text-heading">{counts[k].toLocaleString("de-DE")}</dd></div>)}
      </dl>
      {empty ? <p className="rounded-xl bg-ok/10 p-3 text-sm text-ok" role="status">Leer. Es sind keine Daten mehr vorhanden. Falls noch nicht geschehen: Sicherung mit deploy/backup.sh machen, bevor neue Daten kommen.</p>
        : token && timing && (timing.state === "wait" || timing.state === "ready") ? (
          <WipePending token={token.id} secondsLeft={timing.state === "wait" ? timing.secondsLeft : 0} minutesValid={Math.max(1, Math.round(Math.min(WIPE_TOKEN_TTL_MS, token.expiresAt.getTime() - now.getTime()) / 60_000))} />
        ) : <WipeStartForm />}
    </section>
  );
}
