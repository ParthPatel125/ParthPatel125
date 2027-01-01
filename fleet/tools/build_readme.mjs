// Rewrites the ship grid between the <!-- fleet --> markers in README.md
import { readFileSync, writeFileSync } from 'node:fs'
const [, , data, readme] = process.argv, { months, total } = JSON.parse(readFileSync(data))
const IMG = 'https://raw.githubusercontent.com/ParthPatel125/ParthPatel125/fleet-output', LIVE = 'https://parthpatel125.github.io/ParthPatel125/'
const N = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const s = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
const cells = months.slice(-12).reverse().map(m => {
  const [y, mo] = m.month.split('-').map(Number), [d, c] = Object.entries(m.days).reduce((a, b) => b[1] > a[1] ? b : a)
  const t = `${N[mo - 1]} ${y}: ${s(m.commits, 'contribution')} over ${s(Object.keys(m.days).length, 'day')}. Best day: ${N[mo - 1].slice(0, 3)} ${d}, with ${c}.`
  return `<a href="${LIVE}#${m.month}"><img src="${IMG}/${m.month}.webp" width="24%" title="${t}" alt="${t}"></a>`
})
const block = `<!-- fleet -->
<a href="${LIVE}"><img src="${IMG}/fleet.webp" width="100%" title="Board the live version" alt="parth patel. Viking longships at sunset, one for each month of ${s(total, 'contribution')}; bigger months sail bigger ships."></a>

each ship is a month of my contributions, and bigger months sail bigger ships. hover one for its numbers, or **[board the live version](${LIVE})** to sail around the fleet.

${cells.join('\n')}
<!-- /fleet -->`
const r = readFileSync(readme, 'utf8'); writeFileSync(readme, r.replace(/<!-- fleet -->[\s\S]*<!-- \/fleet -->/, () => block))
