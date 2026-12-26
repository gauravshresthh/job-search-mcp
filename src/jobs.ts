// Reads public job feeds and decides whether someone in Nepal can apply.
// Every source allows reuse if we credit it and send people to its own link.

export type Verdict = "nepal_listed" | "worldwide" | "unclear";
export interface Job {
  title: string; company: string; source: string; url: string;
  verdict: Verdict; location: string; pay: string; usdPerYear: number | null;
  posted: string; type: string; text: string;
}
export interface Query { keywords: string; minUsdPerYear?: number; postedWithinDays?: number; limit?: number }
export type Fetcher = (url: string) => Promise<any>;

/** Answers are kept for two hours. Remotive asks for at most four reads a day, so theirs is kept for six. */
export const cachedJson = (himalayasKey?: string): Fetcher => async url => {
  const { hostname } = new URL(url);
  const r = await fetch(url, {
    // The key only ever goes to Himalayas. Without one, calls share a small public allowance and are often refused.
    headers: { "User-Agent": "remote-jobs-nepal/1.0", ...(himalayasKey && hostname === "himalayas.app" && { Authorization: `Bearer ${himalayasKey}` }) },
    signal: AbortSignal.timeout(12_000),
    // Only good answers are kept. Without this, one refusal would be repeated for hours.
    cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": hostname === "remotive.com" ? 21600 : 7200, "300-599": -1 } },
  } as RequestInit);
  if (r.status === 404 || r.status === 410) return null;
  if (!r.ok) throw new Error(r.status === 429 ? "too many requests" : `answered ${r.status}`);
  return r.json();
};

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: "-", mdash: "-", bull: "-", hellip: "..." };
const decode = (s: string) => s.replace(/&(#x?[\da-f]+|\w+);/gi, (all, e: string) => {
  if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : "";
});
/** Remote OK sends some text with its UTF-8 bytes read as Latin-1 ("2\u00e2\u0080\u00933"). This puts it right. */
export function repair(s: string): string {
  return s.replace(/[\u00c2-\u00f4][\u0080-\u00bf]+/g, run => {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(run, c => c.charCodeAt(0))); } catch { return run; }
  });
}
/** HTML to plain text. Some feeds escape their HTML twice, hence two passes of decode. */
export const plain = (h: unknown) => decode(decode(String(h ?? "")).replace(/<li[^>]*>/gi, "\n- ").replace(/<\/?(p|h\d|div|br|ul|ol)[^>]*>/gi, "\n").replace(/<[^>]+>/g, " "))
  .replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();

// "Remote" often means "remote inside one country". These phrases give that away.
const PLACE = "(?:the )?(?:United States|USA|U\\.S\\.?|US|Canada|United Kingdom|UK|Germany|France|Spain|Poland|India|Australia|Mexico|Brazil|Ireland|Philippines|Portugal|Europe|EU|EMEA|LATAM|Latin America|Americas|North America)";
const RULED_OUT = new RegExp([
  "(?:legally )?(?:authori[sz]ed|eligible) to work in " + PLACE + "\\b",
  "(?:US|U\\.S\\.) (?:citizens?|persons?|work authori[sz]ation)",
  "must (?:be|reside|live|work)[^.\\n]{0,40}\\b(?:in|from|within) " + PLACE + "\\b",
  "(?:based|located|reside|residing|live) in " + PLACE + "\\b",
  "\\b" + PLACE + "[- ](?:only|based|residents)\\b",
  "\\bLocation: ?[^.\\n]{0,40}(?:\\b" + PLACE + "\\b[^.\\n]{0,15}Remote|Remote[^.\\n]{0,25}\\b" + PLACE + "\\b)",
].join("|"), "gi");
/** The phrase that limits a job to another country, if any. Skips the plain word "us", as in "contact us only by email". */
export function ruledOut(text: string): string | null {
  for (const [hit] of text.matchAll(RULED_OUT)) if (!/\bus\b/.test(hit) || /\b(US|USA|U\.S)\b/.test(hit)) return hit;
  return null;
}

