import { DAYS, FRIDAY, MONDAY, SATURDAY, SUNDAY, THURSDAY, TUESDAY, WEDNESDAY } from './Street.ts'
import type { Kind } from './Street.ts'
import type { Report } from './Round.ts'
import { CRASHES } from './Round.ts'

/** What a picture is of. */
export type Shot = 'crash' | 'window' | 'dog' | 'post' | 'ride'
export interface Story { headline: string; text: string; /** Under the picture. */ caption: string; shot: Shot }
export interface Warning { headline: string; text: string }

const count = (n: number, one: string, many = `${one}s`) => `${['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][n] ?? n} ${n === 1 ? one : many}`
const CRASHED: Record<Exclude<Kind, 'bundle'>, [headline: string, text: string]> = {
  bin: ['Bins out early, boy out cold', 'The bin was not hurt. “It has been through a lot this year,” said its owner.'],
  lamp: ['Lamppost “came from nowhere”', 'The lamppost has stood there since 1931, police confirmed.'],
  parked: ['Stationary car hit by boy', 'The car was parked, taxed and legally asleep at the time.'],
  car: ['Learner meets paper boy', 'The driver has been asked to come back for a fifteenth attempt.'],
  hole: ['Boy found in council hole', 'The hole is expected to be open until spring. Visitors are asked to use the plank.'],
  cone: ['Traffic cone comforted by family', '“He was only trying to warn people,” said another cone.'],
  dog: ['Dog 1, paper boy 0', 'Witnesses say the dog had been barking about it for some time.'],
  ball: ['Boy tackled by football', 'The referee, who is seven, waved play on.'],
  child: ['Boy sent off in street derby', 'Both players were spoken to by somebody’s mum.'],
}
const strikes = (r: Report) => r.strikes === CRASHES - 1 ? ' One more crash this week and he is out of a job.' : ''
const lost = (n: number) => n ? ` ${count(n, 'customer has', 'customers have')} cancelled.` : ''

