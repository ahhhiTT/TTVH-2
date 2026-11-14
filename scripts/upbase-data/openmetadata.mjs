// OpenMetadata CLI (read). Usage: npm run om -- <command>
//   ping                        check URL + token (server version, current user)
//   services                    list database services
//   search <text> [--size 20]   find tables by name / description
//   table <fully.qualified.name>
//                               columns, types, descriptions, owners, tags of one table
//   lineage <fully.qualified.name>
//                               upstream / downstream tables
import { baseUrl, env, http, parseArgs, emitRows, run } from "./lib.mjs";

// Accept the URL with or without a trailing /api.
const BASE = baseUrl("OPENMETADATA_URL").replace(/\/api$/, "");
const H = { Authorization: `Bearer ${env("OPENMETADATA_TOKEN")}` };
const api = (path) => http(`${BASE}/api/v1${path}`, { headers: H });
const enc = encodeURIComponent;

run(async () => {
  const { pos, flags } = parseArgs(process.argv.slice(2));
  const [cmd, a] = pos;
  switch (cmd) {
    case "ping": {
      const v = await api("/system/version");
      let who = "";
      try {
        const me = await api("/users/loggedInUser");
        who = ` as ${me.name}`;
      } catch {
        /* bot tokens may not have a logged-in user */
      }
      console.log(`OK: ${BASE} version ${v.version}${who}`);
      break;
    }
    case "services": {
      const r = await api("/services/databaseServices?limit=100");
      emitRows(["name", "serviceType", "description"], r.data.map((s) => ({ ...s, description: s.description?.slice(0, 80) })), flags.out);
      break;
    }
    case "search": {
      if (!a) throw new Error("search <text>");
      const size = flags.size ?? 20;
      const r = await api(`/search/query?q=${enc(a)}&index=table_search_index&from=0&size=${size}`);
      const rows = r.hits.hits.map((h) => ({
        fqn: h._source.fullyQualifiedName,
        type: h._source.tableType,
        description: h._source.description?.replace(/\s+/g, " ").slice(0, 80),
      }));
      console.error(`${r.hits.total?.value ?? rows.length} matches`);
      emitRows(["fqn", "type", "description"], rows, flags.out);
      break;
    }
    case "table": {
      if (!a) throw new Error("table <fqn>");
      const t = await api(`/tables/name/${enc(a)}?fields=columns,tableConstraints,owners,tags`);
      console.log(`${t.fullyQualifiedName}  (${t.tableType ?? "table"})`);
      if (t.description) console.log(t.description);
      if (t.owners?.length) console.log("owners:", t.owners.map((o) => o.name).join(", "));
      if (t.tags?.length) console.log("tags:", t.tags.map((g) => g.tagFQN).join(", "));
      const rows = (t.columns ?? []).map((c) => ({
        column: c.name,
        type: c.dataTypeDisplay ?? c.dataType,
        constraint: c.constraint ?? "",
        tags: (c.tags ?? []).map((g) => g.tagFQN).join(" "),
        description: c.description?.replace(/\s+/g, " ").slice(0, 80) ?? "",
      }));
      emitRows(["column", "type", "constraint", "tags", "description"], rows, flags.out);
      break;
    }
    case "lineage": {
      if (!a) throw new Error("lineage <fqn>");
      const l = await api(`/lineage/table/name/${enc(a)}?upstreamDepth=1&downstreamDepth=1`);
      const name = Object.fromEntries((l.nodes ?? []).map((n) => [n.id, n.fullyQualifiedName]));
      const self = l.entity.id;
      for (const e of l.upstreamEdges ?? []) console.log(`upstream   ${name[e.fromEntity] ?? e.fromEntity}`);
      for (const e of l.downstreamEdges ?? []) if (e.fromEntity === self) console.log(`downstream ${name[e.toEntity] ?? e.toEntity}`);
      break;
    }
    default:
      console.log("commands: ping | services | search <text> | table <fqn> | lineage <fqn>");
  }
});
