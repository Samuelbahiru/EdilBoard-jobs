# EdilBoard jobs

A small robot that collects open tech jobs in Ethiopia, and remote tech jobs that people in Ethiopia can do.
It runs every 30 minutes. The EdilBoard app shows the list.

Each job links to the original post. To apply, always use the original post.

## Commands

| Command | What it does |
|---|---|
| `npm run collect` | Collects jobs into `out/jobs.json` |
| `npm test` | Tests the robot |

## Rules the robot keeps

- It obeys each site's `robots.txt` and uses its own honest name.
- It does not read sites whose terms forbid it.
- It never guesses a pay or a closing date.
- If a source fails, its old jobs stay. One broken site never empties the list.
- A job with no closing date is hidden 180 days after posting (Ethiopian employers) or 30 days (remote lists).

The employers are listed in `src/sources/local.mjs` and `src/sources/systems.mjs`.
