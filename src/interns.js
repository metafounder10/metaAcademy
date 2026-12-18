// Reads an intern list for bulk import: a CSV file or pasted lines with an email and, optionally, a name.
const EMAIL = /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/
function splitLine(line) {
  const out = []
  let cur = '', q = false
  for (const ch of line) {
    if (ch === '"') q = !q
    else if (!q && (ch === ',' || ch === '\t' || ch === ';')) { out.push(cur); cur = '' } else cur += ch
  }
  out.push(cur)
  return out.map(c => c.trim())
}
// Rows with an email become interns; the other cells on the line make the name. Header and blank lines are skipped.
export function parseInterns(text) {
  const rows = [], bad = [], seen = new Set()
  let dupes = 0, first = true
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    // "Asha K <asha@example.com>" counts as a name and an email in one cell.
    const cells = splitLine(line).flatMap(c => { const m = /^(.*)<([^<>]+)>\s*$/.exec(c); return m ? [m[1].trim(), m[2].trim()] : [c] })
    const ei = cells.findIndex(c => EMAIL.test(c.replace(/^mailto:/i, '')))
    if (ei < 0) { if (!(first && /e-?mail/i.test(line))) bad.push(line); first = false; continue } // a first line naming an email column is a header
    first = false
    const email = cells[ei].replace(/^mailto:/i, '').toLowerCase()
    if (seen.has(email)) { dupes++; continue }
    seen.add(email)
    rows.push({ email, name: cells.filter((c, i) => i !== ei && c && !EMAIL.test(c)).join(' ').replace(/\s+/g, ' ').slice(0, 120) })
  }
  return { rows, bad, dupes }
}
