# Remote Jobs Nepal

Many "remote" jobs are only open to people in one country. This connector finds the ones someone in Nepal can apply for, from inside ChatGPT or Claude.

> "Find me React Native jobs I can do from Nepal."

## Tools

| Tool | What it does |
|---|---|
| `search_jobs` | Searches by skill, pay and date, and says how sure it is that Nepal is accepted |
| `get_job` | Shows one job in full, with the link to apply |
| `about_this_connector` | Explains the sources and the method |

It is read-only. There is no sign-in, it stores nothing about you, and it never applies to a job.

## How it decides

1. It reads the countries each listing allows and drops jobs that leave Nepal out.
2. It reads the description for limits such as "must be based in the US" and drops those too.
3. It labels the rest: Nepal is listed, worldwide, or not stated.

It can be wrong, so check with the employer.

## Run it

Needs Node 22.19 or newer.

    npm install
    npm run dev        # http://localhost:8787/mcp
    npm test
    node test/live.mjs # full check against the running copy

Built with TypeScript, the official MCP SDK and Cloudflare Workers.

## Sources

Jobs come from [Himalayas](https://himalayas.app), [Remotive](https://remotive.com) and [Remote OK](https://remoteok.com). Every job links back to its source. To switch one off, remove its name from `SOURCES` in `wrangler.jsonc`.

Himalayas needs a free API key for steady use. Create one at [himalayas.app/api](https://himalayas.app/api), then run `npx wrangler secret put HIMALAYAS_KEY` and paste it when asked. For local use, put `HIMALAYAS_KEY=...` in `.dev.vars`, which is never committed.

Made by [Gaurav Shrestha](https://gauravshresthh.github.io).
