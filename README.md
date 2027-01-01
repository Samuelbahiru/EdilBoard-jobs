# EdilBoard jobs

A small robot that collects open tech jobs in Ethiopia, and remote tech jobs that people in Ethiopia can do.
It also collects scholarships, new free AI tools and tech news.
It runs every 30 minutes. The EdilBoard app shows the lists.

Everything links to the original page and names its source. To apply, always use the original post.

## Commands

| Command | What it does |
|---|---|
| `npm run collect` | Collects everything into `out/` (`jobs.json`, `study.json`, `tools.json`, `news.json`) |
| `npm test` | Tests the robot |

## Rules the robot keeps

- It obeys each site's `robots.txt` and uses its own honest name.
- It does not read sites whose terms forbid it.
- It never guesses a pay or a closing date.
- From news sites and blogs it takes only the title and a short part of the text in their public feed.
- A tool is called free only when its licence or its maker says so.
- If a source fails, its old jobs stay. One broken site never empties the list.
- A job with no closing date is hidden 180 days after posting (Ethiopian employers) or 30 days (remote lists).

The employers are listed in `src/sources/local.mjs` and `src/sources/systems.mjs`.
