// The drawing at the top of /car-accident-lawyers, made for LawDB (no photo, no stock art): an intersection from above, just after a crash. Writes src/topics/car-art.js.
import fs from 'node:fs';
const rnd = (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const n = (v) => Math.round(v * 10) / 10;
// a car from above, 104 long and 46 wide, nose to the right
const car = (x, y, a, c, { lights = true, hit = '' } = {}) => `<g transform="translate(${x} ${y}) rotate(${a})"><path d="M-50-15q-4 0-4 8v22q0 8 4 8h96q12 0 12-12V3q0-12-12-12z" transform="translate(6 10)" fill="#000" opacity=".35"/>${lights ? '<path d="M50-15L190-50V0L50-6zM50 15L190 50V0L50 6z" fill="url(#cr-beam)"/>' : ''}
<path d="M-44-23H34q20 2 20 16V7q0 14-20 16H-44q-10 0-10-12v-22q0-12 10-12z" fill="url(#cr-${c})"/><path d="M12-18q14 3 14 18T12 18L2 14V-14zM-32-17q-7 3-7 17t7 17l9-4v-26z" fill="#1c2026"/><path d="M-20-19H0l-4 4h-13zM-20 19H0l-4-4h-13z" fill="#2b3038"/><path d="M-22-13H1V13H-22z" fill="#fff" opacity=".14"/><path d="M48-17q5 2 5 7l-6-1zM48 17q5-2 5-7l-6 1z" fill="#fff3cf"/><path d="M-54-15v8M-54 15V7" stroke="#d2382b" stroke-width="4"/>${hit}</g>`;
const tree = (x, y, r) => `<circle cx="${x + 9}" cy="${y + 12}" r="${r}" fill="#000" opacity=".28"/><circle cx="${x}" cy="${y}" r="${r}" fill="#4c513f"/><circle cx="${x - r * .25}" cy="${y - r * .25}" r="${n(r * .68)}" fill="#5f654d"/><circle cx="${x - r * .35}" cy="${y - r * .38}" r="${n(r * .34)}" fill="#777c60"/>`;
const roof = (x, y, w, h, a, b) => `<path d="M${x + 14} ${y + 18}h${w}v${h}h${-w}z" fill="#000" opacity=".32"/><path d="M${x} ${y}h${w}v${h / 2}h${-w}z" fill="${a}"/><path d="M${x} ${y + h / 2}h${w}v${h / 2}h${-w}z" fill="${b}"/><path d="M${x} ${y + h / 2}h${w}" stroke="#fff" stroke-opacity=".25" stroke-width="2"/>`;
const person = (x, y, c) => `<ellipse cx="${x + 5}" cy="${y + 7}" rx="11" ry="7" fill="#000" opacity=".35"/><ellipse cx="${x}" cy="${y}" rx="11" ry="7" fill="${c}"/><circle cx="${x}" cy="${y}" r="5" fill="#3a2c22"/>`;
const zebra = (x, y, w, h, across) => Array.from({ length: 8 }, (_, i) => (across ? `<path d="M${x + 6 + i * (w / 8)} ${y}h${w / 16}v${h}h${-w / 16}z"/>` : `<path d="M${x} ${y + 6 + i * (h / 8)}h${w}v${h / 16}h${-w}z"/>`)).join('');
const glass = Array.from({ length: 46 }, () => { const a = rnd() * 6.28, d = 20 + rnd() * 92; return `<path d="M${n(640 + Math.cos(a) * d)} ${n(312 + Math.sin(a) * d * .7)}l${n(3 + rnd() * 4)} 2l-3 3z" opacity="${n(.4 + rnd() * .6)}"/>`; }).join('');
const svg = `<svg viewBox="0 0 1200 620" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Drawing of an intersection seen from above just after two cars have collided">
<defs>
<linearGradient id="cr-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffe9b0" stop-opacity=".55"/><stop offset="1" stop-color="#ffe9b0" stop-opacity="0"/></linearGradient>
<linearGradient id="cr-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0cd85"/><stop offset=".5" stop-color="#c9a050"/><stop offset="1" stop-color="#8f6d2d"/></linearGradient>
<linearGradient id="cr-white" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfaf6"/><stop offset=".5" stop-color="#dedad0"/><stop offset="1" stop-color="#a8a398"/></linearGradient>
<linearGradient id="cr-grey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8d9299"/><stop offset=".5" stop-color="#63686f"/><stop offset="1" stop-color="#44484e"/></linearGradient>
<radialGradient id="cr-lamp"><stop offset="0" stop-color="#ffe2a3" stop-opacity=".55"/><stop offset="1" stop-color="#ffe2a3" stop-opacity="0"/></radialGradient>
<linearGradient id="cr-sun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3c67c" stop-opacity=".26"/><stop offset=".55" stop-color="#f3c67c" stop-opacity="0"/><stop offset="1" stop-color="#10131a" stop-opacity=".45"/></linearGradient>
</defs>
<rect width="1200" height="620" fill="#3d4034"/>
<path d="M0 196h508V0h264v196h428v228H772v196H508V424H0z" fill="#8b877c"/><path d="M0 214h526V0h228v214h446v192H754v214H526V406H0z" fill="#2c2c2e"/>
<g fill="#e9e5d9" opacity=".82">${zebra(484, 218, 30, 184, false)}${zebra(766, 218, 30, 184, false)}${zebra(530, 172, 220, 30, true)}${zebra(530, 418, 220, 30, true)}</g>
<path d="M0 310h470M810 310h390" stroke="#e7c778" stroke-width="4"/><path d="M640 0v160M640 460v160" stroke="#e7c778" stroke-width="4"/><path d="M0 262h470M0 358h470M810 262h390M810 358h390" stroke="#e9e5d9" stroke-width="3" stroke-dasharray="30 26" opacity=".6"/><path d="M474 312v92M806 216v92M642 456h108M530 164h108" stroke="#e9e5d9" stroke-width="7" opacity=".85"/>
<!-- gas station -->
<path d="M832 20h340v164H832z" fill="#55534d"/><path d="M890 64h220v74H890z" fill="#000" opacity=".35" transform="translate(12 16)"/><path d="M890 64h220v74H890z" fill="#efece3"/><path d="M890 64h220v12H890zM890 126h220v12H890z" fill="#c9a050"/><circle cx="1000" cy="101" r="120" fill="url(#cr-lamp)"/><g fill="#2b2b2b"><path d="M868 92h12v24h-12zM1120 92h12v24h-12z"/></g><path d="M884 138l-17 13 10 5z" fill="#1b1b1b"/><circle cx="868" cy="152" r="7" fill="#1b1b1b"/><circle cx="866" cy="153" r="3" fill="#e05a4a"/>
<!-- houses -->
${roof(56, 470, 150, 104, '#8d7b66', '#6b5b4a')}${roof(276, 486, 134, 92, '#a19a8d', '#7c766b')}<path d="M118 452h28v18h-28zM330 468h26v18h-26z" fill="#c9c3b5"/><circle cx="344" cy="470" r="52" fill="url(#cr-lamp)"/><path d="M132 424v28M343 424v44" stroke="#a7a294" stroke-width="12"/>
${roof(60, 34, 190, 110, '#6d7077', '#54575d')}${roof(312, 30, 140, 120, '#97714b', '#74553a')}
<!-- bus stop -->
<path d="M846 452h126v40H846z" fill="#000" opacity=".3" transform="translate(10 12)"/><path d="M846 452h126v40H846z" fill="#cfd6da" opacity=".85"/><path d="M846 452h126M846 492h126" stroke="#54595e" stroke-width="4"/>${person(884, 438, '#c9a050')}${person(926, 441, '#dcd8ce')}
${roof(1020, 470, 150, 120, '#7f8288', '#5f6268')}
${tree(30, 166, 22)}${tree(276, 170, 19)}${tree(474, 60, 24)}${tree(470, 150, 17)}${tree(234, 590, 24)}${tree(446, 500, 23)}${tree(462, 588, 18)}${tree(28, 446, 18)}${tree(806, 560, 26)}${tree(848, 596, 19)}${tree(1184, 440, 20)}${tree(800, 40, 17)}
<!-- the skid, the cars, the glass -->
<g fill="none" stroke="#0e0e0f" stroke-width="9" stroke-linecap="round" opacity=".8"><path d="M250 340Q450 342 560 318M252 374Q460 378 574 350"/></g><g fill="none" stroke="#0e0e0f" stroke-width="7" stroke-linecap="round" opacity=".5"><path d="M678 540Q684 430 690 372M716 540Q720 440 722 384"/></g>
${car(604, 322, -13, 'gold', { hit: '<path d="M54-16l-16 5 6 7-12 6 10 6-7 8 19 2z" fill="#3a2f1b"/><path d="M36-20l-6 8M34 18l-9-6" stroke="#6b5222" stroke-width="3"/>' })}
${car(704, 300, -74, 'white', { hit: '<path d="M-20-24l6 11 8-7 7 9 10-10-3-4z" fill="#45433e"/><path d="M-10-10L2 2" stroke="#8d887c" stroke-width="3"/>' })}
<g fill="#eef3f5">${glass}</g><ellipse cx="636" cy="352" rx="42" ry="14" fill="#3f6b66" opacity=".35"/>
${car(366, 376, 0, 'grey')}${car(930, 244, 180, 'white')}${car(1076, 246, 180, 'grey')}${car(582, 84, 90, 'grey')}
<!-- signals -->
<g stroke="#17181a" stroke-width="5"><path d="M510 200h70M770 420h-70M510 420v-70M770 200v70"/></g>${[[574, 200], [706, 420], [510, 356], [770, 264]].map(([x, y], i) => `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" rx="3" fill="#17181a"/><circle cx="${x}" cy="${y}" r="4" fill="${i < 2 ? '#e05a4a' : '#7fc07a'}"/>`).join('')}
<rect width="1200" height="620" fill="url(#cr-sun)"/></svg>`;
fs.writeFileSync(new URL('../../../src/topics/car-art.js', import.meta.url), `// Made by tools/topic-study/art/car.mjs. Do not edit by hand.\nexport const CAR_ART = ${JSON.stringify(svg.replace(/<!--.*?-->/g, '').replace(/\n\s*/g, ''))};\n`);
