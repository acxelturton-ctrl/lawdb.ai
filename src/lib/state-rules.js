// Two rules that differ by state and decide a lot in an injury claim from a crash: how long there is to file a lawsuit, and what happens when the injured person was partly to
// blame. Shown on the topic pages (src/topics). Checked 2 January 2027: the years against three published tables, the blame rules against the survey by Matthiesen, Wickert & Lehrer, both against what firms in the
// state say in their own articles, and, for Missouri (reported both ways online), the Revisor of Statutes. Recent changes included: Florida (2 years and the more-than-half rule,
// 24 March 2023), Louisiana (2 years from 1 July 2024; the 51 percent rule from 1 January 2026). The years are for a crash with a motor vehicle where that differs (Colorado, Kentucky).
// state: [years to file, the statute, the blame rule, a note]
// blame: none = any blame can end the claim; pure = paid less your share, always; half = nothing at 50 percent or more; over = nothing above 50 percent; slight = South Dakota's own rule
export const STATE_RULES = {
  AL: [2, 'Ala. Code § 6-2-38', 'none'], AK: [2, 'Alaska Stat. § 09.10.070', 'pure'], AZ: [2, 'A.R.S. § 12-542', 'pure'], AR: [3, 'Ark. Code § 16-56-105', 'half'],
  CA: [2, 'Cal. Code Civ. Proc. § 335.1', 'pure'], CO: [3, 'C.R.S. § 13-80-101', 'half', 'Three years is for crashes with a motor vehicle. Most other injury claims have two.'],
  CT: [2, 'Conn. Gen. Stat. § 52-584', 'over'], DE: [2, '10 Del. C. § 8119', 'over'],
  DC: [3, 'D.C. Code § 12-301', 'none', 'People hit while walking or cycling are treated more gently: they can still be paid unless they were more than half to blame.'],
  FL: [2, 'Fla. Stat. § 95.11', 'over', 'For crashes after March 24, 2023. Older ones had four years.'], GA: [2, 'O.C.G.A. § 9-3-33', 'half'], HI: [2, 'Haw. Rev. Stat. § 657-7', 'over'],
  ID: [2, 'Idaho Code § 5-219', 'half'], IL: [2, '735 ILCS 5/13-202', 'over'], IN: [2, 'Ind. Code § 34-11-2-4', 'over'], IA: [2, 'Iowa Code § 614.1(2)', 'over'],
  KS: [2, 'K.S.A. § 60-513', 'half'], KY: [2, 'KRS 304.39-230', 'pure', 'Two years is for crashes with a motor vehicle, and can run from your last no-fault payment. Most other injury claims have one.'],
  LA: [2, 'La. Civ. Code art. 3493.1', 'over', 'Two years for injuries on or after July 1, 2024. The more-than-half rule is for crashes from January 1, 2026; before that you were paid less your share, whatever it was.'],
  ME: [6, '14 M.R.S. § 752', 'half'], MD: [3, 'Md. Code, Cts. & Jud. Proc. § 5-101', 'none'], MA: [3, 'M.G.L. ch. 260, § 2A', 'over'],
  MI: [3, 'MCL 600.5805', 'over', 'Above half, it is the payment for pain and suffering that is lost. Michigan also has its own no-fault insurance rules.'],
  MN: [6, 'Minn. Stat. § 541.05', 'over'], MS: [3, 'Miss. Code § 15-1-49', 'pure'], MO: [5, 'RSMo § 516.120', 'pure', 'You may read that Missouri cut this to two years. That was a 2026 bill, and the statute still says five.'],
  MT: [3, 'Mont. Code § 27-2-204', 'over'], NE: [4, 'Neb. Rev. Stat. § 25-207', 'half'], NV: [2, 'NRS 11.190(4)(e)', 'over'], NH: [3, 'RSA 508:4', 'over'],
  NJ: [2, 'N.J.S.A. 2A:14-2', 'over'], NM: [3, 'NMSA § 37-1-8', 'pure'], NY: [3, 'CPLR § 214', 'pure'], NC: [3, 'N.C. Gen. Stat. § 1-52', 'none'], ND: [6, 'N.D.C.C. § 28-01-16', 'half'],
  OH: [2, 'Ohio Rev. Code § 2305.10', 'over'], OK: [2, '12 O.S. § 95', 'over'], OR: [2, 'ORS 12.110', 'over'], PA: [2, '42 Pa.C.S. § 5524', 'over'], RI: [3, 'R.I. Gen. Laws § 9-1-14', 'pure'],
  SC: [3, 'S.C. Code § 15-3-530', 'over'], SD: [3, 'SDCL § 15-2-14', 'slight'], TN: [1, 'Tenn. Code § 28-3-104', 'half'], TX: [2, 'Tex. Civ. Prac. & Rem. Code § 16.003', 'over'],
  UT: [4, 'Utah Code § 78B-2-307', 'half'], VT: [3, '12 V.S.A. § 512', 'over'], VA: [2, 'Va. Code § 8.01-243', 'none'], WA: [3, 'RCW 4.16.080', 'pure'], WV: [2, 'W. Va. Code § 55-2-12', 'over'],
  WI: [3, 'Wis. Stat. § 893.54', 'over'], WY: [4, 'Wyo. Stat. § 1-3-105', 'over'],
};
// what the rule means, and what it does to $100,000 of harm when the person was 20 percent to blame
export const BLAME = {
  none: ['Being even a little to blame can mean you are paid nothing.', '$0'],
  pure: ['You are paid less your share of the blame, even if most of it was yours.', '$80,000'],
  half: ['You are paid less your share of the blame, and nothing if you were half or more to blame.', '$80,000'],
  over: ['You are paid less your share of the blame, and nothing if more than half of it was yours.', '$80,000'],
  slight: ['You are paid only if your part was slight next to the other side’s, and then less your share.', 'maybe nothing'],
};
