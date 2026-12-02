// Schreibt docs/hub-katalog.json aus der Rechteliste (src/lib/permissions.ts). Aufruf: npx tsx scripts/hub-katalog.mts
import { writeFileSync } from "node:fs";
import { buildHubCatalog } from "../src/lib/permissions.ts";

writeFileSync(new URL("../docs/hub-katalog.json", import.meta.url), JSON.stringify(buildHubCatalog(), null, 2) + "\n");
console.log("docs/hub-katalog.json geschrieben");
