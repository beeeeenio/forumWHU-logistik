import { Pencil, Plus, Snowflake, Truck } from "lucide-react";
import Link from "next/link";
import { prisma } from "@/db/prisma";
import { ArticleForm, LocationForm, RemoveButtons, SupplierForm } from "@/components/catalog-forms";
import { Empty } from "@/components/stock-ui";
import { buildTree, flatten, isCooled, pathName } from "@/lib/domain/tree";
import { fmtEuro } from "@/lib/format";
import { ARTICLE_EDIT_KEYS, CATALOG_KEYS, LOCATION_EDIT_KEYS, SUPPLIER_EDIT_KEYS } from "@/lib/permissions";
import { can, canAny, requirePermission } from "@/lib/session";
import type { User } from "@/generated/prisma/client";
import { cn } from "@/lib/utils";

export const metadata = { title: "Stammdaten" };

const TABS = [{ id: "orte", label: "Lagerorte" }, { id: "artikel", label: "Artikel" }, { id: "lieferanten", label: "Lieferanten" }] as const;
const KIND_LABEL = { SITE: "Gebäude / Gelände", ROOM: "Raum", COLD: "Kühlraum", TRAILER: "Kühlanhänger" } as const;

export default async function StammdatenPage({ searchParams }: PageProps<"/stammdaten">) {
  const user = await requirePermission(...CATALOG_KEYS);
  const sp = await searchParams;
  const visible = TABS.filter((t) => canAny(user, t.id === "orte" ? LOCATION_EDIT_KEYS : t.id === "artikel" ? ARTICLE_EDIT_KEYS : SUPPLIER_EDIT_KEYS));
  const tab = visible.find((t) => t.id === sp.tab)?.id ?? visible[0]?.id ?? "orte";

  return (
    <div className="page space-y-5">
      <div><h1 className="h1">Stammdaten</h1><p className="text-sm"><Link href="/import" className="inline-flex min-h-11 items-center underline">Aus Excel/CSV importieren</Link></p><p className="text-sm text-muted-foreground">Lagerorte, Artikel und Lieferanten pflegen. Was schon verwendet wurde, wird archiviert statt gelöscht – die Historie bleibt.</p></div>
      <nav className="flex gap-2" aria-label="Bereich">
        {visible.map((t) => <Link key={t.id} href={`/stammdaten?tab=${t.id}`} aria-current={tab === t.id ? "page" : undefined} className={cn("btn flex-1 sm:flex-none", tab === t.id ? "border-transparent bg-navy text-white dark:bg-primary dark:text-primary-foreground" : "bg-card text-heading")}>{t.label}</Link>)}
      </nav>
      {tab === "orte" && <Orte user={user} />}
      {tab === "artikel" && <Artikel user={user} />}
      {tab === "lieferanten" && <Lieferanten user={user} />}
    </div>
  );
}

async function Orte({ user }: { user: User }) {
  const locations = await prisma.location.findMany();
  const active = locations.filter((l) => !l.archivedAt);
  const archived = locations.filter((l) => l.archivedAt);
  const tree = flatten(buildTree(active));
  const options = tree.map((n) => ({ id: n.loc.id, label: pathName(locations, n.loc.id) }));
  return (
    <div className="space-y-4">
      {can(user, "locations.qr") && <p className="text-sm"><Link href="/qr" className="inline-flex min-h-11 items-center underline">QR-Etiketten für alle Lagerorte drucken</Link></p>}
      {can(user, "locations.create") && <details className="card p-4"><summary className="flex items-center gap-2 font-medium text-heading"><Plus className="size-5" />Neuer Lagerort</summary><div className="mt-4"><LocationForm options={options} /></div></details>}
      {tree.length === 0 ? <Empty title="Noch keine Lagerorte" /> : (
        <ul className="space-y-2">
          {tree.map((n) => (
            <li key={n.loc.id} style={{ marginLeft: `${Math.min(n.depth, 4) * 1.25}rem` }} className="card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex flex-wrap items-center gap-2">
                  {n.loc.kind === "TRAILER" ? <Truck className="size-4 text-muted-foreground" /> : isCooled(locations, n.loc.id) ? <Snowflake className="size-4 text-sky-600 dark:text-sky-300" /> : null}
                  <Link href={`/orte/${n.loc.id}`} className="inline-flex min-h-11 items-center font-medium text-heading hover:underline">{n.loc.name}</Link>
                  {n.loc.code && n.loc.code !== n.loc.name && <span className="chip-muted">{n.loc.code}</span>}
                  <span className="text-xs text-muted-foreground">{KIND_LABEL[n.loc.kind]}</span>
                </span>
              </div>
              {canAny(user, ["locations.edit", "locations.archive", "locations.delete"]) && <details className="mt-2"><summary className="inline-flex items-center gap-1 text-sm text-muted-foreground underline"><Pencil className="size-3.5" />Bearbeiten</summary>
                <div className="mt-3 space-y-3">{can(user, "locations.edit") && <LocationForm values={{ id: n.loc.id, name: n.loc.name, code: n.loc.code, parentId: n.loc.parentId, kind: n.loc.kind, cooled: n.loc.cooled, note: n.loc.note, sortOrder: n.loc.sortOrder }} options={options} />}{canAny(user, ["locations.archive", "locations.delete"]) && <RemoveButtons kind="location" id={n.loc.id} />}</div>
              </details>}
            </li>
          ))}
        </ul>
      )}
      {archived.length > 0 && (
        <details className="card p-4"><summary className="font-medium text-heading">Archiviert ({archived.length})</summary>
          <ul className="mt-3 space-y-2">{archived.map((l) => <li key={l.id} className="flex flex-wrap items-center justify-between gap-2"><span>{pathName(locations, l.id)}</span>{can(user, "locations.archive") && <RemoveButtons kind="location" id={l.id} archived />}</li>)}</ul></details>
      )}
    </div>
  );
}

