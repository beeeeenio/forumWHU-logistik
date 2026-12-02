import { ChartColumn, FileUp, ClipboardCheck, LogOut, QrCode, ScrollText, Settings2, SlidersHorizontal, Users } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { CATALOG_KEYS, IMPORT_KEYS } from "@/lib/permissions";
import { ROLE_LABEL } from "@/lib/roles";
import { can, canAny, requireUser } from "@/lib/session";

export const metadata = { title: "Mehr" };

export default async function MehrPage() {
  const user = await requireUser();
  const links = [
    { href: "/import", label: "Excel-Import", help: "Bestand, Artikel, Orte, Lieferanten aus Excel/CSV", icon: FileUp, show: canAny(user, IMPORT_KEYS) },
    { href: "/auswertung", label: "Auswertung", help: "Verbrauch je Tag und Artikel", icon: ChartColumn, show: can(user, "reports.view") },
    { href: "/inventur", label: "Inventur", help: "Raum zählen, Abweichungen buchen", icon: ClipboardCheck, show: can(user, "inventory.count") },
    { href: "/qr", label: "QR-Etiketten", help: "Für Türen und Regale ausdrucken", icon: QrCode, show: can(user, "locations.qr") },
    { href: "/journal", label: "Journal", help: "Alle Buchungen, filtern, stornieren, Excel-Export", icon: ScrollText, show: can(user, "journal.view") },
    { href: "/stammdaten", label: "Stammdaten", help: "Lagerorte, Artikel, Lieferanten", icon: Settings2, show: canAny(user, CATALOG_KEYS) },
    { href: "/tool-einstellungen", label: "Tool-Einstellungen", help: "Events, Kategorien, Einheiten", icon: SlidersHorizontal, show: can(user, "settings.view") },
    { href: "/admin", label: "Personen", help: "Zugänge und Rollen verwalten", icon: Users, show: can(user, "users.view") },
  ].filter((l) => l.show);
  return (
    <div className="page space-y-6">
      <h1 className="h1">Mehr</h1>
      <div className="grid gap-3">
        {links.map(({ href, label, help, icon: Icon }) => (
          <Link key={href} href={href} className="card flex items-center gap-4 p-4">
            <Icon className="size-6 text-heading" />
            <span><span className="block font-medium text-heading">{label}</span><span className="text-sm text-muted-foreground">{help}</span></span>
          </Link>
        ))}
      </div>
      <div className="card flex items-center justify-between p-4">
        <span><span className="block font-medium text-heading">{user.displayName}</span><span className="text-sm text-muted-foreground">{ROLE_LABEL[user.role]}</span></span>
        <ThemeToggle />
      </div>
      <form action="/api/auth/logout" method="post"><button className="btn-secondary w-full"><LogOut className="size-4" />Abmelden</button></form>
    </div>
  );
}
