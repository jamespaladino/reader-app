// Runs one Holster tool for a made-up reader, as a chat would, and keeps what it returned.
//   node scripts/recommendation-test/chat.ts <run folder> <reader> <current|steps|guided> <brief|rank> <file with the arguments as JSON>
//   node scripts/recommendation-test/chat.ts <run folder> <reader> guided reply     what the reader answers when asked
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { guidedBriefInput, briefInput, methodNamed, rankInput, rankRecommendations, recommendationBrief, stepBriefInput, stepRankInput } from '../../server/recommend-mcp.ts'
import { personas, sourceOf } from './personas.ts'

const [folder, reader, name, step, file] = process.argv.slice(2)
const persona = personas[reader], method = methodNamed(name)
if (!persona) throw new Error('No such reader.')
if (step === 'reply') {
  const { want, far, draws, puts_off } = persona.answers
  // Only what was asked, which leaves out anything the reader had already said.
  const asked = readFileSync(`${folder}/${reader}-${method}.jsonl`, 'utf8').trim().split('\n').map(line => JSON.parse(line).answer).at(-1) as string
  console.log([['What do you want', want], ['How far', far], ['What pulls you', draws], ['What makes you', puts_off]]
    .filter(([question]) => asked.includes(question)).map(([question, answer]) => `${question}? ${answer}.`).join(' '))
} else {
  const args = JSON.parse(readFileSync(file, 'utf8')), source = sourceOf(persona)
  const answer = step === 'brief'
    ? await recommendationBrief(source, { current: briefInput, steps: stepBriefInput, guided: guidedBriefInput }[method].parse(args), method)
    : await rankRecommendations(source, (method === 'current' ? rankInput : stepRankInput).parse(args), method)
  mkdirSync(folder, { recursive: true })
  appendFileSync(`${folder}/${reader}-${method}.jsonl`, JSON.stringify({ step, args, answer }) + '\n')
  console.log(answer)
}
