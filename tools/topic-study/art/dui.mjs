// The drawing at the top of /dui-lawyers, made for LawDB (no photo, no stock art): a traffic stop at night. Writes src/topics/dui-art.js.
import fs from 'node:fs';
const rnd = (() => { let s = 23; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const n = (v) => Math.round(v * 10) / 10;
const wheel = (x, y = 496, r = 33) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#0b0b0c"/><circle r="${n(r * .64)}" fill="url(#du-rim)"/>${Array.from({ length: 5 }, (_, i) => `<path d="M0 0L${n(Math.cos(i * 1.257 - 1.57) * r * .58)} ${n(Math.sin(i * 1.257 - 1.57) * r * .58)}" stroke="#4c4e53" stroke-width="6"/>`).join('')}<circle r="${n(r * .16)}" fill="#c8c9cc"/></g>`;
// a sedan from the side, nose to the right; x is the tail
const body = (x, fill) => `<g transform="translate(${x} 0)"><ellipse cx="190" cy="524" rx="206" ry="13" fill="#000" opacity=".55"/><path d="M6 486Q0 440 14 420Q22 408 66 402L122 356Q134 346 156 345H232Q252 345 268 356L322 401Q368 408 378 426Q386 444 384 486Q384 494 374 494H16Q6 494 6 486z" fill="url(#${fill})"/>
<path d="M88 401L134 362Q140 357 152 357H186V401zM196 357H230Q244 357 254 365L298 401H196z" fill="url(#du-glass)"/><path d="M190 401V488M84 404Q78 440 92 488M304 404Q306 450 296 488" stroke="#000" stroke-opacity=".35" stroke-width="2" fill="none"/><path d="M12 440H384" stroke="#fff" stroke-opacity=".16" stroke-width="3"/><path d="M156 420h22M268 420h22" stroke="#000" stroke-opacity=".45" stroke-width="5" stroke-linecap="round"/></g>`;
const city = Array.from({ length: 34 }, (_, i) => { const x = i * 36 - 6, h = 30 + rnd() * 78, w = 30 + rnd() * 12; let s = `<path d="M${n(x)} ${n(372 - h)}h${n(w)}v${n(h)}h${n(-w)}z" fill="#15181f"/>`; for (let k = 0; k < 9; k++) if (rnd() > .52) s += `<path d="M${n(x + 5 + (k % 3) * 9)} ${n(372 - h + 9 + Math.floor(k / 3) * 14)}h5v6h-5z" fill="#e8c173" opacity="${n(.25 + rnd() * .5)}"/>`; return s; }).join('');
const stars = Array.from({ length: 80 }, () => `<circle cx="${n(rnd() * 1200)}" cy="${n(rnd() * 220)}" r="${n(.6 + rnd() * 1.1)}" opacity="${n(.2 + rnd() * .6)}"/>`).join('');
const svg = `<svg viewBox="0 0 1200 620" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Drawing of a traffic stop at night: a patrol car with its lights on, stopped behind another car">
<defs>
<linearGradient id="du-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0c0f16"/><stop offset=".4" stop-color="#1b2130"/><stop offset=".62" stop-color="#3b3a44"/></linearGradient>
<linearGradient id="du-road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2b2e"/><stop offset="1" stop-color="#121214"/></linearGradient>
<linearGradient id="du-cop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fafafa"/><stop offset=".45" stop-color="#d5d7da"/><stop offset=".46" stop-color="#23262c"/><stop offset="1" stop-color="#101216"/></linearGradient>
<linearGradient id="du-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eccb86"/><stop offset=".5" stop-color="#c9a050"/><stop offset="1" stop-color="#6f5322"/></linearGradient>
<linearGradient id="du-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4d5866"/><stop offset=".6" stop-color="#1b2028"/><stop offset="1" stop-color="#0f1217"/></linearGradient>
<radialGradient id="du-rim"><stop offset="0" stop-color="#e3e4e6"/><stop offset="1" stop-color="#84878d"/></radialGradient>
<radialGradient id="du-red"><stop offset="0" stop-color="#ff5140" stop-opacity=".75"/><stop offset="1" stop-color="#ff5140" stop-opacity="0"/></radialGradient>
<radialGradient id="du-blue"><stop offset="0" stop-color="#4b83ff" stop-opacity=".8"/><stop offset="1" stop-color="#4b83ff" stop-opacity="0"/></radialGradient>
<radialGradient id="du-lamp"><stop offset="0" stop-color="#ffe6ad" stop-opacity=".8"/><stop offset="1" stop-color="#ffe6ad" stop-opacity="0"/></radialGradient>
<linearGradient id="du-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff0c6" stop-opacity=".6"/><stop offset="1" stop-color="#fff0c6" stop-opacity="0"/></linearGradient>
</defs>
<g transform="translate(1200 0) scale(-1 1)"><rect width="1200" height="620" fill="url(#du-sky)"/><g fill="#fff">${stars}</g>${city}
<!-- station and hospital -->
<g><path d="M70 268h210v110H70z" fill="#23272f"/><path d="M70 268h210v10H70z" fill="#3a404b"/><path d="M92 296h166v26H92z" fill="#e9e5d9"/><text transform="translate(175 316) scale(-1 1)" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="20" letter-spacing="5" fill="#1d2330">POLICE</text><g fill="#f0cd85"><path d="M92 336h24v28H92zM126 336h24v28h-24zM200 336h24v28h-24zM234 336h24v28h-24z"/></g><path d="M160 332h30v46h-30z" fill="#fff3cf"/></g>
<g><path d="M950 190h196v188H950z" fill="#2b303a"/><path d="M950 190h196v9H950z" fill="#454c59"/><path d="M1022 210h52v52h-52z" fill="#f4f1e8"/><path d="M1036 220v32M1060 220v32M1036 236h24" stroke="#a3271f" stroke-width="7"/><g fill="#f0cd85" opacity=".9">${Array.from({ length: 18 }, (_, i) => `<path d="M${964 + (i % 6) * 30} ${276 + Math.floor(i / 6) * 32}h18v18h-18z" opacity="${n(.35 + rnd() * .65)}"/>`).join('')}</g></g>
<path d="M0 372h1200v62H0z" fill="#14160f"/><path d="M0 384Q300 366 620 380T1200 374V440H0z" fill="#1d2017"/>
<rect y="428" width="1200" height="192" fill="url(#du-road)"/><path d="M0 436h1200" stroke="#6c6a63" stroke-width="5"/>
<!-- street lamp -->
<circle cx="604" cy="150" r="150" fill="url(#du-lamp)" opacity=".55"/><path d="M566 160L470 520H760L640 160z" fill="#ffe6ad" opacity=".07"/><path d="M660 434V150Q660 132 640 132H606" fill="none" stroke="#4a4d55" stroke-width="7"/><path d="M574 130h40v10h-40z" fill="#fff0c6"/>
<path d="M0 556h1200" stroke="#f3efe4" stroke-width="9"/><path d="${Array.from({ length: 8 }, (_, i) => `M${30 + i * 160} 604h86l8 12h-94z`).join('')}" fill="#e7c778" opacity=".7"/>
<!-- the two cars -->
<path d="M444 430L760 400V520L444 462z" fill="url(#du-beam)" opacity=".7"/><path d="M1052 428L1200 404V520L1052 458z" fill="url(#du-beam)"/>
${body(62, 'du-cop')}<circle cx="212" cy="330" r="170" fill="url(#du-red)"/><circle cx="276" cy="330" r="170" fill="url(#du-blue)"/><path d="M196 334h96v12h-96z" fill="#16181c"/><path d="M196 326h46v15h-46z" fill="#ff5140"/><path d="M246 326h46v15h-46z" fill="#4b83ff"/><path d="M204 329h30M254 329h30" stroke="#fff" stroke-width="3" opacity=".8"/><text transform="translate(262 474) scale(-1 1)" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="21" letter-spacing="5" fill="#f4f1e8">POLICE</text>${wheel(146)}${wheel(370)}<path d="M430 424q14 4 14 20l-14-2z" fill="#fff3cf"/><circle cx="330" cy="366" r="6" fill="#0b0b0c"/><circle cx="330" cy="366" r="2.5" fill="#e05a4a"/>
${body(672, 'du-gold')}${wheel(756)}${wheel(980)}<path d="M1040 424q14 4 14 20l-14-2z" fill="#fff3cf"/><path d="M676 426h14v24h-12z" fill="#e0382b"/><circle cx="676" cy="438" r="64" fill="url(#du-red)" opacity=".7"/>
<path d="M948 384l34-6 6 20-34 5z" fill="#fffdf6"/><path d="M955 388l20-3M957 394l22-3" stroke="#b9b3a3" stroke-width="2"/><circle cx="904" cy="377" r="12" fill="#0d1015"/><path d="M884 401q2-15 20-15t20 15z" fill="#0d1015"/>
<ellipse cx="260" cy="560" rx="270" ry="26" fill="#4b83ff" opacity=".1"/><ellipse cx="700" cy="560" rx="200" ry="22" fill="#ff5140" opacity=".08"/></g></svg>`;
fs.writeFileSync(new URL('../../../src/topics/dui-art.js', import.meta.url), `// Made by tools/topic-study/art/dui.mjs. Do not edit by hand.\nexport const DUI_ART = ${JSON.stringify(svg.replace(/<!--.*?-->/g, '').replace(/\n\s*/g, ''))};\n`);
