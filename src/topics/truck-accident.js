// /truck-accident-lawyers. Everything on the page that is about trucks is here; the layout is src/render/topic-page.js. How a topic is studied and written: tools/topic-study/README.md.
// Facts were checked on `checked` against the rule named beside each one (49 CFR as of 1 December 2026). Change a fact only with its source.
import { TRUCK_ART } from './truck-art.js';

const cfr = (s) => [`49 CFR ${s}`, `https://www.ecfr.gov/current/title-49/section-${s}`];

export default {
  slug: 'truck-accident-lawyers',
  name: 'Truck accident lawyers',
  storyLink: 'What a truck crash leaves behind, and what to save first',
  more: ['What to save after a truck crash', 'Eight things on the truck worth a photograph, and the dates after which the company may throw its records away.'],
  linkText: 'Truck accident lawyers, and what to save first',
  parent: ['Personal injury', '/personal-injury-lawyers'],
  title: 'Truck Accident Lawyers: Find a Firm by State | LawDB.ai',
  description: 'Find a law firm in your state that writes about truck crashes. See what to photograph first and when the company may throw its records away.',
  image: '/images/topics/truck-accident.jpg',
  checked: 'January 2, 2027', checkedIso: '2027-01-02',
  lede: 'After a truck crash, the best evidence usually sits with the trucking company, and the rules let it throw most of that away on a schedule. Here is what to save first, and the law firms near you that write about these cases.',

  // which firms belong here: injury firms with their own articles on the subject (src/lib/topic-firms.js)
  firms: {
    caseType: 'injury',
    like: ['%truck%', '%18-wheeler%', '%18 wheeler%', '%semi-t%', '%tractor-trailer%', '%tractor trailer%', '%big rig%'],
    is: /\btruck(?:s|ing|er|ers)?\b|\b18[- ]wheelers?\b|\bsemi[- ]?(?:truck|trailer)|\btractor[- ]trailers?\b|\bbig[- ]rigs?\b/i,
    not: /\b(?:food|fire|ice cream|pickup|pick-up|monster|toy) trucks?\b|divorce|shortage|\brecall|scholarship|show\b|parade/i,
    subject: 'truck crashes',
    heading: 'Law firms that write about truck crashes',
    note: 'Every firm here takes injury cases and has published its own articles about truck crashes. We do not rate them. Featured firms pay to be shown first.',
  },

  art: TRUCK_ART,
  pointsTitle: 'Eight things this truck can tell you',
  pointsHint: 'Tap a number.',
  // x and y: where the number sits on the drawing, in percent
  points: [
    { x: 72.3, y: 62, title: 'The name on the door', text: 'The company running the truck must put its name and USDOT number on both sides, readable from 50 feet. That name matters more than the big one on the trailer. Photograph both doors. Half a number is still a lead.', src: [cfr('390.21T')] },
    { x: 68.6, y: 36, title: 'The driver’s log', text: 'A device records the driver’s hours. The limit is 11 hours of driving after 10 hours off. A driver can be inside it and still too tired: a separate rule bars driving when worn out. Fuel receipts, tolls and dispatch messages show whether the log is honest.', src: [cfr('395.3'), cfr('392.3')] },
    { x: 79.2, y: 24, title: 'The camera', text: 'Many trucks film the road, and some film the driver. We found no federal rule on how long that video must be kept, so it can be the first thing to go. Gas stations and doorbells along the road record over themselves too.', src: [] },
    { x: 89, y: 53, title: 'The engine’s memory', text: 'The engine computer can hold the speed and braking before a hard stop. On one Detroit Diesel engine that federal investigators opened, the last-stop record was replaced once the truck moved faster than 1.5 mph. Ask that the truck not be driven, fixed or scrapped until it has been copied.', src: [['NTSB, Williston, Florida', 'https://data.ntsb.gov/Docket/Document/docBLOB?ID=40453256&FileExtension=.PDF&FileName=Technical+Reconstruction+Group+Chairman%27s+Factual+Report-Master.PDF']] },
    { x: 61.5, y: 76, title: 'The brakes', text: 'On one unannounced day in April 2026, inspectors checked 4,021 trucks and buses across North America and took 574 off the road for their brakes. That is one in seven. The repair file shows whether the company already knew.', src: [['CVSA, Brake Safety Day 2026', 'https://cvsa.org/news/2026-bsd-results'], cfr('396.3')] },
    { x: 50, y: 34, title: 'The load', text: 'A driver usually has to check the load before leaving and again within the first 50 miles. If it was packed badly, the people who loaded it may share the blame. In Texas, if something falls off a truck nobody can find, your own uninsured-driver cover usually pays only if the truck itself touched you.', src: [cfr('392.9'), ['Nationwide v. Elchehimi (Tex. 2008)', 'https://www.courtlistener.com/?q=%22Elchehimi%22+Nationwide']] },
    { x: 22, y: 58, title: 'The other name', text: 'The trailer often belongs to somebody else, with its own insurer. And if the driver says “I own this truck, I don’t work for them,” do not stop there: when a truck is leased to a carrier, the lease has to make the carrier take complete responsibility for running it.', src: [cfr('376.12')] },
    { x: 5.4, y: 74, title: 'The rear guard', text: 'This steel bar is there to stop a car sliding underneath. Most trailers built since January 26, 1998 must have one. Photograph it before the trailer is moved. Rusted through, bent or missing all mean something.', src: [cfr('393.86')] },
  ],
  aside: { title: 'The one name that is not on the truck', text: 'Often a freight broker chose the trucking company. In May 2026 the US Supreme Court ruled, with every justice agreeing, that federal law does not stop people suing a broker for carelessly hiring an unsafe one.', src: ['Montgomery v. Caribe Transport II', 'https://www.supremecourt.gov/opinions/25pdf/24-1238_1b7d.pdf'] },

  // the shortest time each record has to be kept. unit: h hours, m months, y years; 0 = no rule
  clockTitle: 'When the evidence can be thrown away',
  clockText: 'These are the shortest times the federal rules make a trucking company keep its records. Put in the date of your crash to see where you stand.',
  clock: [
    { n: 0, label: 'No set time', what: 'Camera video and engine data', why: 'We found no federal rule for either. Days can matter.', src: null },
    { n: 8, unit: 'h', what: 'Alcohol test on the driver', why: 'After 8 hours the company must stop trying. If a test was required and not done, it has to write down why. Ask for that note.', src: cfr('382.303'), test: true },
    { n: 32, unit: 'h', what: 'Drug test on the driver', why: 'The same, after 32 hours. Tests are required when someone died, or when the driver got a ticket and someone was taken for treatment or a vehicle had to be towed.', src: cfr('382.303'), test: true },
    { n: 3, unit: 'm', what: 'The driver’s own reports of defects', why: 'What the driver told the company was wrong with the truck, and what it did about it.', src: cfr('396.11') },
    { n: 6, unit: 'm', what: 'Driver’s logs and the papers behind them', why: 'Hours, fuel receipts, dispatch messages. Where a tired-driver case usually starts.', src: cfr('395.8') },
    { n: 12, unit: 'm', what: 'Roadside inspection reports', why: 'What the police or state inspectors found wrong with this truck before.', src: cfr('396.9') },
    { n: 14, unit: 'm', what: 'The yearly inspection', why: 'Who passed the truck, and when.', src: cfr('396.21') },
    { n: 3, unit: 'y', what: 'The company’s own list of its crashes', why: 'Whether yours was the first.', src: cfr('390.15') },
  ],
  clockNote: 'A record made before the crash can run out sooner than the date shown, because its time starts when it was made. A lawyer’s letter asking the company to keep everything does not stop every loss, but once a claim is likely, a court can hold missing evidence against the company.',

  rules: { title: 'Two rules that change at the state line', text: 'How long you have to sue, and what happens if part of the crash was your fault.', note: 'These are the usual rules for an injured adult. A claim against a city, county or state truck can have a much shorter deadline, sometimes months, and a death claim can have its own. Ask a lawyer in your state to confirm yours.' },

  lookup: {
    title: 'Look up the trucking company yourself',
    text: 'Type the USDOT number from the door. The government’s page opens with the company’s crashes over two years, and how often its trucks and drivers were ordered off the road next to the national average.',
    label: 'USDOT number', button: 'Open the federal record', action: 'https://safer.fmcsa.dot.gov/query.asp', hidden: { searchtype: 'ANY', query_type: 'queryCarrierSnapshot', query_param: 'USDOT' }, field: 'query_string', pattern: '[0-9]{3,8}',
    fact: ['$750,000', 'is the least insurance a for-hire truck carrying ordinary freight between states must have. The rule has had that figure since 1985. Dangerous loads need $1 million or $5 million.', cfr('387.9')],
  },

  askTitle: 'Five questions for the first call',
  ask: [
    ['When does the letter go out, and to whom?', 'You want to hear this week, and more than one name: the trucking company, whoever owns the truck and trailer, and the company that stores the camera video.'],
    ['Who copies the engine data?', 'It should be an outside expert, with both sides told first. The wrong software can wipe the record while reading it.'],
    ['Which driver records will you ask for?', 'The driver’s file is the easy answer. Drug and alcohol tests and reports from past employers are kept separately, so somebody has to ask for them by name.'],
    ['Who will I be talking to in six months?', 'Some firms sign a case and pass it to another firm. That can be fine. You should know before you sign, not after.'],
    ['If we lose, who pays the experts?', 'Truck cases need several. Ask what comes out of your share, and whether the fee goes up if a lawsuit is filed.'],
  ],
  askNote: 'If the truck’s insurer calls you first and asks to record you, you can say no, or not yet. Nearly one in four of the articles we studied brings this up.',

  // chosen by reading them. [the article's id in firm_posts, why it is here]
  readsTitle: 'Worth reading, from the lawyers themselves',
  reads: [
    [1333041, 'What to do when something falls off a truck and the truck is long gone.'],
    [367712, 'Starts with a truck that was cut up and melted down before anyone could look at it.'],
    [751924, 'Why a clean logbook does not settle whether the driver was too tired.'],
    [62633, 'What is in the driver’s file, and the two things people forget to ask for.'],
    [49619, 'The freight broker ruling, and the crash behind it.'],
    [82064, 'What goes missing in the first fourteen days, and how a lawyer keeps it.'],
  ],

  method: 'We collected 854 articles about truck crashes that 472 law firms on LawDB have published, counted what they cover, and read the most useful ones closely. Then we checked each figure on this page against the federal rule, court opinion or report linked beside it. The state rules come from published tables that we compared with each other.',
};
