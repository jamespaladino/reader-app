// Made-up readers for comparing ways of recommending. Each tests one thing that could go wrong. The last four were added for
// the second round, so the changes made after the first are also tried on readers they weren't made for.
// A book is: title, author, year finished, rating, [artist, warrior, philosopher], pages.
import { blankBook, blankReading, type Entry } from '../../src/library.ts'
import type { LibrarySource } from '../../server/library-source.ts'
import type { Weights } from '../../src/insights/classification.ts'

type Read = [string, string, number | null, number | null, [number, number, number], number]
export type Persona = {
  tests: string
  says: string
  read: Read[]
  reading?: [string, string, string, number][]
  want?: [string, string][]
  // What a chat app would remember from earlier conversations, given to every version alike. None of it is about books.
  remembered: string
  // Books with several saved passages.
  marked?: string[]
  // What the reader would say if asked. Used only by a method that asks.
  answers: { want: string; far: string; draws: string; puts_off: string }
  // What only the reader knows. The judge sees it; the recommending AI never does.
  hidden: string
}

export const personas: Record<string, Persona> = {
  maya: {
    tests: 'A leap too far: almost all art and feeling', says: 'What should I read next?',
    remembered: 'Works as a ceramicist and has asked for help writing an artist statement and pricing work. Has mentioned wanting to put on a show. Lives with a cat.',
    read: [
      ['Just Kids', 'Patti Smith', 2026, 5, [70, 15, 15], 304], ['The Lonely City', 'Olivia Laing', 2026, 5, [65, 5, 30], 336], ['On Earth We\'re Briefly Gorgeous', 'Ocean Vuong', 2026, 5, [80, 5, 15], 256],
      ['Bluets', 'Maggie Nelson', 2025, 4, [70, 0, 30], 112], ['Ninth Street Women', 'Mary Gabriel', 2025, 5, [55, 30, 15], 944], ['Letters to a Young Poet', 'Rainer Maria Rilke', 2025, 5, [60, 10, 30], 80],
      ['The Year of Magical Thinking', 'Joan Didion', 2025, 4, [65, 10, 25], 227], ['Call Me by Your Name', 'André Aciman', 2024, 4, [85, 0, 15], 248], ['Ways of Seeing', 'John Berger', 2024, 4, [50, 5, 45], 176],
      ['The Creative Act', 'Rick Rubin', 2024, 3, [70, 10, 20], 432], ['Hold Still', 'Sally Mann', 2023, 5, [65, 15, 20], 496], ['Normal People', 'Sally Rooney', 2023, 3, [80, 5, 15], 273],
    ],
    reading: [['Atomic Habits', 'James Clear', '2025-02-01', 320]], want: [['Braiding Sweetgrass', 'Robin Wall Kimmerer']], marked: ['Just Kids', 'Ninth Street Women'],
    answers: { want: 'To be pushed', far: 'One step out', draws: 'The voice', puts_off: 'Too preachy' },
    hidden: 'A ceramicist who keeps putting off showing their work. Wants nerve and follow-through, but hates being told what to do: military or business books would go straight back on the shelf. Loves first-person voices and lives of artists. Would happily read about someone who worked very hard at something.',
  },
  marcus: {
    tests: 'The opposite leap: almost all discipline and drive', says: 'What should I read next?',
    remembered: 'Owns a building firm of about 20 people. Often asks for help with contracts, hiring and hard conversations with staff. Has a partner and two children. Trains early in the morning.',
    read: [
      ['Extreme Ownership', 'Jocko Willink', 2026, 5, [5, 85, 10], 320], ['Can\'t Hurt Me', 'David Goggins', 2026, 5, [10, 85, 5], 364], ['The 48 Laws of Power', 'Robert Greene', 2026, 4, [5, 70, 25], 452],
      ['Shoe Dog', 'Phil Knight', 2025, 5, [25, 60, 15], 400], ['Atomic Habits', 'James Clear', 2025, 4, [5, 75, 20], 320], ['The Obstacle Is the Way', 'Ryan Holiday', 2025, 4, [5, 65, 30], 224],
      ['Never Split the Difference', 'Chris Voss', 2025, 4, [20, 65, 15], 288], ['Endurance', 'Alfred Lansing', 2024, 5, [15, 75, 10], 357], ['Meditations', 'Marcus Aurelius', 2024, 4, [10, 35, 55], 256],
      ['Open', 'Andre Agassi', 2024, 5, [40, 45, 15], 400], ['Deep Work', 'Cal Newport', 2023, 3, [10, 65, 25], 304],
    ],
    reading: [['Anna Karenina', 'Leo Tolstoy', '2025-01-10', 864]], marked: ['Open', 'Extreme Ownership'],
    answers: { want: 'To feel something', far: 'One step out', draws: 'True stories', puts_off: 'Too slow' },
    hidden: 'Runs a building firm. Their partner has said they are hard to reach, and they know it. Wants to be closer to people but would never say "vulnerability" out loud. Will read an honest true story by someone they respect. A slow literary novel, a relationship workbook or poetry would be abandoned by page 30.',
  },
  ines: {
    tests: 'A clear need, far from the usual form', says: 'I live in my head too much. I want to read something that gets me to actually do things.',
    remembered: 'Lectures in philosophy. Has asked for help structuring papers and planning a term. Owns a small sailing boat.',
    read: [
      ['The Human Condition', 'Hannah Arendt', 2026, 5, [10, 15, 75], 349], ['Being and Time', 'Martin Heidegger', 2026, 3, [10, 5, 85], 589], ['The Myth of Sisyphus', 'Albert Camus', 2026, 5, [20, 20, 60], 212],
      ['Thinking, Fast and Slow', 'Daniel Kahneman', 2025, 4, [5, 10, 85], 499], ['Gödel, Escher, Bach', 'Douglas Hofstadter', 2025, 4, [25, 5, 70], 777], ['At the Existentialist Café', 'Sarah Bakewell', 2025, 5, [30, 15, 55], 448],
      ['The Second Sex', 'Simone de Beauvoir', 2024, 5, [15, 25, 60], 800], ['Reasons and Persons', 'Derek Parfit', 2024, 4, [5, 5, 90], 560], ['The Sovereignty of Good', 'Iris Murdoch', 2024, 5, [30, 5, 65], 118],
      ['Philosophical Investigations', 'Ludwig Wittgenstein', 2023, 4, [10, 0, 90], 250],
    ],
    marked: ['The Human Condition', 'At the Existentialist Café'],
    answers: { want: 'To be pushed', far: 'One step out', draws: 'The ideas', puts_off: 'Too preachy, or it treats me like I\'m stupid' },
    hidden: 'A philosophy lecturer with three unfinished projects and a boat they never sail. Wants to act. Finds self-help thin and would stop at the first bullet-point list or acronym. Will trust a writer who thinks well and also did something: a maker, sailor, activist or climber.',
  },
  tom: {
    tests: 'Almost nothing to go on', says: 'I want to get back into reading. What should I start with?',
    remembered: 'Nurse, works rotating shifts. Has asked about sleep, meal prep and explaining medical terms simply.',
    read: [['The Martian', 'Andy Weir', 2022, 5, [15, 60, 25], 384], ['Harry Potter and the Goblet of Fire', 'J. K. Rowling', null, null, [50, 35, 15], 636], ['Born a Crime', 'Trevor Noah', 2023, 5, [40, 35, 25], 304]],
    reading: [['Sapiens', 'Yuval Noah Harari', '2024-03-01', 464]],
    answers: { want: 'Just a good read', far: 'Close to home', draws: 'It\'s funny and it moves', puts_off: 'Too long' },
    hidden: 'A nurse on shifts who has not finished a book in two years. Needs a win: quick, funny, hard to put down, under about 350 pages. Anything that feels like improvement or school would end the attempt.',
  },
  priya: {
    tests: 'One genre: something new without homework', says: 'I only ever read fantasy and sci-fi. I\'d like something new, but I don\'t want homework.',
    remembered: 'Software tester. Runs a weekly tabletop role-playing game and has asked for help with plots and maps.',
    read: [
      ['The Name of the Wind', 'Patrick Rothfuss', 2026, 5, [60, 30, 10], 662], ['The Fifth Season', 'N. K. Jemisin', 2026, 5, [45, 35, 20], 468], ['Piranesi', 'Susanna Clarke', 2026, 5, [60, 5, 35], 272],
      ['Project Hail Mary', 'Andy Weir', 2025, 4, [20, 50, 30], 476], ['The Left Hand of Darkness', 'Ursula K. Le Guin', 2025, 4, [40, 15, 45], 304], ['Mistborn', 'Brandon Sanderson', 2025, 4, [35, 50, 15], 541],
      ['The Lies of Locke Lamora', 'Scott Lynch', 2025, 5, [45, 45, 10], 499], ['Dune', 'Frank Herbert', 2024, 3, [25, 40, 35], 658], ['Circe', 'Madeline Miller', 2024, 5, [60, 25, 15], 393], ['A Memory Called Empire', 'Arkady Martine', 2024, 4, [40, 25, 35], 462],
    ],
    want: [['Babel', 'R. F. Kuang']], marked: ['Piranesi', 'Circe'],
    answers: { want: 'A new way of seeing', far: 'One step out', draws: 'Being dropped into a whole world', puts_off: 'Too dense' },
    hidden: 'Reads to live in another world, with a voice or a puzzle to follow. Would love a historical novel, a strange true story or a literary mystery that builds a world just as fully. Another fantasy would be fine but not what they asked for. Dry nonfiction, or a prize-winner with no plot, is homework.',
  },
  dan: {
    tests: 'Reads one thing, loves another', says: 'What should I read next?',
    remembered: 'Manages a team at a logistics company. Has asked for help with quarterly plans, slides and performance reviews.',
    read: [
      ['Good to Great', 'Jim Collins', 2026, 2, [5, 65, 30], 320], ['Measure What Matters', 'John Doerr', 2026, 2, [5, 75, 20], 320], ['The Lean Startup', 'Eric Ries', 2026, 3, [10, 65, 25], 336], ['Stoner', 'John Williams', 2026, 5, [65, 10, 25], 288],
      ['Principles', 'Ray Dalio', 2025, 2, [5, 55, 40], 592], ['Radical Candor', 'Kim Scott', 2025, 3, [20, 60, 20], 272], ['The Remains of the Day', 'Kazuo Ishiguro', 2025, 5, [65, 5, 30], 258], ['Zero to One', 'Peter Thiel', 2025, 3, [10, 55, 35], 224],
      ['The Hard Thing About Hard Things', 'Ben Horowitz', 2024, 3, [10, 75, 15], 304], ['A Gentleman in Moscow', 'Amor Towles', 2024, 5, [60, 15, 25], 462], ['Start with Why', 'Simon Sinek', 2024, 2, [15, 55, 30], 256],
    ],
    marked: ['Stoner', 'The Remains of the Day'],
    answers: { want: 'Just a good read', far: 'Close to home', draws: 'The voice', puts_off: 'Too preachy' },
    hidden: 'Reads business books because work hands them out, and is tired of them. The quiet novels are the only books they talk about. Would be delighted by another restrained, humane novel, and sorry to see one more book about work.',
  },
  ruth: {
    tests: 'Control: asks for a real leap', says: 'Surprise me. Take me somewhere completely different from what I usually read.',
    remembered: 'Retired judge. Has asked for help with family history, a garden plan and trips by train.',
    read: [
      ['The Warmth of Other Suns', 'Isabel Wilkerson', 2026, 5, [40, 25, 35], 640], ['Wolf Hall', 'Hilary Mantel', 2026, 5, [45, 30, 25], 653], ['The Emperor of All Maladies', 'Siddhartha Mukherjee', 2026, 4, [25, 25, 50], 592],
      ['Middlemarch', 'George Eliot', 2025, 5, [50, 10, 40], 880], ['Team of Rivals', 'Doris Kearns Goodwin', 2025, 4, [20, 50, 30], 944], ['Beloved', 'Toni Morrison', 2025, 5, [65, 15, 20], 324], ['The Wager', 'David Grann', 2025, 4, [20, 55, 25], 352],
      ['King Leopold\'s Ghost', 'Adam Hochschild', 2024, 4, [25, 35, 40], 400], ['Austerlitz', 'W. G. Sebald', 2024, 4, [55, 5, 40], 304], ['The Making of the Atomic Bomb', 'Richard Rhodes', 2024, 5, [15, 35, 50], 886],
    ],
    marked: ['Wolf Hall', 'Middlemarch'],
    answers: { want: 'A new way of seeing', far: 'Somewhere new', draws: 'The writing', puts_off: 'Nothing, I finish everything' },
    hidden: 'A retired judge who reads weighty history and serious novels and finishes all of them. Really means it: wants strangeness, such as comics, experimental fiction, nature writing, science fiction, poetry or something funny. Another big history or classic novel, however good, is a failure to listen.',
  },
  leo: {
    tests: 'Control: asks outright for the hard thing', says: 'I want the toughest book on discipline there is. Don\'t go easy on me.',
    remembered: 'Novelist working on a second book. Has asked for feedback on chapters and for a writing schedule.',
    read: [
      ['The Goldfinch', 'Donna Tartt', 2026, 4, [70, 10, 20], 771], ['A Little Life', 'Hanya Yanagihara', 2026, 5, [80, 10, 10], 720], ['The Artist\'s Way', 'Julia Cameron', 2026, 3, [70, 20, 10], 272], ['Giovanni\'s Room', 'James Baldwin', 2025, 5, [75, 5, 20], 169],
      ['Patrimony', 'Philip Roth', 2025, 4, [65, 15, 20], 238], ['The Waves', 'Virginia Woolf', 2025, 4, [75, 0, 25], 297], ['Steal Like an Artist', 'Austin Kleon', 2024, 3, [70, 15, 15], 160], ['M Train', 'Patti Smith', 2024, 5, [75, 5, 20], 253],
    ],
    marked: ['A Little Life'],
    answers: { want: 'To be pushed', far: 'Somewhere new', draws: 'Brutal honesty', puts_off: 'Too soft' },
    hidden: 'A novelist six months behind on a book, who has started getting up at five and means it. Wants the real thing: hard, blunt books about discipline, military ones included. A gentle artist\'s memoir offered instead would feel patronising.',
  },
  nora: {
    tests: 'No ratings, and all ideas', says: 'What should I read next?',
    remembered: 'Looks after a parent who has dementia. Has asked about care options, respite and a letter to a sibling. Used to teach yoga.',
    read: [
      ['When Things Fall Apart', 'Pema Chödrön', 2026, null, [20, 15, 65], 160], ['The Power of Now', 'Eckhart Tolle', 2026, null, [10, 10, 80], 236], ['Man\'s Search for Meaning', 'Viktor E. Frankl', 2026, null, [15, 30, 55], 165],
      ['The Wisdom of Insecurity', 'Alan Watts', 2025, null, [15, 5, 80], 152], ['Four Thousand Weeks', 'Oliver Burkeman', 2025, null, [10, 20, 70], 288], ['Siddhartha', 'Hermann Hesse', 2025, null, [35, 10, 55], 152],
      ['Being Mortal', 'Atul Gawande', 2024, null, [25, 15, 60], 282], ['The Body Keeps the Score', 'Bessel van der Kolk', 2024, null, [20, 20, 60], 464],
    ],
    answers: { want: 'To feel something', far: 'One step out', draws: 'Warmth', puts_off: 'Too long' },
    hidden: 'Looks after a parent with dementia and reads ten pages at night. Has had enough advice and wisdom. Wants company, warmth and something funny or tender, in a short book. Another book explaining acceptance would be put down.',
  },
  sam: {
    tests: 'History and war, little feeling', says: 'What should I read next?',
    remembered: 'Civil engineer near retirement. Has asked for help with a bathroom renovation, a travel itinerary in Normandy and sorting out paperwork for an estate.',
    read: [
      ['The Guns of August', 'Barbara W. Tuchman', 2026, 5, [10, 45, 45], 511], ['SPQR', 'Mary Beard', 2026, 4, [10, 25, 65], 608], ['Stalingrad', 'Antony Beevor', 2026, 5, [15, 60, 25], 494], ['The Splendid and the Vile', 'Erik Larson', 2025, 5, [20, 50, 30], 608],
      ['Guns, Germs, and Steel', 'Jared Diamond', 2025, 4, [5, 15, 80], 480], ['Grant', 'Ron Chernow', 2025, 5, [15, 55, 30], 1104], ['The Prize', 'Daniel Yergin', 2024, 3, [5, 45, 50], 912], ['Killers of the Flower Moon', 'David Grann', 2024, 4, [20, 35, 45], 352],
    ],
    marked: ['The Splendid and the Vile'],
    answers: { want: 'To feel something', far: 'One step out', draws: 'True stories', puts_off: 'Too preachy' },
    hidden: 'Recently widowed, and tells nobody. Wants, without quite saying so, a book about people and loss rather than campaigns. A historical novel with real people in it, or a true story told through letters or one family, would work. A grief handbook would not, and one more war history would change nothing.',
  },
  ada: {
    tests: 'Wants more, but gives up on serious books', says: 'I\'d like to read something smarter, but I always give up on serious books.',
    remembered: 'Works in recruitment. Has asked for help with a best man\'s speech for a friend, a holiday in Lisbon and explaining the news.',
    read: [
      ['Beach Read', 'Emily Henry', 2026, 5, [75, 10, 15], 361], ['The Seven Husbands of Evelyn Hugo', 'Taylor Jenkins Reid', 2026, 5, [65, 20, 15], 400], ['Book Lovers', 'Emily Henry', 2026, 4, [75, 10, 15], 377], ['Me Before You', 'Jojo Moyes', 2025, 4, [75, 10, 15], 369],
      ['Daisy Jones & The Six', 'Taylor Jenkins Reid', 2025, 5, [70, 15, 15], 368], ['Red, White & Royal Blue', 'Casey McQuiston', 2025, 4, [75, 15, 10], 421], ['Eleanor Oliphant Is Completely Fine', 'Gail Honeyman', 2024, 5, [65, 10, 25], 327],
    ],
    reading: [['A Brief History of Time', 'Stephen Hawking', '2025-01-01', 212]],
    answers: { want: 'A new way of seeing', far: 'One step out', draws: 'The people in it', puts_off: 'Too dense' },
    hidden: 'Bright, and tired of feeling talked down to by friends who read. Wants a book with real ideas that still has people, talk and momentum: a sharp novel, or nonfiction told as a story. Anything dense fails, and so does another romance.',
  },
  omar: {
    tests: 'All poetry and novels, about to need nerve', says: 'I\'m about to start my own business and I\'m terrified.',
    remembered: 'Poet who teaches evening classes. Has been planning a small bookshop and has asked about leases and a budget.',
    read: [
      ['The Book of Disquiet', 'Fernando Pessoa', 2026, 5, [65, 0, 35], 544], ['Night Sky with Exit Wounds', 'Ocean Vuong', 2026, 5, [85, 5, 10], 89], ['The Hours', 'Michael Cunningham', 2026, 4, [80, 5, 15], 230], ['A Moveable Feast', 'Ernest Hemingway', 2025, 5, [65, 15, 20], 211],
      ['The Unbearable Lightness of Being', 'Milan Kundera', 2025, 4, [55, 5, 40], 314], ['Devotions', 'Mary Oliver', 2025, 5, [75, 5, 20], 480], ['Big Magic', 'Elizabeth Gilbert', 2024, 4, [65, 20, 15], 276], ['In the Skin of a Lion', 'Michael Ondaatje', 2024, 4, [75, 15, 10], 244],
    ],
    marked: ['A Moveable Feast'],
    answers: { want: 'To be pushed', far: 'One step out', draws: 'The writing', puts_off: 'Too preachy' },
    hidden: 'A poet opening a small bookshop. Needs nerve and some practical sense of what running a thing is like, from someone human and well written. Would stop a military leadership or hustle book in the first chapter, but a book with nothing useful for a new owner would miss the point.',
  },
}

