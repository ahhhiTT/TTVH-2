// Shared helpers for the UpBase data CLIs. No dependencies: Node's fetch + --env-file.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export function env(name) {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`Missing ${name}. Fill it in .env.local (see .env.example).`);
    process.exit(2);
  }
  return v;
}

export function baseUrl(name) {
  return env(name).replace(/\/+$/, "");
}

export async function http(url, { headers = {}, method = "GET", body } = {}) {
  const res = await fetch(url, {
    method,
    headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`${method} ${new URL(url).pathname} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${method} ${new URL(url).pathname} -> not JSON (check the URL): ${text.slice(0, 120)}`);
  }
}

// Parse argv into positional args and --key value / --key=value flags.
export function parseArgs(argv) {
  const pos = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split(/=(.*)/s);
      if (v !== undefined) flags[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith("--")) flags[k] = argv[++i];
      else flags[k] = true;
    } else pos.push(a);
  }
  return { pos, flags };
}

function csvCell(v) {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(columns, rows) {
  return [columns.map(csvCell).join(","), ...rows.map((r) => columns.map((c) => csvCell(r[c])).join(","))].join("\n") + "\n";
}

// Print rows as a table (stdout) or save as .csv / .json when --out is given.
export function emitRows(columns, rows, out) {
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, out.endsWith(".json") ? JSON.stringify(rows, null, 2) : toCsv(columns, rows));
    console.error(`${rows.length} rows -> ${out}`);
    return;
  }
  console.table(rows.slice(0, 50), columns);
  if (rows.length > 50) console.error(`showing 50 of ${rows.length} rows; use --out file.csv for all`);
}

export function run(main) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
