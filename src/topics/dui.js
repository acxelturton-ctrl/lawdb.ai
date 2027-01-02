// /dui-lawyers. Everything on the page that is about drunk-driving charges is here; the layout is src/render/topic-page.js. The license deadlines are in src/lib/licence-deadlines.js.
// Change a fact only with its source.
import { DUI_ART } from './dui-art.js';

const scotus = (name, path) => [name, `https://www.law.cornell.edu/supremecourt/text/${path}`];

export default {
  slug: 'dui-lawyers',
  name: 'DUI lawyers',
  storyLink: 'How long you have to save your license after a DUI arrest',
  linkText: 'DUI lawyers, and the license deadline in your state',
  parent: ['Criminal defense', '/criminal-defense-lawyers'],
  title: 'DUI Lawyers: Find a Firm, Check Your Deadline | LawDB.ai',
  description: 'After a DUI arrest you may have as little as 7 days to save your license. Find your state’s deadline and law firms that write about DUI.',
  image: '/images/topics/dui.jpg',
  checked: 'January 2, 2027', checkedIso: '2027-01-02',
  lede: 'A DUI arrest usually starts two cases: one in court, and one about your license. The license one can be lost in a week, before anyone has seen a judge. Find your deadline first, then a lawyer.',

  firms: {
    caseType: 'criminal', others: 'criminal defense',
    like: ['%dui%', '%dwi%', '%owi %', '%oui %', '%breath test%', '%breathalyzer%', '%field sobriety%', '%drunk driving%'],
    is: /\b(?:DUI|DWI|OWI|OUI|OVI|DUID|DUII)s?\b|\bdrunk driving\b|\bbreath(?:alyzer| test)|\bfield sobriety\b/i,
    not: /\bhit by\b|injur|\bvictims?\b|\bsue\b|\bsuing\b|wrongful|dram shop|\baccident|\bcrash|\bkill|\bliab|\bcompensation|\bclaim|divorce|custody|scholarship/i,
    subject: 'DUI charges',
    heading: 'Law firms that write about DUI charges',
    note: 'Every firm here takes criminal defense cases and has published its own articles about DUI or DWI charges. We do not rate them. Featured firms pay to be shown first.',
  },

  art: DUI_ART,
  order: ['rules', 'firms', 'list', 'facts', 'ask', 'reads'],
  pointsTitle: 'Eight places a DUI case is won or lost',
  pointsHint: 'Tap a number.',
  points: [
    { x: 80, y: 47, title: 'The lights', text: 'An officer needs a reason to stop you, and the report has to say what it was. Nor can a stop be stretched out: the Supreme Court has said police may not keep you past the time the stop needs unless something new gives them cause.', src: [scotus('Rodriguez v. United States (2015)', '13-9972')] },
    { x: 72, y: 60, title: 'The camera', text: 'The patrol car and the officer may both have been recording. It shows how you drove, stood and spoke, which can be better or worse than the report says. Departments do not keep video forever, so the request should go out in the first days.', src: [] },
    { x: 26.5, y: 57, title: 'The window', text: 'You have to hand over your license and papers. You do not have to say how much you drank. Officers usually do not need to read you your rights for questions at the roadside, so what you say there can generally be used.', src: [scotus('Berkemer v. McCarty (1984)', '468/420')] },
    { x: 48, y: 90, title: 'The white line', text: 'Police are trained on three roadside tests: following a pen with your eyes, walking heel to toe and turning, and standing on one leg. The training manual admits the roadside is rarely ideal. Gravel, traffic, boots, a bad knee and cold all belong in your notes.', src: [['NHTSA, officer training manual', 'https://www.nhtsa.gov/sites/nhtsa.gov/files/2023-03/15911-SFST_Participant_Manual_2023-tag.pdf']] },
    { x: 91.5, y: 41, title: 'The machine at the station', text: 'The handheld tester at the car and the machine at the station are not the same thing, and courts often treat them differently. For the station one, ask for its service record, and whether anyone watched you for the full waiting time before you blew.', src: [] },
    { x: 18.5, y: 31, title: 'The blood draw', text: 'After a drunk-driving arrest police can test your breath without a warrant. Blood is different: they generally need a warrant, your consent or a real emergency. Ask the lawyer to find out which one it was.', src: [scotus('Birchfield v. North Dakota (2016)', '14-1468')] },
    { x: 18, y: 66, title: 'The paper they gave you', text: 'It may be pink or yellow and look like a receipt. In many states it is your temporary license and the only notice you will get that yours is about to be suspended. It has the deadline on it. Photograph both sides tonight.', src: [] },
    { x: 11.6, y: 80, title: 'The engine', text: 'You may not have to be driving. In Arizona, for one, being in “actual physical control” of the car is enough, so sleeping it off behind the wheel can still mean an arrest. Where you sat and where the keys were can decide it.', src: [['A.R.S. § 28-1385', 'https://www.azleg.gov/ars/28/01385.htm']] },
  ],
  aside: { title: 'If you drive for a living', text: 'A first DUI conviction takes away a commercial license for at least a year, even if you were in your own car on your day off. A second is for life. A state may give it back after ten years and a rehabilitation program, but it does not have to. Tell the lawyer about the license in the first minute.', src: ['49 CFR 383.51', 'https://www.ecfr.gov/current/title-49/section-383.51'] },

  rules: {
    kind: 'licence', title: 'How long you have to save your license',
    text: 'In most states the license is suspended by an office, not by the judge, unless you ask for a hearing in time. Pick your state and put in the date.',
    day: 'The date it counts from',
    note: 'We count the day after as day one. Treat the date shown as too late and ask sooner: some offices need the request in their hands by then. The paper you were given wins if it says something different. Drivers under 21, commercial drivers and out-of-state licenses can have other rules.',
  },

  list: {
    title: 'Write this down tonight',
    text: 'You will not remember it in a month, and the officer will have a report. Write “for my lawyer” at the top. Do not text it or post it.',
    items: [
      ['The times', 'Your last drink, the stop, each test, the breath or blood sample. Alcohol keeps rising for a while after the last drink, so the gap between driving and the test can matter.'],
      ['What you had', 'Every drink, its size, and what you ate. Medicines too, with the dose and when you took them.'],
      ['Your body', 'A bad knee, an old back injury, contact lenses, a cold, heartburn, how long you had been awake, what was on your feet.'],
      ['The words', 'What the officer said before each test, as close as you can get it. Above all, what you were told would happen if you said no.'],
      ['The others', 'Who was with you, who served you, and where the receipts are. Somebody else’s camera may have the door you walked out of.'],
    ],
    note: '',
  },

  facts: {
    title: 'What else it can touch',
    items: [
      ['0.05', 'is the limit in Utah. In every other state it is 0.08. You can be charged below the limit too, if the officer says you could not drive safely.', ['IIHS, October 2026', 'https://www.iihs.org/news/detail/utahs-stricter-alcohol-limit-linked-to-lasting-drop-in-alcohol-related-crashes']],
      ['Canada', 'can turn you away at the border for a single drunk-driving conviction. If you go there for work or family, ask about it before you plead.', ['Government of Canada', 'https://www.canada.ca/en/immigration-refugees-citizenship/services/admissibility-enforcement/overcome-criminal-convictions/impaired-driving.html']],
      ['Your work', 'may need to know. Nurses, teachers, pilots and others with a state or federal license can have to report an arrest or a conviction, sometimes within days. Check your board’s own rule.', null],
    ],
  },

  askTitle: 'Five questions for the first call',
  ask: [
    ['Will you handle the license hearing too?', 'Some fees cover only the court case. Ask who sends the request, and ask for a copy once it is sent.'],
    ['Will you question the officer at that hearing?', 'In some states it is a chance to hear the officer under oath months before trial. Not every lawyer uses it.'],
    ['What will you ask the police for this week?', 'You want to hear video, the breath machine’s records and the dispatch log.'],
    ['What does the fee not include?', 'Trial, experts and the license hearing are the usual extras. Get the answer in writing.'],
    ['What happens if I plead guilty next week?', 'It can be the quick way out and the costly one. Ask what it does to your license, insurance, job and record before you decide.'],
  ],
  askNote: 'If you cannot pay for a lawyer, ask the court for a public defender at your first appearance. Public defenders often do not handle the license hearing, so you may have to send that request yourself.',

  readsTitle: 'Worth reading, from the lawyers themselves',
  reads: [
    [1511257, 'You said no to the breath test, then changed your mind. Does the yes count?'],
    [49810, 'How the number can be higher at the station than it was behind the wheel.'],
    [1084718, 'Arrested while traveling: which state takes your license.'],
    [88758, 'Parked, asleep and still arrested.'],
    [612346, 'What a court can do when the body camera video is gone.'],
    [70993, 'What a charge does to a commercial license.'],
  ],

  method: 'We collected 685 articles about drunk driving that 461 law firms on LawDB have published, counted what they cover, and read the most useful ones closely. Each deadline was then checked on an official page: 34 states so far. For the rest we say that we have not confirmed it. Advice without a link is what those lawyers commonly tell people, in our words.',
};
