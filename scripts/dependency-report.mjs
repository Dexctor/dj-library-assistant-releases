import { readFile, writeFile } from "node:fs/promises";
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
const rows = [];
for (const [location, entry] of Object.entries(lock.packages)) {
  if (!location) continue;
  try {
    const p = JSON.parse(await readFile(`${location}/package.json`, "utf8"));
    rows.push({
      name: p.name,
      version: p.version,
      license: p.license ?? p.licenses ?? "voir paquet",
      developmentOnly: !!entry.dev,
    });
  } catch {
    /* platform-only optional package not installed */
  }
}
rows.sort((a, b) => a.name.localeCompare(b.name));
await writeFile("docs/npm-licenses.json", JSON.stringify(rows, null, 2));
console.log(`${rows.length} paquets JavaScript documentés.`);
