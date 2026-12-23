// The optional questions, and what each answer stands for. The numbers are in SPEC.md. An answer without weights says
// nothing about the mix.
import type { Answers, QuestionId, Weights } from './types.ts'

type Option = { label: string; weights?: Weights; benefits: string[] }
const mix = (Artist: number, Warrior: number, Philosopher: number): Weights => ({ Artist, Warrior, Philosopher })
export const surprise = 'Surprise me'

export const questions: { id: QuestionId; text: string; options: Option[] }[] = [
  { id: 'develop', text: 'What would you most like to develop right now?', options: [
    { label: 'Creativity and self-expression', weights: mix(80, 5, 15), benefits: ['creativity', 'self-expression', 'imagination'] },
    { label: 'Courage and confidence', weights: mix(10, 80, 10), benefits: ['courage', 'confidence', 'assertiveness'] },
    { label: 'Clarity and understanding', weights: mix(5, 10, 85), benefits: ['clarity', 'judgment', 'perspective'] },
    { label: 'Deeper relationships and connection', weights: mix(70, 10, 20), benefits: ['empathy', 'intimacy', 'connection'] },
    { label: 'Discipline and execution', weights: mix(5, 85, 10), benefits: ['discipline', 'execution', 'resilience'] },
  ] },
  { id: 'lacking', text: 'What feels most lacking in your everyday life?', options: [
    { label: 'Beauty, play and inspiration', weights: mix(80, 10, 10), benefits: ['beauty', 'play', 'inspiration'] },
    { label: 'Challenge, momentum and adventure', weights: mix(10, 80, 10), benefits: ['agency', 'courage', 'adventure'] },
    { label: 'Direction, perspective and meaning', weights: mix(10, 15, 75), benefits: ['meaning', 'perspective', 'wisdom'] },
    { label: 'Emotional openness and intimacy', weights: mix(80, 5, 15), benefits: ['emotional depth', 'intimacy', 'sensitivity'] },
    { label: 'Nothing in particular', benefits: [] },
  ] },
  // Leans away from where the energy already goes.
  { id: 'energy', text: 'Where do you already invest most of your energy?', options: [
    { label: 'Creating, expressing and connecting', weights: mix(15, 45, 40), benefits: ['discipline', 'judgment'] },
    { label: 'Working, training and achieving', weights: mix(45, 10, 45), benefits: ['imagination', 'meaning'] },
    { label: 'Thinking, studying and reflecting', weights: mix(45, 45, 10), benefits: ['self-expression', 'courage'] },
    { label: 'A fairly balanced mix', benefits: [] },
  ] },
  { id: 'experience', text: 'What kind of experience do you want from your next book?', options: [
    { label: 'To be moved', weights: mix(80, 5, 15), benefits: ['emotional depth', 'empathy'] },
    { label: 'To be challenged into action', weights: mix(5, 85, 10), benefits: ['agency', 'discipline'] },
    { label: 'To have my worldview challenged', weights: mix(10, 10, 80), benefits: ['perspective', 'reasoning'] },
    { label: 'To discover something about myself', weights: mix(40, 10, 50), benefits: ['self-knowledge', 'self-awareness'] },
    { label: surprise, benefits: [] },
  ] },
  // Limits every book in the set, rather than shaping the mix.
  { id: 'type', text: 'Type', options: [{ label: 'Fiction', benefits: [] }, { label: 'Nonfiction', benefits: [] }] },
]

export function chosenOptions(answers: Answers) {
  return questions.flatMap(question => question.options.filter(option => option.label === answers[question.id]))
}
export const wantedBenefits = (answers: Answers) => [...new Set(chosenOptions(answers).flatMap(option => option.benefits))]
export const wantedType = (answers: Answers) => answers.type === 'Fiction' ? 'fiction' : answers.type === 'Nonfiction' ? 'nonfiction' : undefined
export const wantsNovelty = (answers: Answers) => answers.experience === surprise
export const sameAnswers = (a: Answers = {}, b: Answers = {}) => questions.every(({ id }) => a[id] === b[id])
