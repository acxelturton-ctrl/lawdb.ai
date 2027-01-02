// /car-accident-lawyers. Everything on the page that is about car crashes is here; the layout is src/render/topic-page.js. Change a fact only with its source.
import { CAR_ART } from './car-art.js';

export default {
  slug: 'car-accident-lawyers',
  name: 'Car accident lawyers',
  storyLink: 'What is left of a settlement, and what not to sign',
  linkText: 'Car accident lawyers, and what a settlement leaves you',
  parent: ['Personal injury', '/personal-injury-lawyers'],
  title: 'Car Accident Lawyers: Find a Firm by State | LawDB.ai',
  description: 'Find a law firm in your state that writes about car accidents. Work out what a settlement leaves you, and see what not to sign.',
  image: '/images/topics/car-accident.jpg',
  checked: 'January 2, 2027', checkedIso: '2027-01-02',
  lede: 'The first offer usually comes before you know how hurt you are. Here is what to gather while it still exists, what an offer really leaves in your hand, and the law firms near you that write about these cases.',

  firms: {
    caseType: 'injury', others: 'injury',
    like: ['%car accident%', '%car crash%', '%car wreck%', '%auto accident%', '%rear-end%', '%rear end%', '%uninsured%', '%underinsured%', '%diminished value%'],
    is: /\b(?:car|auto|automobile) (?:accident|crash|wreck|collision)(?:s|es)?\b|\brear[- ]end(?:ed|er)?\b|\b(?:un|under)insured (?:motorist|driver)s?\b|\bdiminished value\b/i,
    not: /\btruck|18[- ]wheeler|\bsemi\b|tractor[- ]trailer|motorcycl|bicycl|pedestrian|\buber\b|\blyft\b|rideshare|\bboat|\bscooter|scholarship/i,
    subject: 'car accidents',
    heading: 'Law firms that write about car accidents',
    note: 'Every firm here takes injury cases and has published its own articles about car accidents. We do not rate them. Featured firms pay to be shown first.',
  },

  art: CAR_ART,
  order: ['offer', 'firms', 'list', 'facts', 'rules', 'ask', 'reads'],
  pointsTitle: 'Eight witnesses to one crash',
  pointsHint: 'Tap a number.',
  points: [
    { x: 46, y: 56, title: 'The cars, where they stopped', text: 'If it is safe, photograph them before they move: one wide picture from each corner, then the damage up close. Where a car came to rest shows speed and direction better than anyone’s memory. If you have to clear the road, take the wide pictures first.', src: [] },
    { x: 21, y: 54.5, title: 'The marks on the road', text: 'Skid marks show who braked and where. Broken glass shows where the cars met. Traffic and rain take both away, often the same day. Put a shoe or a key in the picture so the size can be worked out later.', src: [] },
    { x: 72.3, y: 24.5, title: 'The gas station camera', text: 'Shops record over their video, sometimes within days. Go back or call the same day, ask for the manager, and give the exact time. They may not hand it to you, but ask them to save it, and write down who you spoke to.', src: [] },
    { x: 27.5, y: 80, title: 'The front door', text: 'A doorbell camera may have caught the crash, or only the sound of it. The sound helps too: it can show whether anyone braked. A note through the door with your number and the time is enough.', src: [] },
    { x: 75.6, y: 73, title: 'The people at the bus stop', text: 'They will be gone in ten minutes. Get a name and a number, even if an officer is coming. The police report does not always list everyone who saw it, and a stranger with nothing to gain is hard to argue with.', src: [] },
    { x: 60.5, y: 43, title: 'The other driver', text: 'Photograph the license, the plate and the insurance card. Then look for a logo, a uniform, a delivery bag or a ride-share light. If the driver was working, an employer’s insurance may pay too, and it is usually far larger.', src: [] },
    { x: 55.5, y: 62.5, title: 'The car’s own memory', text: 'Most newer cars keep the last seconds before a crash: speed, brakes, seat belt. By federal law that data belongs to the car’s owner or lessee. If your car is written off, the insurer may send it to be sold or crushed, so say in writing that you want it kept until the data is copied.', src: [['49 CFR Part 563', 'https://www.ecfr.gov/current/title-49/subtitle-B/chapter-V/part-563'], ['Driver Privacy Act, Senate report', 'https://www.govinfo.gov/content/pkg/CRPT-114srpt147/html/CRPT-114srpt147.htm']] },
    { x: 33.5, y: 60, title: 'The car behind', text: 'The driver behind had the best view of anybody, and maybe a dashcam. People stop, see that you are all right, and drive off. Ask them to keep the clip and send it to you before you both leave.', src: [] },
  ],
  aside: { title: 'The child seat', text: 'The federal safety agency says to replace a child’s car seat after a moderate or severe crash. Keep the receipt for the new one and add it to the claim.', src: ['NHTSA, car seats', 'https://www.nhtsa.gov/equipment/car-seats-and-booster-seats'] },

  offer: {
    title: 'What would an offer leave you?',
    text: 'An offer is not what you take home. The lawyer, the costs of the case and anyone who paid your doctors come first. Put in your own numbers.',
    start: { offer: 30000, fee: 33.3, costs: 1500, bills: 9000 },
    note: 'This is arithmetic, not a prediction. Read your own fee agreement: some take the fee before the costs come out, some after, and many go up if a lawsuit is filed.',
    tip: ['The line people forget', 'Money paid by your health insurer, Medicare, Medicaid or a hospital may have to be paid back out of the settlement. Ask for that figure in writing before you say yes, and ask whether it can be lowered. Whatever comes off it is yours. Fewer than one in ten of the articles we studied mention it.'],
  },

  list: {
    title: 'Four things you will be asked to agree to',
    text: 'They come in roughly this order. Only the last one should end anything.',
    items: [
      ['“Can we record a quick statement?”', 'If it is the other driver’s insurer, you can usually say no, or not yet. Your own insurer is different: most policies say you have to cooperate. You can still ask to do it later, once you have slept and seen a doctor.'],
      ['“Sign this so we can get your medical records.”', 'Read how far back it goes. Some forms open your whole history, and an old back problem becomes the reason not to pay. You can send the records of this injury yourself.'],
      ['“This check is just for the car.”', 'Then the paper should say so. Look for the words “bodily injury” or “all claims.” If either is there, it is not just for the car.'],
      ['“This is our final offer.”', 'Signing the release ends the claim, even if you need surgery next year. That is why lawyers like to wait until a doctor says you are as well as you are going to get.'],
    ],
    note: '',
  },

  facts: {
    title: 'Three things people learn too late',
    items: [
      ['1 in 3', 'drivers had no insurance or too little of it in 2023. Look for “uninsured motorist” on your own policy today. It is the part that pays when theirs does not.', ['Insurance Research Council', 'https://www.insurance-research.org/news-releases/2025-02']],
      ['14 days', 'is how long you have to see a doctor in Florida before your own no-fault medical cover is lost. Feeling fine on day one does not stop the clock.', ['Fla. Stat. § 627.736', 'https://www.flsenate.gov/Laws/Statutes/2026/627.736']],
      ['Usually no tax', 'is owed on money paid for a physical injury. Interest and punitive damages are usually taxed, so how the agreement splits the money matters.', ['IRS Publication 4345', 'https://www.irs.gov/pub/irs-pdf/p4345.pdf']],
    ],
  },

  rules: { kind: 'injury', title: 'Two rules that change at the state line', text: 'How long you have to sue, and what happens if part of the crash was your fault.', note: 'These are the usual rules for an injured adult. A claim against a city, county or state can have a much shorter deadline, sometimes months, and a death claim can have its own. Ask a lawyer in your state to confirm yours.' },

  askTitle: 'Five questions for the first call',
  ask: [
    ['Do I need you for this one?', 'For a dent and a sore neck that healed in a week, an honest lawyer may say no. How they answer tells you a lot.'],
    ['Is your fee worked out before or after the costs?', 'On a small settlement it can be hundreds of dollars. Ask to see the line in the agreement.'],
    ['Who deals with the hospital and my health insurer?', 'Getting those bills lowered can be worth as much as a better offer. Ask whether they do it, and whether they charge for it.'],
    ['How much insurance is there?', 'The other driver’s limit, an employer’s, and your own. It often decides the case more than the injury does.'],
    ['Who will call me back?', 'Ask for the name of the person who will have your file, and how often you will hear from them when nothing is happening.'],
  ],
  askNote: 'Most injury lawyers do not charge for a first call and are paid out of the settlement. Ask, so you know before you start.',

  readsTitle: 'Worth reading, from the lawyers themselves',
  reads: [
    [64424, 'Why to give the hospital your health insurance card, even when the crash was not your fault.'],
    [69290, 'The insurer says your car is a total loss and names a price. How to check it.'],
    [99259, 'You were only a passenger. Who do you claim from?'],
    [163844, 'How to see a doctor when you have no health insurance.'],
    [1381371, 'Who pays for the rental car, and why you may have to pay first.'],
    [331167, 'Which parts of a settlement are taxed, and which are not.'],
  ],

  method: 'We collected 688 articles about car accidents, one from each of 688 law firms on LawDB in 49 states, counted what they cover, and read the most useful ones closely. Each figure on this page was checked against the law, agency or report linked beside it. Advice without a link is what those lawyers commonly tell people, in our words. The state rules come from published tables that we compared with each other.',
};
