// The optional questions, any number of answers to each, and what each answer stands for. The numbers are in SPEC.md. An answer without weights says
// nothing about the mix.
import type { Answers, QuestionId, Weights } from './types.ts'

type Option = { label: string; weights?: Weights; benefits: string[] }
const mix = (Artist: number, Warrior: number, Philosopher: number): Weights => ({ Artist, Warrior, Philosopher })
export const surprise = 'Surprise'

export const questions: { id: QuestionId; text: string; options: Option[] }[] = [
  { id: 'develop', text: 'What would you most like to develop right now?', options: [
    // Five that lean to each archetype: Artist, Warrior, then Philosopher. The page doesn't say so.
    { label: 'Creativity', weights: mix(80, 5, 15), benefits: ['creativity', 'self-expression', 'imagination'] },
    { label: 'Connection', weights: mix(70, 10, 20), benefits: ['empathy', 'intimacy', 'connection'] },
    { label: 'Emotional openness', weights: mix(80, 5, 15), benefits: ['emotional openness', 'emotional depth', 'vulnerability'] },
    { label: 'Empathy', weights: mix(75, 5, 20), benefits: ['empathy', 'compassion', 'sensitivity'] },
    { label: 'Playfulness', weights: mix(80, 10, 10), benefits: ['playfulness', 'play', 'humor'] },
    { label: 'Courage', weights: mix(10, 80, 10), benefits: ['courage', 'confidence', 'assertiveness'] },
    { label: 'Confidence', weights: mix(10, 80, 10), benefits: ['confidence', 'self-belief', 'agency'] },
    { label: 'Discipline', weights: mix(5, 85, 10), benefits: ['discipline', 'execution', 'resilience'] },
    { label: 'Resilience', weights: mix(10, 75, 15), benefits: ['resilience', 'endurance', 'perseverance'] },
    { label: 'Assertiveness', weights: mix(5, 85, 10), benefits: ['assertiveness', 'agency', 'leadership'] },
    { label: 'Clarity', weights: mix(5, 10, 85), benefits: ['clarity', 'judgment', 'perspective'] },
    { label: 'Wisdom', weights: mix(10, 10, 80), benefits: ['wisdom', 'judgment', 'ethics'] },
    { label: 'Self-awareness', weights: mix(25, 5, 70), benefits: ['self-awareness', 'self-knowledge', 'reflection'] },
    { label: 'Perspective', weights: mix(10, 10, 80), benefits: ['perspective', 'reasoning', 'open-mindedness'] },
    { label: 'Purpose', weights: mix(10, 20, 70), benefits: ['purpose', 'meaning', 'values'] },
  ] },
  { id: 'lacking', text: 'What feels most lacking in your everyday life?', options: [
    { label: 'Beauty', weights: mix(80, 10, 10), benefits: ['beauty', 'play', 'inspiration'] },
    { label: 'Adventure', weights: mix(10, 80, 10), benefits: ['agency', 'courage', 'adventure'] },
    { label: 'Meaning', weights: mix(10, 15, 75), benefits: ['meaning', 'perspective', 'wisdom'] },
    { label: 'Intimacy', weights: mix(80, 5, 15), benefits: ['emotional depth', 'intimacy', 'sensitivity'] },
  ] },
  // Leans away from where the energy already goes.
  { id: 'energy', text: 'Where do you already invest most of your energy?', options: [
    { label: 'Creating', weights: mix(15, 45, 40), benefits: ['discipline', 'judgment'] },
    { label: 'Working', weights: mix(45, 10, 45), benefits: ['imagination', 'meaning'] },
    { label: 'Thinking', weights: mix(45, 45, 10), benefits: ['self-expression', 'courage'] },
  ] },
  { id: 'experience', text: 'What kind of experience do you want from your next book?', options: [
    { label: 'Emotion', weights: mix(80, 5, 15), benefits: ['emotional depth', 'empathy'] },
    { label: 'Action', weights: mix(5, 85, 10), benefits: ['agency', 'discipline'] },
    { label: 'Perspective', weights: mix(10, 10, 80), benefits: ['perspective', 'reasoning'] },
    { label: 'Reflection', weights: mix(40, 10, 50), benefits: ['self-knowledge', 'self-awareness'] },
    { label: surprise, benefits: [] },
  ] },
  // Limits every book in the set, rather than shaping the mix.
  { id: 'type', text: 'Type', options: [{ label: 'Fiction', benefits: [] }, { label: 'Nonfiction', benefits: [] }] },
]

// The options chosen for each question that has any.
export function chosenOptions(answers: Answers) {
  return questions.map(question => question.options.filter(option => answers[question.id]?.includes(option.label))).filter(options => options.length)
}
// Both types is the same as neither.
const plain = (answers: Answers): Answers => ({ ...answers, type: answers.type?.length === 1 ? answers.type : [] })
export const answered = (answers: Answers) => Object.values(plain(answers)).some(labels => labels.length)
export const wantedBenefits = (answers: Answers) => [...new Set(chosenOptions(answers).flat().flatMap(option => option.benefits))]
export function wantedType(answers: Answers) {
  const [type] = plain(answers).type ?? []
  return type === 'Fiction' ? 'fiction' : type === 'Nonfiction' ? 'nonfiction' : undefined
}
export const wantsNovelty = (answers: Answers) => !!answers.experience?.includes(surprise)
// Whatever order they were chosen in.
export function sameAnswers(a: Answers = {}, b: Answers = {}) {
  const [one, two] = [plain(a), plain(b)]
  return questions.every(({ id, options }) => options.every(({ label }) => !!one[id]?.includes(label) === !!two[id]?.includes(label)))
}
