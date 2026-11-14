// Redash CLI (read). Usage: npm run redash -- <command>
//   ping                              check URL + key (current user)
//   sources                           list data sources (id, name, type)
//   schema <source_id> [filter]       tables and columns of a data source
//   queries [search]                  list saved queries
//   query <id>                        show a saved query (SQL + parameters)
//   run <id> [--p.name value] [--out f.csv|f.json] [--max-age 0]
//                                     execute a saved query (parameters via --p.<name>)
//   sql <source_id> "<SELECT ...>" [--out f.csv]
//                                     ad-hoc SELECT (only SELECT/WITH allowed here)
import { baseUrl, env, http, parseArgs, emitRows, run } from "./lib.mjs";

const BASE = baseUrl("REDASH_URL");
const H = { Authorization: `Key ${env("REDASH_API_KEY")}` };
const api = (path, opts = {}) => http(`${BASE}/api${path}`, { ...opts, headers: H });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitResult(resp) {
  if (resp.query_result) return resp.query_result;
  let job = resp.job;
  for (let i = 0; i < 600; i++) {
    // status: 1 pending, 2 started, 3 success, 4 failure, 5 cancelled
    if (job.status === 3) return (await api(`/query_results/${job.query_result_id}`)).query_result;
    if (job.status === 4 || job.status === 5) throw new Error(`Query failed: ${job.error || "cancelled"}`);
    await sleep(1000);
    job = (await api(`/jobs/${job.id}`)).job;
  }
  throw new Error("Timed out waiting for the query (10 min).");
}

function emitResult(qr, out) {
  const columns = qr.data.columns.map((c) => c.name);
  console.error(`retrieved ${qr.retrieved_at}, runtime ${qr.runtime?.toFixed?.(2) ?? "?"}s`);
  emitRows(columns, qr.data.rows, out);
}

run(async () => {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  const [cmd, a, b] = pos;
  switch (cmd) {
    case "ping": {
      const me = await api("/session");
      console.log(`OK: ${BASE} as ${me.user?.name ?? "user"} (org ${me.org_slug ?? "?"})`);
      break;
    }
    case "sources": {
      const list = await api("/data_sources");
      emitRows(["id", "name", "type"], list, flags.out);
      break;
    }
    case "schema": {
      if (!a) throw new Error("schema <source_id> [filter]");
      const s = await api(`/data_sources/${a}/schema`);
      const tables = (s.schema ?? []).filter((t) => !b || t.name.toLowerCase().includes(b.toLowerCase()));
      for (const t of tables) {
        const cols = (t.columns ?? []).map((c) => (typeof c === "string" ? c : `${c.name}${c.type ? `:${c.type}` : ""}`));
        console.log(`${t.name}\n  ${cols.join(", ")}`);
      }
      console.error(`${tables.length} tables`);
      break;
    }
    case "queries": {
      const qs = new URLSearchParams({ page_size: "100", ...(a ? { q: a } : {}) });
      const r = await api(`/queries${a ? "/search" : ""}?${qs}`);
      const rows = (r.results ?? r).map((q) => ({
        id: q.id, name: q.name, source: q.data_source_id, updated: q.updated_at?.slice(0, 10), user: q.user?.name,
      }));
      emitRows(["id", "name", "source", "updated", "user"], rows, flags.out);
      break;
    }
    case "query": {
      if (!a) throw new Error("query <id>");
      const q = await api(`/queries/${a}`);
      console.log(`#${q.id} ${q.name} (data source ${q.data_source_id})`);
      const params = q.options?.parameters ?? [];
      if (params.length) console.log("parameters:", params.map((p) => `${p.name}=${JSON.stringify(p.value)}`).join("  "));
      console.log(`\n${q.query}`);
      break;
    }
    case "run": {
      if (!a) throw new Error("run <id> [--p.name value]");
      const parameters = Object.fromEntries(
        Object.entries(flags).filter(([k]) => k.startsWith("p.")).map(([k, v]) => [k.slice(2), v]),
      );
      const resp = await api(`/queries/${a}/results`, {
        method: "POST",
        body: { parameters, max_age: Number(flags["max-age"] ?? 0) },
      });
      emitResult(await waitResult(resp), flags.out);
      break;
    }
    case "sql": {
      if (!a || !b) throw new Error('sql <source_id> "<SELECT ...>"');
      if (!/^\s*(select|with)\b/i.test(b)) throw new Error("Only SELECT / WITH queries are allowed from this CLI.");
      const resp = await api("/query_results", {
        method: "POST",
        body: { data_source_id: Number(a), query: b, max_age: 0 },
      });
      emitResult(await waitResult(resp), flags.out);
      break;
    }
    default:
      console.log("commands: ping | sources | schema <sid> [filter] | queries [search] | query <id> | run <id> | sql <sid> \"SELECT ...\"");
  }
});
