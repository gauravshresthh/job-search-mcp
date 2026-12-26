// Talks to a running copy the way ChatGPT and Claude do. Usage: node test/live.mjs [address]
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
const url = process.argv[2] ?? "http://localhost:8787/mcp";
const c = new Client({ name: "test", version: "1.0.0" });
await c.connect(new StreamableHTTPClientTransport(new URL(url)));
console.log("Tools:", (await c.listTools()).tools.map(t => t.name).join(", "));
const call = async (name, args = {}) => { const t = Date.now(), r = await c.callTool({ name, arguments: args }); console.log(`\n== ${name} ${JSON.stringify(args)} ${Date.now() - t} ms${r.isError ? " ERROR" : ""}`); return r.content[0].text; };
const list = await call("search_jobs", { keywords: "react native" }); console.log(list);
console.log((await call("search_jobs", { keywords: "react", min_usd_per_year: 50000, limit: 5 })));
for (const site of ["himalayas.app", "remotive.com", "remoteok.com"]) {
  const all = list + await call("search_jobs", { keywords: "engineer", limit: 20 });
  const u = all.match(new RegExp(`https://(?:www\\.)?${site.replace(".", "\\.")}/\\S+`, "i"))?.[0];
  console.log(site, u ? (await call("get_job", { url: u })).slice(0, 500) : "none in results");
}
console.log(await call("get_job", { url: "https://example.com/x" }));
console.log(await call("search_jobs", { keywords: "zzqqxx" }));
console.log(await call("about_this_connector"));
await c.close();
