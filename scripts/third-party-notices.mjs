import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
const metadata = JSON.parse(
  (await readFile(".verification/cargo-metadata.json", "utf8")).replace(
    /^\uFEFF/,
    "",
  ),
);
const reachable = new Set(metadata.resolve.nodes.map((n) => n.id));
const sections = [
  "DJ Library Assistant — Third-party notices\nGenerated from locked dependencies. The application itself is MIT licensed.\nUnmodified MPL-2.0 sources can be obtained using the versioned source links below.\nNo GPL application reference code is incorporated.",
];
for (const p of metadata.packages
  .filter((p) => p.source && reachable.has(p.id))
  .sort((a, b) => a.name.localeCompare(b.name))) {
  const dir = path.dirname(p.manifest_path);
  let files = (await readdir(dir)).filter((n) =>
    /^(license|licence|copying|copyright|notice)([.\-_]|$)/i.test(n),
  );
  if (p.license_file) files.push(path.basename(p.license_file));
  let section = `${p.name} ${p.version}\nLicense: ${p.license}\nSources: https://crates.io/api/v1/crates/${p.name}/${p.version}/download\nRepository: ${p.repository || ""}\n`;
  for (const file of new Set(files)) {
    try {
      section += `\n${file}\n${await readFile(path.join(dir, file), "utf8")}\n`;
    } catch {
      /* directory or metadata-only license */
    }
  }
  sections.push(section);
}
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
for (const [dir, entry] of Object.entries(lock.packages)) {
  if (!dir || entry.dev) continue;
  try {
    const p = JSON.parse(await readFile(`${dir}/package.json`, "utf8"));
    let section = `${p.name} ${p.version}\nLicense: ${p.license || ""}\nSources: https://registry.npmjs.org/${p.name}/-/${p.name.split("/").at(-1)}-${p.version}.tgz\n`;
    for (const file of (await readdir(dir)).filter((n) =>
      /^(license|licence|copying|copyright|notice)([.\-_]|$)/i.test(n),
    )) {
      try {
        section += `\n${file}\n${await readFile(path.join(dir, file), "utf8")}\n`;
      } catch {}
    }
    sections.push(section);
  } catch {
    /* optional package absent on Windows */
  }
}
await writeFile(
  "docs/THIRD_PARTY_NOTICES.txt",
  sections.join("\n\n" + "=".repeat(72) + "\n\n"),
);
console.log(`${sections.length - 1} dependency notices generated.`);
