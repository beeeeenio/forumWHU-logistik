import type { EventFilter } from "@/lib/event-filter";

/** Event-Filter für Formulare mit GET (Journal, Auswertung, Plan). Standard: alle Events. */
export function EventSelect({ events, value }: { events: { id: string; name: string; archivedAt: Date | null }[]; value: EventFilter }) {
  return (
    <label><span className="label">Event</span>
      <select name="event" defaultValue={value ?? ""} className="field">
        <option value="">alle Events</option>
        <option value="none">ohne Event</option>
        {events.map((e) => <option key={e.id} value={e.id}>{e.name}{e.archivedAt ? " (archiviert)" : ""}</option>)}
      </select>
    </label>
  );
}
