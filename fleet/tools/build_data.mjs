// contributions.json (GitHub GraphQL calendars) -> one entry per month with commits. Counts only, never repo names.
import { readFileSync, writeFileSync } from 'node:fs'
const [, , src, out] = process.argv
const years = Object.values(JSON.parse(readFileSync(src)).data.user ?? JSON.parse(readFileSync(src)).data.a)
const months = new Map(); let total = 0
for (const y of years) for (const w of y.contributionCalendar.weeks) for (const d of w.contributionDays) {
  if (!d.contributionCount) continue
  const k = d.date.slice(0, 7), m = months.get(k) ?? { month: k, commits: 0, days: {} }
  m.commits += d.contributionCount; m.days[+d.date.slice(8)] = d.contributionCount; total += d.contributionCount; months.set(k, m)
}
writeFileSync(out, JSON.stringify({ total, months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)) }))
