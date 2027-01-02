// The drawing at the top of /truck-accident-lawyers, made for LawDB (no photo, no stock art). Writes src/topics/truck-art.js.
import fs from 'node:fs';
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const n = (v) => Math.round(v * 10) / 10;
const wheel = (x, y = 470, r = 42) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#121212"/><circle r="${r - 3}" fill="none" stroke="#2c2c2c" stroke-width="2"/><circle r="${r * .6}" fill="url(#tk-rim)"/><circle r="${r * .6}" fill="none" stroke="#6d6a63" stroke-width="1.5"/><circle r="${r * .24}" fill="#4a4843"/><circle r="${r * .13}" fill="#b9b4a6"/>${Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5; return `<circle cx="${n(Math.cos(a) * r * .42)}" cy="${n(Math.sin(a) * r * .42)}" r="2.3" fill="#3b3934"/>`; }).join('')}</g>`;
const ridge = (y, amp, step, seed) => { let p = `M0 ${y}`; for (let x = 0; x <= 1200; x += step) p += ` L${x} ${n(y - amp * (.35 + .65 * Math.abs(Math.sin(x / 170 + seed) * Math.cos(x / 410 + seed * 2))) - rnd() * amp * .12)}`; return p + ' L1200 520 L0 520Z'; };
const trees = Array.from({ length: 70 }, () => { const x = rnd() * 1200, h = 9 + rnd() * 20; return `M${n(x)} 424l${n(h * .3)} 0l${n(-h * .3)} ${n(-h)}l${n(-h * .3)} ${n(h)}z`; }).join('');
const ribs = Array.from({ length: 27 }, (_, i) => `M${88 + i * 25} 182V392`).join('');
const rivets = Array.from({ length: 46 }, (_, i) => `<circle cx="${80 + i * 15}" cy="399" r="1.3"/>`).join('');
const conspic = Array.from({ length: 12 }, (_, i) => `<path d="M${78 + i * 58} 404h26v6h-26z" fill="#b3261e"/><path d="M${104 + i * 58} 404h22v6h-22z" fill="#f1ede2"/>`).join('');
const svg = `<svg viewBox="0 0 1200 620" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Drawing of a tractor-trailer on a highway at dusk">
<defs>
<linearGradient id="tk-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d2026"/><stop offset=".2" stop-color="#35343a"/><stop offset=".38" stop-color="#6d5547"/><stop offset=".52" stop-color="#b98450"/><stop offset=".63" stop-color="#eec27c"/><stop offset=".7" stop-color="#f8dca6"/></linearGradient>
<radialGradient id="tk-sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff3d2"/><stop offset=".16" stop-color="#ffe2a3" stop-opacity=".95"/><stop offset=".45" stop-color="#f0b765" stop-opacity=".38"/><stop offset="1" stop-color="#f0b765" stop-opacity="0"/></radialGradient>
<linearGradient id="tk-road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b3835"/><stop offset=".3" stop-color="#2b2a29"/><stop offset="1" stop-color="#191919"/></linearGradient>
<linearGradient id="tk-box" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f6f4ee"/><stop offset=".5" stop-color="#dcd8ce"/><stop offset="1" stop-color="#a7a297"/></linearGradient>
<linearGradient id="tk-cab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9c274"/><stop offset=".4" stop-color="#c9a050"/><stop offset="1" stop-color="#7f5f26"/></linearGradient>
<linearGradient id="tk-hood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2d08a"/><stop offset=".35" stop-color="#c9a050"/><stop offset="1" stop-color="#76571f"/></linearGradient>
<linearGradient id="tk-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5b6470"/><stop offset=".5" stop-color="#262a30"/><stop offset="1" stop-color="#15171a"/></linearGradient>
<linearGradient id="tk-chrome" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#faf7ef"/><stop offset=".45" stop-color="#8f8b82"/><stop offset=".55" stop-color="#55524c"/><stop offset="1" stop-color="#cfcabd"/></linearGradient>
<radialGradient id="tk-rim"><stop offset="0" stop-color="#e9e4d6"/><stop offset=".7" stop-color="#a29d90"/><stop offset="1" stop-color="#6b675e"/></radialGradient>
<linearGradient id="tk-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ffe9b0" stop-opacity=".6"/><stop offset="1" stop-color="#ffe9b0" stop-opacity="0"/></linearGradient>
<linearGradient id="tk-sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".62"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
</defs>
<rect width="1200" height="620" fill="url(#tk-sky)"/>
<circle cx="905" cy="392" r="330" fill="url(#tk-sun)"/>
<g fill="none" stroke="#f3cf95" stroke-linecap="round"><path d="M40 92h250M120 101h300M820 70h240M900 79h290M980 88h90" stroke-width="3" opacity=".16"/><path d="M300 130h210M360 138h330M1000 128h190" stroke-width="4" opacity=".2"/></g>
<path d="${ridge(392, 92, 24, 1.3)}" fill="#8a6545" opacity=".8"/><path d="${ridge(414, 66, 18, 3.1)}" fill="#46382e"/>
<path d="M0 424h1200v90H0z" fill="#231f1c"/><path d="${trees}" fill="#231f1c"/>
<g stroke="#201d1b" stroke-width="3" fill="none"><path d="M30 424V250M14 264h32M1168 424V232M1150 248h36"/><path d="M30 264Q600 352 1168 248" stroke-width="1" opacity=".7"/></g>
<path d="M0 446h1200M0 457h1200" stroke="#8b857a" stroke-width="5"/><path d="${Array.from({ length: 21 }, (_, i) => `M${20 + i * 60} 440v44`).join('')}" stroke="#5d5952" stroke-width="5"/>
<rect y="478" width="1200" height="142" fill="url(#tk-road)"/><path d="M0 484h1200" stroke="#d9d3c3" stroke-width="3" opacity=".7"/>
<path d="${Array.from({ length: 8 }, (_, i) => `M${-40 + i * 168} 572h92l-8 9h-94z`).join('')}" fill="#e7c778" opacity=".9"/>
<path d="M40 505h1110l44 34H0z" fill="url(#tk-sh)"/>
<path d="M1130 380L1200 352V500L1130 396z" fill="url(#tk-beam)"/>
<!-- trailer -->
<g><path d="M70 410h700v16H70z" fill="#23211f"/><path d="M62 168h706v244H62z" fill="url(#tk-box)"/><path d="${ribs}" stroke="#8d887c" stroke-opacity=".34" stroke-width="1.4"/><path d="M62 168h706v11H62z" fill="#b3ada0"/><path d="M62 168h706v3H62z" fill="#fff" opacity=".7"/><path d="M62 393h706v19H62z" fill="#8a857a"/><g fill="#57534b">${rivets}</g>${conspic}<path d="M62 168h9v244h-9z" fill="#77736a"/>
<g font-family="Inter,Arial,sans-serif" font-weight="800" fill="#3a3733"><text x="415" y="296" font-size="38" letter-spacing="5" text-anchor="middle">A DIFFERENT COMPANY</text><path d="M178 312h474" stroke="#c9a050" stroke-width="5"/></g>
<path d="M58 426h12v46H58zM50 466h34v9H50z" fill="#8c877b"/><path d="M50 466h9v9h-9zM68 466h9v9h-9z" fill="#b3261e"/><path d="M62 384h8v14h-8z" fill="#e0473b"/><circle cx="60" cy="391" r="17" fill="#e0473b" opacity=".22"/>
<path d="M548 426v44M572 426v44M540 472h40" stroke="#4b4842" stroke-width="7"/><path d="M110 426h160l-16 20H126z" fill="#1b1a19"/></g>
<!-- tractor -->
<g><path d="M640 428h440v18H640z" fill="#1c1b1a"/><path d="M768 228h22v186h-22z" fill="#2a2826"/>
<path d="M792 414V206q2-34 34-38l74-6q24 0 36 24l40 76 4 152z" fill="url(#tk-cab)"/><path d="M792 212q2-38 36-43l72-6q17-1 27 10-60 2-104 10-24 5-31 29z" fill="#f4d897" opacity=".75"/>
<path d="M976 268l112 16q36 8 42 40l6 62q0 32-12 44H978z" fill="url(#tk-hood)"/><path d="M980 270l106 16q24 6 34 24-70-18-140-22z" fill="#fff0c8" opacity=".6"/>
<path d="M912 190l12 0q8 2 14 13l32 62h-58z" fill="url(#tk-glass)"/><path d="M868 196h32v68h-32z" fill="url(#tk-glass)" opacity=".0"/><path d="M886 208h18v58h-70v-36q0-22 20-22z" fill="url(#tk-glass)"/><path d="M842 258l34-46h10l-34 46z" fill="#fff" opacity=".14"/>
<path d="M908 196v214M826 262v148" stroke="#6d501c" stroke-width="2"/><path d="M826 270h82v138h-82z" fill="none" stroke="#6d501c" stroke-width="2" opacity=".8"/><path d="M890 306h13v5h-13z" fill="#4c3812"/>
<g font-family="Inter,Arial,sans-serif" fill="#211c12" text-anchor="middle"><text x="867" y="342" font-size="10.4" font-weight="800">TRUCKING CO.</text><text x="867" y="358" font-size="9" font-weight="700">USDOT 0000000</text></g>
<path d="M800 152h7v260h-7z" fill="url(#tk-chrome)"/><path d="M799 152q0-16 13-20l3 6q-8 4-8 14z" fill="#cfcabd"/><path d="M797 268h13v96h-13z" fill="url(#tk-chrome)"/>
<path d="M1118 300q16 8 18 32l5 70h-18z" fill="url(#tk-chrome)"/><path d="M1108 372h24q8 2 8 14v14h-30z" fill="#fff4cf"/><circle cx="1134" cy="386" r="26" fill="#ffe7a8" opacity=".45"/>
<path d="M1062 424h86q6 0 6 8v22q0 8-8 8h-46z" fill="url(#tk-chrome)"/>
<path d="M996 462q2-62 62-62t64 62h-16q-4-46-48-46t-46 46z" fill="#8a6726"/><path d="M640 446q4-34 46-34h104q40 0 46 34z" fill="#1f1d1b"/>
<path d="M852 416h128v44H852z" fill="url(#tk-chrome)"/><path d="M852 430h128" stroke="#3d3a35" stroke-width="2"/><path d="M846 462h140v6H846z" fill="#3a3733"/>
<path d="M934 214l14-4v44l-14 2z" fill="#191817"/><path d="M932 262l24-3" stroke="#191817" stroke-width="4"/>
<g fill="#ffb54a"><path d="M836 163h9v5h-9zM862 160h9v5h-9zM888 159h9v5h-9z"/></g></g>
${[136, 232, 690, 786].map((x) => wheel(x)).join('')}${wheel(1058)}
<path d="M0 0h1200v620H0z" fill="none"/></svg>`;
const root = new URL('../../../', import.meta.url);
fs.writeFileSync(new URL('src/topics/truck-art.js', root), `// Made by tools/topic-study/art/truck.mjs. Drawn for LawDB.\nexport const TRUCK_ART = ${JSON.stringify(svg.replace(/>\n</g, '><').replace(/<!--.*?-->/g, ''))};\n`);
console.log(svg.length);
