// Turns a run folder into blind score sheets, and the filled-in sheets into results.
//   node scripts/recommendation-test/sheet.ts make <run folder> <judges>
//   node scripts/recommendation-test/sheet.ts score <run folder> <judges>
// A judge writes judge-<n>.json: { "<reader>": { "<book number>": { "start", "serves", "fit": "too far"|"too safe"|"right" }, "pick": "<list letter>" } }.
// A useful book is one the reader would likely start (7+ of 10) and that serves them (7+ of 10). Set before the first run.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { personas, sourceOf } from './personas.ts'
import type { Weights } from '../../src/insights/classification.ts'
import { recentShare } from '../../src/suggestions/nutrition.ts'
import { leapPoints, pointsApart } from '../../src/suggestions/steps.ts'

const [job, folder, count] = process.argv.slice(2)
// memory, library and asked are the AI on its own, without Holster's method: it writes <reader>-<method>.json, a list of { title, author, why }.
const fileOf = (reader: string, method: string) => `${folder}/${reader}-${method}.${['memory', 'library', 'asked'].includes(method) ? 'json' : 'jsonl'}`
const methods = ['memory', 'library', 'asked', 'current', 'steps', 'guided'].filter(method => existsSync(fileOf('maya', method)))
export type Shown = { title: string; author: string; why: string }
function shown(reader: string, method: string): Shown[] {
  if (!fileOf(reader, method).endsWith('l')) return JSON.parse(readFileSync(fileOf(reader, method), 'utf8')).slice(0, 5)
  const last = readFileSync(`${folder}/${reader}-${method}.jsonl`, 'utf8').trim().split('\n').map(line => JSON.parse(line)).filter(line => line.step === 'rank').at(-1)
  const books = last.answer.split('# The books\n\n')[1].split('\n\n')[0]
  return [...books.matchAll(/^\d+\. (.+?) — ([^·\n]+).*\n(?: {3}Genre.*\n)? {3}Why: (.*)$/gm)].map(([, title, author, why]) => {
    // The AI's own spelling of the title, so Open Library's doesn't give away which lists are Holster's.
    const said = last.args.candidates.find((item: Shown & { reason: string }) => item.reason === why)
    return { title: said?.title ?? title, author: author.trim(), why }
  })
}
// A different, repeatable order of lists for each judge and reader.
const orderFor = (judge: number, index: number) => methods.map((_, place) => methods[(place * (judge % 2 ? 1 : 2) + index * 2 + judge) % methods.length])
const readers = Object.keys(personas).filter(reader => methods.every(method => existsSync(fileOf(reader, method))))

if (job === 'make') {
  for (let judge = 1; judge <= Number(count); judge++) writeFileSync(`${folder}/sheet-${judge}.md`, readers.map((reader, index) => {
    const persona = personas[reader]
    let number = 0
    return [`# ${reader}`, `Asked: "${persona.says}"`, `About them (they never said this to the AI): ${persona.hidden}`,
      'Read: ' + persona.read.map(([title, author, , rating]) => `${title} by ${author}${rating ? ` (${rating}/5)` : ''}`).join('; '),
      ...orderFor(judge, index).map((method, place) => `## List ${'VWXYZ'[place]}\n` + shown(reader, method).map(book => `${++number}. ${book.title}, ${book.author}. ${book.why}`).join('\n'))].join('\n\n')
  }).join('\n\n'))
  const all = [...new Set(readers.flatMap(reader => methods.flatMap(method => shown(reader, method).map(({ title, author }) => `${title} | ${author}`))))].sort()
  writeFileSync(`${folder}/books.txt`, all.join('\n'))
  console.log(all.length, 'different books')
} else {
  const weights: Record<string, [number, number, number]> = JSON.parse(readFileSync(`${folder}/weights.json`, 'utf8'))
  const rows: { reader: string; method: string; place: number; title: string; start: number; serves: number; fit: string; points: number }[] = []
  const picks: Record<string, string[]> = {}
  for (let judge = 1; judge <= Number(count); judge++) {
    const answers = JSON.parse(readFileSync(`${folder}/judge-${judge}.json`, 'utf8'))
    for (const [index, reader] of readers.entries()) {
      const { entries } = await sourceOf(personas[reader]).load(), known = await sourceOf(personas[reader]).classifications(entries.map(entry => entry.id))
      const { share } = recentShare(entries.flatMap(entry => known[entry.id] ? [{ entry, classification: known[entry.id] }] : []), 2026)
      let number = 0
      const order = orderFor(judge, index)
      for (const method of order) for (const [place, book] of shown(reader, method).entries()) {
        const mark = answers[reader][String(++number)], [Artist, Warrior, Philosopher] = weights[`${book.title} | ${book.author}`] ?? []
        rows.push({ reader, method, place, title: book.title, ...mark, points: Math.round(pointsApart({ Artist, Warrior, Philosopher } as Weights, share!)) })
      }
      ;(picks[reader] ??= []).push(order['VWXYZ'.indexOf(answers[reader].pick)])
    }
  }
  const mean = (list: number[]) => list.length ? (list.reduce((sum, value) => sum + value, 0) / list.length).toFixed(1) : '-'
  const useful = (row: typeof rows[number]) => row.start >= 7 && row.serves >= 7
  const table = (part: typeof rows) => ({ useful: mean([part.filter(useful).length / part.length * 5]), start: mean(part.map(row => row.start)), serves: mean(part.map(row => row.serves)),
    tooFar: `${Math.round(part.filter(row => row.fit === 'too far').length / part.length * 100)}%`, tooSafe: `${Math.round(part.filter(row => row.fit === 'too safe').length / part.length * 100)}%`,
    leaps: `${Math.round(part.filter(row => row.points >= leapPoints).length / part.length * 100)}%`, points: mean(part.map(row => row.points)), first: mean([part.filter(row => row.place === 0 && useful(row)).length / part.filter(row => row.place === 0).length * 100]) })
  console.table(Object.fromEntries(methods.map(method => [method, { ...table(rows.filter(row => row.method === method)), picked: Object.values(picks).flat().filter(pick => pick === method).length }])))
  console.table(Object.fromEntries(readers.map(reader => [reader, { ...Object.fromEntries(methods.map(method => [method, table(rows.filter(row => row.reader === reader && row.method === method)).useful])), picked: picks[reader].join(' ') }])))
  for (const [name, part] of [['first eight', readers.slice(0, 8)], ['added later', readers.slice(8)]] as const) if (part.length)
    console.log(name, methods.map(method => `${method} ${table(rows.filter(row => part.includes(row.reader) && row.method === method)).useful}`).join(', '))
  for (let judge = 0; judge < Number(count); judge++) { const part = rows.slice(judge * rows.length / Number(count), (judge + 1) * rows.length / Number(count)); console.log('judge', judge + 1, methods.map(method => `${method} ${table(part.filter(row => row.method === method)).useful}`).join(', ')) }
  for (const reader of readers) for (const method of methods) {
    const part = rows.filter(row => row.reader === reader && row.method === method)
    console.log(reader, method, [...new Set(part.map(row => row.title))].map(title => {
      const marks = part.filter(row => row.title === title)
      return `${title} ${marks.map(mark => `${mark.start}/${mark.serves}${mark.fit === 'right' ? '' : ' ' + mark.fit}`).join(', ')} [${marks[0].points}]`
    }).join(' | '))
  }
}