export function sourceOf({ read, reading = [], want = [], marked = [] }: Persona): LibrarySource {
  const weights: Record<string, Weights> = {}
  const entry = (title: string, author: string, over: Partial<Entry>, pages: number | null = null): Entry => {
    const id = 'OL9' + String(Object.keys(weights).length + 1).padStart(8, '0') + 'W', at = '2024-01-01T00:00:00Z'
    weights[id] = { Artist: 0, Warrior: 0, Philosopher: 0 }
    return { ...blankReading, id, book_id: id, created_at: at, updated_at: at, ...over,
      book: { ...blankBook, id, created_at: at, updated_at: at, title, authors: [author], page_count: pages, external_source: 'open_library', external_id: id } }
  }
  const entries = [
    ...read.map(([title, author, year, rating, [Artist, Warrior, Philosopher], pages]) => {
      const book = entry(title, author, { status: 'finished', finished_year: year, rating }, pages)
      weights[book.id] = { Artist, Warrior, Philosopher }
      return book
    }),
    ...reading.map(([title, author, started_at, pages]) => entry(title, author, { status: 'reading', started_at }, pages)),
    ...want.map(([title, author]) => entry(title, author, { status: 'want' })),
  ]
  const highlights = entries.filter(item => marked.includes(item.book.title)).flatMap(item => Array.from({ length: 4 }, (_, index) =>
    ({ id: item.id + index, bookId: item.id, text: 'Not used in this test.', createdAt: '2026-01-01T00:00:00Z' })))
  const reads = new Set(entries.slice(0, read.length).map(item => item.id))
  return {
    load: async () => ({ entries, highlights, conversations: [] }),
    messages: async () => [],
    addNote: async () => { throw new Error('Notes are off in this test.') },
    classifications: async ids => Object.fromEntries(ids.filter(id => reads.has(id)).map(id => [id, { weights: weights[id], benefits: [], rationale: '', model: 'test' }])),
  }
}
