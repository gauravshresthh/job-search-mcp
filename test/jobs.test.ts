import test from "node:test";
import assert from "node:assert/strict";
import { details, limitedTo, plain, repair, ruledOut, search, verdictFor } from "../src/jobs.ts";

const now = Math.floor(Date.now() / 1000);
const him = (o: object) => ({ title: "React Native Developer", companyName: "Acme", description: "<p>Build apps</p>", locationRestrictions: [], pubDate: now, expiryDate: now + 9e5, applicationLink: "https://himalayas.app/companies/acme/jobs/rn", ...o });
const feed = (jobs: object[]) => async () => ({ jobs });
const run = (jobs: object[], q = {}) => search({ keywords: "react native", ...q }, ["himalayas"], feed(jobs));

test("location field", () => {
  assert.equal(verdictFor("India, Nepal"), "nepal_listed");
  assert.equal(verdictFor("Worldwide"), "worldwide");
  assert.equal(verdictFor(""), "unclear");
  assert.equal(verdictFor("USA Only"), null);
});
test("small print", () => {
  for (const s of ["You must be based in the United States", "US only", "Authorized to work in the US", "must reside in Canada", "Contact us only by email. This role is US only", "Location: India-Remote"]) assert.ok(ruledOut(s), s);
  for (const s of ["Work from anywhere", "Contact us only by email", "Join us based on merit", "Our clients are in the US"]) assert.equal(ruledOut(s), null, s);
});
test("closed, country-limited and duplicate jobs are left out", async () => {
  const r = await run([him({}), him({}), him({ title: "Old React Native", expiryDate: now - 5 }), him({ title: "UK React Native", locationRestrictions: ["United Kingdom"] }), him({ title: "US React Native", description: "Candidates must be based in the US" })]);
  assert.deepEqual(r.jobs.map(j => j.title), ["React Native Developer"]);
  assert.equal(r.skipped, 1);
});
test("pay filter turns hourly pay into yearly", async () => {
  const j = him({ minSalary: 20, maxSalary: 30, currency: "USD", salaryPeriod: "hourly" });
  assert.equal((await run([j], { minUsdPerYear: 60000 })).found, 1);
  assert.equal((await run([j], { minUsdPerYear: 70000 })).found, 0);
});
test("one broken site does not break the search", async () => {
  const r = await search({ keywords: "react" }, ["himalayas", "remoteok"], async u => { if (u.includes("remoteok")) throw new Error("down"); return { jobs: [him({})] }; });
  assert.equal(r.found, 1);
  assert.equal(r.problems.length, 1);
});
test("only links from the job sites are opened", async () => {
  const never = async () => { throw new Error("should not fetch"); };
  for (const u of ["http://himalayas.app/companies/a/jobs/b", "https://evil.example/companies/a/jobs/b", "https://himalayas.app/companies/../jobs/b", "file:///etc/passwd", "nonsense"]) assert.equal(await details(u, ["himalayas", "remotive", "remoteok"], never), null, u);
});
test("HTML becomes plain text", () => assert.equal(plain("&lt;p&gt;A &amp;amp; B&lt;/p&gt;<li>x</li>"), "A & B\n\n- x"));
test("garbled dashes are repaired", () => { assert.equal(repair("2\u00e2\u0080\u00933 years"), "2\u20133 years"); assert.equal(repair("caf\u00e9 \u2013 ok"), "caf\u00e9 \u2013 ok"); });
test("limits in the title", () => { assert.ok(limitedTo({ title: "Engineer (Remote, IND)", text: "" })); assert.equal(limitedTo({ title: "Remote Industrial Designer", text: "" }), null); });