const TITLE_LIMIT = new RegExp("\\bremote\\b[^a-z0-9]{1,4}(?:" + PLACE + "|IND)\\b", "i");
/** Checks the title as well, as in "Engineer (Remote, IND)". */
export const limitedTo = (j: Pick<Job, "title" | "text">) => j.title.match(TITLE_LIMIT)?.[0] ?? ruledOut(plain(j.text));

/** Turns a feed's own location field into a verdict, or null when Nepal is clearly not included. */
export function verdictFor(location: string): Verdict | null {
  if (/nepal/i.test(location)) return "nepal_listed";
  if (/worldwide|anywhere|global/i.test(location)) return "worldwide";
  if (!location.trim() || /^remote$/i.test(location.trim()) || /\basia\b/i.test(location)) return "unclear";
  return null;
}

const HOURS = { hourly: 2080, daily: 260, weekly: 52, monthly: 12, annual: 1, yearly: 1 } as Record<string, number>;
const money = (cur: string, lo: number, hi: number, per: string) => lo || hi
  ? { pay: `${cur} ${[lo, hi].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).map(v => v.toLocaleString("en-US")).join(" to ")} ${per}`.trim(), usd: cur === "USD" && HOURS[per] ? (hi || lo) * HOURS[per] : null }
  : { pay: "not stated", usd: null };
const day = (t: number) => (t > 0 ? new Date(t * 1000).toISOString().slice(0, 10) : "");