async function Artikel({ user }: { user: User }) {
  const articles = await prisma.article.findMany({ orderBy: { name: "asc" } });
  const active = articles.filter((a) => !a.archivedAt);
  const archived = articles.filter((a) => a.archivedAt);
  const categories = [...new Set(articles.map((a) => a.category))];
  return (
    <div className="space-y-4">
      {can(user, "articles.create") && <details className="card p-4"><summary className="flex items-center gap-2 font-medium text-heading"><Plus className="size-5" />Neuer Artikel</summary><div className="mt-4"><ArticleForm categories={categories} /></div></details>}
      {active.length === 0 ? <Empty title="Noch keine Artikel">Artikel entstehen auch direkt beim Buchen („＋ Neuer Artikel“).</Empty> : (
        <ul className="space-y-2">
          {active.map((a) => (
            <li key={a.id} className="card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/artikel/${a.id}`} className="inline-flex min-h-11 items-center font-medium text-heading hover:underline">{a.name}</Link>
                <span className="chip-muted">{a.category}</span><span className="text-xs text-muted-foreground">je {a.unit}</span>
                {a.returnable && <span className="chip-muted">Pfand {fmtEuro(a.depositCents)}</span>}
                {a.needsCooling && <span className="chip border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-300"><Snowflake className="size-3" />kühlen</span>}
              </div>
              {canAny(user, ["articles.edit", "articles.archive", "articles.delete"]) && <details className="mt-2"><summary className="inline-flex items-center gap-1 text-sm text-muted-foreground underline"><Pencil className="size-3.5" />Bearbeiten</summary>
                <div className="mt-3 space-y-3">{can(user, "articles.edit") && <ArticleForm categories={categories} values={{ id: a.id, name: a.name, aliases: a.aliases, category: a.category, unit: a.unit, returnable: a.returnable, depositCents: a.depositCents, needsCooling: a.needsCooling, minStock: a.minStock, note: a.note }} />}{canAny(user, ["articles.archive", "articles.delete"]) && <RemoveButtons kind="article" id={a.id} />}</div>
              </details>}
            </li>
          ))}
        </ul>
      )}
      {archived.length > 0 && (
        <details className="card p-4"><summary className="font-medium text-heading">Archiviert ({archived.length})</summary>
          <ul className="mt-3 space-y-2">{archived.map((a) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-2"><span>{a.name}</span>{can(user, "articles.archive") && <RemoveButtons kind="article" id={a.id} archived />}</li>)}</ul></details>
      )}
    </div>
  );
}

async function Lieferanten({ user }: { user: User }) {
  const suppliers = await prisma.supplier.findMany({ orderBy: { name: "asc" } });
  const active = suppliers.filter((s) => !s.archivedAt);
  return (
    <div className="space-y-4">
      {can(user, "suppliers.create") && <details className="card p-4"><summary className="flex items-center gap-2 font-medium text-heading"><Plus className="size-5" />Neuer Lieferant</summary><div className="mt-4"><SupplierForm /></div></details>}
      {active.length === 0 ? <Empty title="Noch keine Lieferanten">Lieferanten entstehen auch automatisch beim Erfassen eines Eingangs.</Empty> : (
        <ul className="space-y-2">
          {active.map((s) => (
            <li key={s.id} className="card p-3">
              <p className="font-medium text-heading">{s.name}{s.note && <span className="ml-2 text-sm font-normal text-muted-foreground">{s.note}</span>}</p>
              {canAny(user, ["suppliers.edit", "suppliers.archive", "suppliers.delete"]) && <details className="mt-2"><summary className="inline-flex items-center gap-1 text-sm text-muted-foreground underline"><Pencil className="size-3.5" />Bearbeiten</summary>
                <div className="mt-3 space-y-3">{can(user, "suppliers.edit") && <SupplierForm values={{ id: s.id, name: s.name, note: s.note }} />}{canAny(user, ["suppliers.archive", "suppliers.delete"]) && <RemoveButtons kind="supplier" id={s.id} />}</div>
              </details>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
