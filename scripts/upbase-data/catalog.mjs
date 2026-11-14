// Build a local data catalog (tables + columns) from Redash schemas, enriched with
// OpenMetadata types and descriptions for ClickHouse. Names only, no row data is read.
//
//   npm run catalog                 production sources + ClickHouse + Upbase metrics
//   npm run catalog -- --all        also staging sources
//
// Output goes to .data/catalog/ (gitignored: the repo is public, schemas are internal).
//   README.md        index of sources, counts, how to query
//   <source>.md      one file per data source: tables and columns
//   columns.tsv      flat list: source, table, column, type, description (grep-friendly)
//   catalog.json     everything, machine-readable
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { baseUrl, env, http, parseArgs, run } from "./lib.mjs";

const OUT = ".data/catalog";
const R = baseUrl("REDASH_URL");
const RH = { Authorization: `Key ${env("REDASH_API_KEY")}` };
const O = baseUrl("OPENMETADATA_URL").replace(/\/api$/, "");
const OH = { Authorization: `Bearer ${env("OPENMETADATA_TOKEN")}` };
const redash = (p) => http(`${R}/api${p}`, { headers: RH });
const om = (p) => http(`${O}/api/v1${p}`, { headers: OH });

const NO_SCHEMA = new Set(["google_spreadsheets", "results"]);
// Copies, backups and tool tables: listed by name only.
const AUX = /^(_|bk_|bak_|hdb_catalog\.)|(_bk|_bak|_backup|_old|_tmp)(_|$)|_\d{8,}$/i;
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&(\w+);/g, (m, k) => ENT[k] ?? m);
const clean = (s) => decode(s ?? "").replace(/\s+/g, " ").replace(/\|/g, "/").trim();
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Group partitions like orders_p0..orders_p63 or x_2026_01 into one entry.
function groupTables(tables) {
  const parts = new Map();
  const re = /^(.*?)(?:_p\d+|_\d{4}_\d{2}|_\d{6})$/;
  for (const t of tables) {
    const m = t.name.match(re);
    if (m) (parts.get(m[1]) ?? parts.set(m[1], []).get(m[1])).push(t);
  }
  const out = [];
  const absorbed = new Set();
  for (const [base, list] of parts) {
    if (list.length < 2) continue;
    list.forEach((t) => absorbed.add(t.name));
    const parent = tables.find((t) => t.name === base);
    out.push({ ...(parent ?? list[0]), name: base, partitions: list.length, hasParent: !!parent });
    if (parent) absorbed.add(parent.name);
  }
  for (const t of tables) if (!absorbed.has(t.name)) out.push(t);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

async function omClickhouse() {
  const map = new Map();
  let after;
  do {
    const r = await om(`/tables?limit=200&fields=columns&include=non-deleted${after ? `&after=${after}` : ""}`);
    for (const t of r.data) {
      // fqn: clickhouse.default.<schema>.<table>  ->  key "<schema>.<table>" as Redash names them
      const key = t.fullyQualifiedName.split(".").slice(2).join(".");
      map.set(key, {
        description: clean(t.description),
        type: t.tableType,
        columns: new Map((t.columns ?? []).map((c) => [c.name, { type: c.dataTypeDisplay ?? c.dataType, description: clean(c.description) }])),
      });
    }
    after = r.paging?.after;
  } while (after);
  return map;
}

run(async () => {
  const { flags } = parseArgs(process.argv.slice(2));
  const sources = (await redash("/data_sources"))
    .filter((s) => flags.all || !s.name.toLowerCase().startsWith("staging"))
    .sort((a, b) => a.name.localeCompare(b.name));

  console.error("OpenMetadata: reading ClickHouse tables...");
  const omMap = await omClickhouse();
  console.error(`  ${omMap.size} tables`);

  const catalog = [];
  for (const s of sources) {
    const entry = { id: s.id, name: s.name, type: s.type, tables: [], note: "" };
    catalog.push(entry);
    if (NO_SCHEMA.has(s.type)) {
      entry.note = "No schema in Redash for this type.";
      continue;
    }
    let schema;
    try {
      schema = (await redash(`/data_sources/${s.id}/schema`)).schema;
    } catch (e) {
      entry.note = `Schema not readable: ${e.message.slice(0, 80)}`;
    }
    if (!schema) {
      entry.note ||= "Schema not readable from Redash.";
      console.error(`- ${s.name}: ${entry.note}`);
      continue;
    }
    const isCh = s.type === "clickhouse";
    entry.tables = schema.map((t) => {
      const meta = isCh ? omMap.get(t.name) : undefined;
      const cols = (t.columns ?? []).map((c) => {
        const name = typeof c === "string" ? c : c.name;
        const m = meta?.columns.get(name);
        return { name, type: m?.type ?? (typeof c === "object" ? c.type ?? "" : ""), description: m?.description ?? "" };
      });
      cols.sort((a, b) => (a.name === "id" ? -1 : b.name === "id" ? 1 : a.name.localeCompare(b.name)));
      return { name: t.name, description: meta?.description ?? "", kind: meta?.type ?? "", columns: cols };
    });
    console.error(`- ${s.name}: ${entry.tables.length} tables`);
  }

  mkdirSync(OUT, { recursive: true });
  const today = new Date().toISOString().slice(0, 10);
  for (const f of readdirSync(OUT)) if (f.endsWith(".md")) rmSync(`${OUT}/${f}`);
  const tsv = ["source_id\tsource\ttable\tcolumn\ttype\tdescription"];
  const index = [];

  for (const src of catalog) for (const t of src.tables) for (const c of t.columns) tsv.push([src.id, src.name, t.name, c.name, c.type, c.description].join("\t"));

  // One page per ClickHouse schema (dbt_prod, upbase_prod, ...): a single page is too large to read.
  const pages = catalog.flatMap((src) => {
    if (src.type !== "clickhouse") return [src];
    const by = new Map();
    for (const t of src.tables) {
      const schema = t.name.includes(".") ? t.name.split(".")[0] : "default";
      (by.get(schema) ?? by.set(schema, []).get(schema)).push(t);
    }
    return [...by].sort().map(([schema, tables]) => ({ ...src, name: `${src.name} ${schema}`, tables }));
  });

  for (const src of pages) {
    if (!src.tables.length) {
      index.push(`| ${src.id} | ${src.name} | ${src.type} | 0 | 0 | ${src.note} |`);
      continue;
    }
    const grouped = groupTables(src.tables);
    const main = grouped.filter((t) => !AUX.test(t.name));
    const aux = grouped.filter((t) => AUX.test(t.name));
    const ncols = src.tables.reduce((a, t) => a + t.columns.length, 0);
    const file = `${slug(src.name)}.md`;
    index.push(`| ${src.id} | [${src.name}](${file}) | ${src.type} | ${src.tables.length} | ${ncols} | ${main.length} main tables after grouping partitions |`);

    const L = [
      `# ${src.name}`,
      "",
      `Redash data source id **${src.id}** (${src.type}). Generated ${today} by \`npm run catalog\`. Names only, no data.`,
      "",
      `Query: \`npm run -s redash -- sql ${src.id} "SELECT ... LIMIT 100"\``,
      "",
      `${src.tables.length} tables in Redash, shown as ${main.length} main tables + ${aux.length} backup/system tables.`,
      "Partitions (`_p0.._pN`, `_YYYY_MM`) are grouped: query the parent table name when it exists.",
      "",
      "## Tables",
      "",
      ...main.map((t) => `- [${t.name}](#${slug(t.name)})${t.partitions ? ` (${t.partitions} partitions)` : ""}${t.description ? `: ${t.description.slice(0, 100)}` : ""}`),
      "",
    ];
    for (const t of main) {
      L.push(`### ${t.name}`, "");
      if (t.partitions) L.push(`${t.partitions} partitions${t.hasParent ? "; parent table exists" : "; no parent table, query a partition or UNION"}.`, "");
      if (t.kind) L.push(`Type: ${t.kind}`, "");
      if (t.description) L.push(t.description, "");
      const hasMeta = t.columns.some((c) => c.type || c.description);
      if (hasMeta) {
        L.push("| column | type | description |", "|---|---|---|");
        for (const c of t.columns) L.push(`| ${c.name} | ${c.type} | ${c.description} |`);
      } else {
        L.push(t.columns.map((c) => `\`${c.name}\``).join(", ") || "(no columns listed)");
      }
      L.push("");
    }
    if (aux.length) L.push("## Backup / system tables (names only)", "", aux.map((t) => `\`${t.name}\``).join(", "), "");
    writeFileSync(`${OUT}/${file}`, L.join("\n"));
  }

  const totalT = catalog.reduce((a, s) => a + s.tables.length, 0);
  const totalC = catalog.reduce((a, s) => a + s.tables.reduce((b, t) => b + t.columns.length, 0), 0);
  writeFileSync(
    `${OUT}/README.md`,
    [
      "# UpBase data catalog",
      "",
      `Generated ${today} from Redash (${R}) and OpenMetadata (${O}). Rebuild: \`npm run catalog\` (\`-- --all\` adds staging).`,
      `${catalog.length} data sources, ${totalT} tables, ${totalC} columns. Names, types and descriptions only: no row data was read.`,
      "Staging sources are left out by default (same structure as production).",
      "",
      "Kept in .data/ (gitignored) because the GitHub repo is public and these schemas are internal.",
      "",
      "## Find something",
      "",
      "```bash",
      "grep -i 'store_id' .data/catalog/columns.tsv | cut -f2,3 | sort -u   # which tables have a column",
      "grep -il 'livestream' .data/catalog/*.md                             # which sources mention a table",
      "npm run -s om -- table clickhouse.default.dbt_prod.<table>           # live detail from OpenMetadata",
      "npm run -s redash -- sql <source_id> \"SELECT * FROM <table> LIMIT 20\"",
      "```",
      "",
      "Column types and descriptions exist only for ClickHouse (from OpenMetadata). Postgres sources",
      "have column names only. Meaning of a table or column is not confirmed unless its description says so.",
      "",
      "## Sources",
      "",
      "| id | source | type | tables | columns | note |",
      "|---|---|---|---|---|---|",
      ...index,
      "",
    ].join("\n"),
  );
  writeFileSync(`${OUT}/columns.tsv`, tsv.join("\n") + "\n");
  writeFileSync(`${OUT}/catalog.json`, JSON.stringify({ generated: today, sources: catalog }, null, 1));
  console.error(`\n${totalT} tables, ${totalC} columns -> ${OUT}/`);
});