function fromHimalayas(j: any): Job | null {
  const places: string[] = (j.locationRestrictions ?? []).map((p: any) => (typeof p === "string" ? p : p?.name ?? ""));
  const verdict: Verdict | null = !places.length ? "worldwide" : places.includes("Nepal") ? "nepal_listed" : null;
  if (!verdict || (j.expiryDate && j.expiryDate * 1000 < Date.now())) return null;
  const m = money(j.currency ?? "", +j.minSalary || 0, +j.maxSalary || 0, j.salaryPeriod ?? "");
  // Their terms: people must apply through the link they supply.
  return { title: j.title, company: j.companyName, source: "Himalayas", url: j.applicationLink, verdict, location: verdict === "nepal_listed" ? "Nepal is on the list of allowed countries" : "Worldwide", pay: m.pay, usdPerYear: m.usd, posted: day(+j.pubDate), type: j.employmentType ?? "", text: j.description ?? "" };
}
function fromRemotive(j: any): Job | null {
  const verdict = verdictFor(j.candidate_required_location ?? "");
  return verdict && { title: j.title, company: j.company_name, source: "Remotive", url: j.url, verdict, location: j.candidate_required_location || "Not stated", pay: j.salary || "not stated", usdPerYear: null, posted: String(j.publication_date ?? "").slice(0, 10), type: String(j.job_type ?? "").replace("_", " "), text: j.description ?? "" };
}
function fromRemoteOk(j: any): Job | null {
  if (!j.position) return null;
  const verdict = verdictFor(j.location ?? ""), m = money("USD", +j.salary_min || 0, +j.salary_max || 0, "annual");
  return verdict && { title: plain(repair(j.position)), company: plain(repair(j.company ?? "")), source: "Remote OK", url: j.url, verdict, location: j.location?.trim() || "Not stated", pay: m.pay, usdPerYear: m.usd, posted: day(+j.epoch), type: "", text: repair(`${j.description ?? ""} ${(j.tags ?? []).join(", ")}`) };
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRe = (w: string) => new RegExp(`(?<![a-z0-9])${esc(w)}(?![a-z0-9])`, "i");
/** Every word must appear. "react native" also matches "React-Native". */
const matcher = (q: string) => { const rs = q.trim().split(/[\s,/]+/).filter(Boolean).map(wordRe); return (s: string) => rs.every(r => r.test(s)); };

export const LISTS: Record<string, { name: string; load: (q: string, get: Fetcher) => Promise<(Job | null)[]> }> = {
  himalayas: { name: "Himalayas", load: async (q, get) => ((await get("https://himalayas.app/jobs/api/search?" + new URLSearchParams({ country: "NP", q, sort: "recent" })))?.jobs ?? []).map(fromHimalayas) },
  remotive: { name: "Remotive", load: async (q, get) => { const has = matcher(q); return ((await get("https://remotive.com/api/remote-jobs"))?.jobs ?? []).map(fromRemotive).filter((j: Job | null) => j && has(`${j.title} ${j.text}`)); } },
  remoteok: { name: "Remote OK", load: async (q, get) => { const has = matcher(q); return ((await get("https://remoteok.com/api")) ?? []).map(fromRemoteOk).filter((j: Job | null) => j && has(`${j.title} ${j.text}`)); } },
};
export const sourcesFrom = (setting: string | undefined) => (setting ?? "himalayas,remotive,remoteok").split(",").map(s => s.trim()).filter(s => s in LISTS);

export async function search(q: Query, sources: string[], get: Fetcher) {
  const got = await Promise.allSettled(sources.map(s => LISTS[s].load(q.keywords, get)));
  const problems = got.flatMap((g, i) => (g.status === "rejected" ? [`${LISTS[sources[i]].name} could not be read just now (${g.reason?.message ?? "no answer"})`] : []));
  const oldest = Date.now() - (q.postedWithinDays ?? 30) * 864e5, inTitle = matcher(q.keywords), seen = new Set<string>();
  let skipped = 0;
  const jobs = got.flatMap(g => (g.status === "fulfilled" ? g.value : [])).filter((j): j is Job => {
    if (!j || (j.posted && Date.parse(j.posted) < oldest)) return false;
    if (q.minUsdPerYear && (j.usdPerYear ?? 0) < q.minUsdPerYear) return false;
    const key = (j.company + j.title).toLowerCase().replace(/\W/g, "");
    if (seen.has(key)) return false;
    seen.add(key);
    // If the employer names Nepal, believe them. Otherwise read the small print.
    if (j.verdict !== "nepal_listed" && limitedTo(j)) { skipped++; return false; }
    return true;
  });
  const rank = { nepal_listed: 0, worldwide: 1, unclear: 2 };
  jobs.sort((a, b) => +inTitle(b.title) - +inTitle(a.title) || rank[a.verdict] - rank[b.verdict] || b.posted.localeCompare(a.posted));
  return { jobs: jobs.slice(0, q.limit ?? 10), found: jobs.length, skipped, problems };
}

/** One job in full. Only links that a search could have returned are accepted. */
export async function details(link: string, sources: string[], get: Fetcher): Promise<Job | null> {
  const u = URL.canParse(link) ? new URL(link) : null;
  if (!u || u.protocol !== "https:") return null;
  const same = (j: Job | null) => !!j && URL.canParse(j.url) && new URL(j.url).pathname === u.pathname;
  const path = u.pathname.match(/^\/companies\/([\w.%-]+)\/jobs\/([\w.%-]+)$/);
  if (u.hostname === "himalayas.app" && path && sources.includes("himalayas")) {
    const j = await get(`https://himalayas.app/jobs/api/companies/${path[1]}/jobs/${path[2]}`);
    return j ? fromHimalayas(j.job ?? j) : null;
  }
  if (/^(www\.)?remotive\.com$/.test(u.hostname) && sources.includes("remotive")) return ((await get("https://remotive.com/api/remote-jobs"))?.jobs ?? []).map(fromRemotive).find(same) ?? null;
  if (/^(www\.)?remoteok\.com$/i.test(u.hostname) && sources.includes("remoteok")) return ((await get("https://remoteok.com/api")) ?? []).map(fromRemoteOk).find(same) ?? null;
  return null;
}