/** In order of importance: the first one that is true makes the front page. */
const STORIES: { when: (r: Report) => boolean; tell: (r: Report) => Story }[] = [
  { when: r => r.sacked === 'crashes', tell: r => ({ headline: 'Paper boy sacked', shot: 'crash', caption: 'The moment it all went wrong. Again.', text: `Three crashes in one week proved too many for the newsagent. “He was fine on the straight bits,” they said. He leaves with ${money(r.pay)} and a limp.` }) },
  { when: r => r.sacked === 'customers', tell: r => ({ headline: 'Nobody wants this newspaper', shot: 'ride', caption: 'The boy, with nowhere to go.', text: `The last reader has cancelled, so you are holding the only copy. The boy leaves with ${money(r.pay)}.` }) },
  { when: r => r.windows > 1, tell: r => ({ headline: 'Vandal on two wheels', shot: 'window', caption: 'Breaking news.', text: `${count(r.windows, 'window')} went in one morning, all of them belonging to readers.${lost(r.lost)}${strikes(r)}` }) },
  { when: r => r.windows === 1, tell: r => ({ headline: 'News breaks window', shot: 'window', caption: 'This is not the letterbox.', text: `“I do like to get the paper in the front room,” said a former reader, “but not like that.”${lost(r.lost)}${strikes(r)}` }) },
  { when: r => r.crashes.length > 1, tell: r => ({ headline: 'Boy falls off bike, twice', shot: 'crash', caption: 'One of the two.', text: `He got back on both times, to applause from a man at a bus stop.${lost(r.lost)}${strikes(r)}` }) },
  { when: r => r.crashes.length === 1, tell: r => { const [headline, text] = CRASHED[r.crashes[0] as keyof typeof CRASHED]; return { headline, text: `${text}${lost(r.lost)}${strikes(r)}`, shot: 'crash', caption: 'Ouch. Picture: a neighbour.' } } },
  { when: r => r.missed > r.customers / 2, tell: r => ({ headline: 'News fails to arrive', shot: 'ride', caption: 'Last seen heading that way.', text: `${count(r.missed, 'reader')} had to find out what was going on by looking out of the window.${lost(r.lost)}` }) },
  { when: r => r.others > 0, tell: r => ({ headline: 'Man who hates papers gets one', shot: 'window', caption: 'Delivered, in a sense.', text: `“I don’t even take the Thud,” he said, picking it out of the piano.${lost(r.lost)}` }) },
  { when: r => r.fed > 0, tell: r => ({ headline: 'Dog enjoys crossword', shot: 'dog', caption: 'Seven across, chewed.', text: `He finished it in under a minute, along with the sport and the weather.${lost(r.lost)}` }) },
  { when: r => r.day === SUNDAY && r.missed < 3, tell: r => ({ headline: 'Paper boy keeps job', shot: 'post', caption: 'Still employed.', text: `He has survived a whole week, with ${money(r.pay)} to show for it. The newsagent was “not not impressed”.${lost(r.lost)}` }) },
  { when: r => r.perfect && r.letterboxes === r.customers, tell: () => ({ headline: 'Postman “worried” by paper boy', shot: 'post', caption: 'Straight through. Every time.', text: 'Every single paper went through a letterbox. Doormats are calling it a golden age. A new customer has signed up.' }) },
  { when: r => r.perfect, tell: r => ({ headline: ['Every paper delivered: experts baffled', 'All papers arrive. Inquiry opened', 'Town reads newspaper at breakfast'][(r.week + r.day) % 3]!, shot: 'post', caption: 'It landed. They all landed.', text: `Not one was lost, soaked or eaten.${r.gained ? ' Word has got round, and a new customer has signed up.' : ''}` }) },
  { when: r => r.missed > 1, tell: r => ({ headline: ['Reader forced to read cereal packet', 'Breakfast ruined by silence', 'Couple talk to each other'][(r.week + r.day) % 3]!, shot: 'ride', caption: 'Our boy, going past the house in question.', text: `${count(r.missed, 'paper')} never arrived.${lost(r.lost)}` }) },
  { when: () => true, tell: r => ({ headline: ['Local man sees bird', 'Pigeon returns to roof', 'Cloud expected to pass'][(r.week + r.day) % 3]!, shot: 'ride', caption: 'The bird is just out of the picture.', text: `Nothing else happened, unless you were waiting for a paper that didn’t come.${lost(r.lost)}` }) },
]
export const story = (r: Report): Story => STORIES.find(s => s.when(r))!.tell(r)

/** What tomorrow's paper boy needs to know. */
export const WARNINGS: readonly Warning[] = [
  { headline: 'Bin day', text: 'Bins will be on the pavement, where the best throws are. White houses take the paper. Black houses don’t.' },
  { headline: 'Dog escapes', text: 'He is friendly, but fast. Outrun him, or throw him a paper to chew.' },
  { headline: 'Learner passes at 14th attempt', text: 'If you see lights flash on a drive, a car is about to back out of it. Backwards is the only way it goes.' },
  { headline: 'Council to dig up road again', text: 'There is a plank across the hole. The council is very proud of the plank.' },
  { headline: 'Hold on to your hats', text: 'Strong wind, blowing up the street and down again. Watch the leaves, and throw to allow for it.' },
  { headline: 'Local derby moved to street', text: 'Where there is a ball, there is a child running after it.' },
  { headline: 'Sunday edition “biggest yet”', text: 'At 400 pages it falls short, so throw from closer. Only six fit in the bag: pick up more on the way.' },
]
export const warning = (day: number) => WARNINGS[day]!
export const NEW_TODAY: Partial<Record<Kind | 'wind' | 'heavy', number>> = { bin: MONDAY, dog: TUESDAY, car: WEDNESDAY, hole: THURSDAY, wind: FRIDAY, ball: SATURDAY, heavy: SUNDAY }

export const money = (pence: number) => pence < 100 ? `${pence}p` : `£${(pence / 100).toFixed(2)}`
export const VACANCY: Story = { headline: 'Boy wanted. Must own bike', text: 'Seven mornings a week, up one street. Throw papers at doorsteps. Try not to hit anything. The last boy lasted until Wednesday.', caption: 'The bike. Boy not included.', shot: 'ride' }
export const dateline = (week: number, day: number) => `${DAYS[day]}, week ${week}`
