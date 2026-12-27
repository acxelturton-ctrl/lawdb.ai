/* LawDB smart search: the search box of the home page and the Find Your Lawyer page (LawdbSuggest), and the brain behind it (LawdbSearch), which the map's own box uses too (lawdb-map.js).
   LawdbSuggest(input, box, { root, onPick(query), near, max })
   What it understands (scripts/test-search-brain.mjs):
   - "car accident lawyer in Miami": a practice area and a city or state, in everyday words too ("I got fired in Dallas", "hit by a car") and in Spanish ("abogado de divorcio en Miami")
   - a firm by its name, whole or in part, in any order, with its city, without the spaces, or with a letter wrong. A firm with several offices is ONE row with its offices under it (`of`, `om`
     on the firm list: officesForSearch in src/lib/locations.js)
   - any lawyer a firm's page names, and the languages firms speak ("Spanish speaking family lawyer in Tampa"): /api/search-index (src/lib/search-index.js), fetched with the first letters typed
   - what the results page has no filter for but firms are tagged with (TOPICS: bankruptcy, workers' compensation, medical malpractice ...): the box lists those firms itself
   - spelling: a misspelled practice area, city or state is corrected, and the box says so
   - onPick(query) runs a full search; default sends people to find-lawyers?q=
   - a town with no firm of its own (Naples) is answered with the firms nearest to it: onPlace(label, caseId) runs that search, default sends people
     to find-lawyers?near=Naples, FL; "near me" asks the browser for the location: onNear({lat,lng}, caseId), default goes to find-lawyers?near=me
   What a visitor searched for lately is kept in this browser tab only, and never sent anywhere.
   Look and feel lives in lawdb-search.css (class names ls-*). */
(function(){
  var CASES=[
    {id:'injury',label:'Personal Injury',plural:'Personal injury lawyers',say:'personal injury lawyer',words:['personal injury','injury','injuries','injured','car accident','truck accident','motorcycle accident','car wreck','wreck','accident','accidents','slip and fall','whiplash','collision','wrongful death','insurance claim','hit by a car','hit by car','hit and run','car crash','crash','rear ended','got hurt','hurt','slipped','dog bite','concussion','brain injury','nursing home abuse','lesiones','lesiones personales','accidente','accidentes','accidente de carro','accidentes de carro','accidente de auto','accidentes de auto']},
    {id:'family',label:'Family Law',plural:'Family lawyers',say:'family lawyer',words:['family law','family','divorce','divorced','divorcing','separation','separated','separating','custody','child custody','child support','spousal support','spousal','alimony','my ex','ex wife','ex husband','husband left','wife left','leaving my husband','leaving my wife','prenup','prenuptial','adoption','guardianship','parenting','paternity','visitation','familia','divorcio','custodia']},
    {id:'criminal',label:'Criminal Defense',plural:'Criminal defense lawyers',say:'criminal defense lawyer',words:['criminal defense','criminal defence','criminal','dui','dwi','owi','impaired driving','drunk driving','impaired','assault','sexual assault','domestic violence','drug charge','drug charges','drug possession','charged','charges','charge','defense','defence','bail','arrested','arrest','felony','misdemeanor','theft','shoplifting','fraud','probation','expungement','expunge','warrant','jail','defensa criminal','arrestado']},
    {id:'realestate',label:'Real Estate',plural:'Real estate lawyers',say:'real estate lawyer',words:['real estate','property','buying a home','selling a home','buying a house','selling a house','buy a house','sell a house','buy a home','sell a home','first home','house','home','condo','closing','mortgage','refinance','title transfer','foreclosure','eviction','evicted','evict','landlord','tenant','hoa','bienes raices','desalojo']},
    {id:'wills',label:'Wills & Estates',plural:'Wills & estates lawyers',say:'wills and estates lawyer',words:['wills and estates','wills','will','trust','trusts','living trust','estate planning','estate','estates','power of attorney','probate','poa','executor','inheritance','inherit','passed away','testamento','testamentos']},
    {id:'business',label:'Business Law',plural:'Business lawyers',say:'business lawyer',words:['business','corporate','commercial','incorporation','incorporate','incorporating','contract','contracts','startup','shareholder','partnership agreement','franchise','start a business','starting a business','start an llc','form an llc','llc formation','negocios']},
    {id:'immigration',label:'Immigration',plural:'Immigration lawyers',say:'immigration lawyer',words:['immigration','immigrant','visa','visas','green card','greencard','permanent resident','permanent residence','citizenship','naturalization','refugee','asylum','daca','uscis','work permit','sponsorship','deportation','deported','undocumented','inmigracion','migratorio','ciudadania','asilo']},
    {id:'employment',label:'Employment Law',plural:'Employment lawyers',say:'employment lawyer',words:['employment','wrongful termination','wrongfully terminated','wrongful dismissal','dismissal','fired','got fired','laid off','lost my job','terminated','severance','workplace','workplace discrimination','discrimination','harassment','sexual harassment','retaliation','whistleblower','unpaid wages','unpaid overtime','overtime','eeoc','labor','labour','despido','empleo','trabajo','laboral']},
    {id:'traffic',label:'Traffic Tickets',plural:'Traffic ticket lawyers',say:'traffic ticket lawyer',words:['traffic ticket','traffic tickets','traffic','speeding','speeding ticket','ticket','tickets','suspended license','license suspended','license suspension','reckless driving','careless driving','demerit points','multas','trafico']},
    {id:'litigation',label:'Civil Litigation',plural:'Civil litigation lawyers',say:'civil litigation lawyer',words:['civil litigation','litigation','lawsuit','sue','sued','suing','being sued','civil','dispute','small claims','breach of contract','owes me money','defamation','demanda','demandar']}
  ];
  // Practice areas the results page has no filter for, read from the firms' tags. kase: the nearest filter, offered as "on the map". A longer phrase wins ("hurt at work" is not "hurt").
  var TOPICS=[
    {id:'bankruptcy',label:'Bankruptcy',plural:'Bankruptcy lawyers',say:'bankruptcy lawyer',tag:/bankruptcy/i,words:['bankruptcy','bankrupt','chapter 7','chapter 13','chapter 11','debt relief','bancarrota']},
    {id:'workers',label:'Workers\u2019 Compensation',plural:'Workers\u2019 compensation lawyers',say:'workers compensation lawyer',tag:/workers.? comp/i,kase:'injury',words:['workers compensation','workers comp','worker compensation','worker comp','worker s compensation','worker s comp','workmans comp','workman s comp','workmen s comp','workplace injury','workplace accident','work injury','work accident','hurt at work','hurt on the job','injured at work','injured on the job','accidente de trabajo','accidentes de trabajo','compensacion laboral']},
    {id:'medmal',label:'Medical Malpractice',plural:'Medical malpractice lawyers',say:'medical malpractice lawyer',tag:/medical malpractice/i,kase:'injury',words:['medical malpractice','malpractice','medical negligence','birth injury','surgical error','misdiagnosis','misdiagnosed','negligencia medica']},
    {id:'ssd',label:'Social Security Disability',plural:'Social Security disability lawyers',say:'social security disability lawyer',tag:/social security/i,words:['social security disability','social security','ssdi','ssd','ssi','disability benefits','disability','seguro social']},
    {id:'tax',label:'Tax Law',plural:'Tax lawyers',say:'tax lawyer',tag:/^tax/i,words:['tax law','tax','taxes','tax debt','back taxes','irs','irs audit','impuestos']},
    {id:'ip',label:'Intellectual Property',plural:'Intellectual property lawyers',say:'intellectual property lawyer',tag:/intellectual property/i,words:['intellectual property','patent','patents','trademark','trademarks','copyright','copyrights']},
    {id:'elder',label:'Elder Law',plural:'Elder law lawyers',say:'elder law lawyer',tag:/elder law/i,kase:'wills',words:['elder law','elder care','medicaid planning','medicaid']}
  ];
  var TOPIC={}; TOPICS.forEach(function(t){ TOPIC[t.id]=t; });
  var BYID={}; CASES.forEach(function(c){ BYID[c.id]=c; });
  var PROV_NAME={"AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas", "CA": "California", "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware", "DC": "District of Columbia", "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa", "KS": "Kansas", "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland", "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota", "MS": "Mississippi", "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada", "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York", "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma", "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah", "VT": "Vermont", "VA": "Virginia", "WA": "Washington", "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming"};
  var PROV_WORDS={"alabama": "AL", "al": "AL", "alaska": "AK", "ak": "AK", "arizona": "AZ", "az": "AZ", "arkansas": "AR", "ar": "AR", "california": "CA", "ca": "CA", "colorado": "CO", "co": "CO", "connecticut": "CT", "ct": "CT", "delaware": "DE", "de": "DE", "district of columbia": "DC", "dc": "DC", "florida": "FL", "fl": "FL", "georgia": "GA", "ga": "GA", "hawaii": "HI", "hi": "HI", "idaho": "ID", "id": "ID", "illinois": "IL", "il": "IL", "indiana": "IN", "in": "IN", "iowa": "IA", "ia": "IA", "kansas": "KS", "ks": "KS", "kentucky": "KY", "ky": "KY", "louisiana": "LA", "la": "LA", "maine": "ME", "me": "ME", "maryland": "MD", "md": "MD", "massachusetts": "MA", "ma": "MA", "michigan": "MI", "mi": "MI", "minnesota": "MN", "mn": "MN", "mississippi": "MS", "ms": "MS", "missouri": "MO", "mo": "MO", "montana": "MT", "mt": "MT", "nebraska": "NE", "ne": "NE", "nevada": "NV", "nv": "NV", "new hampshire": "NH", "nh": "NH", "new jersey": "NJ", "nj": "NJ", "new mexico": "NM", "nm": "NM", "new york": "NY", "ny": "NY", "north carolina": "NC", "nc": "NC", "north dakota": "ND", "nd": "ND", "ohio": "OH", "oh": "OH", "oklahoma": "OK", "ok": "OK", "oregon": "OR", "or": "OR", "pennsylvania": "PA", "pa": "PA", "rhode island": "RI", "ri": "RI", "south carolina": "SC", "sc": "SC", "south dakota": "SD", "sd": "SD", "tennessee": "TN", "tn": "TN", "texas": "TX", "tx": "TX", "utah": "UT", "ut": "UT", "vermont": "VT", "vt": "VT", "virginia": "VA", "va": "VA", "washington": "WA", "wa": "WA", "west virginia": "WV", "wv": "WV", "wisconsin": "WI", "wi": "WI", "wyoming": "WY", "wy": "WY", "washington dc": "DC", "d c": "DC", "washington d c": "DC"};
  function set(words){ var o={}; words.split(' ').forEach(function(w){ o[w]=1; }); return o; }
  var FILLER=set('lawyer lawyers attorney attorneys a an the i need needs find finding looking look for to hire firm firms near me in of my get want help with and at around within on abogado abogados abogada abogadas en');
  // the rest of a sentence: never a name and never a town ("I was ... yesterday, who can help")
  var STORY=set('am is are was were been be got have has had who whom what which when where why how can could should would do does did it this that these those by from after before because over about just really very please hello best good top cheap affordable free someone somebody anyone us we our he she they his her speak speaks speaking spoken cost costs much many price fee fees consultation today yesterday now open law laws legal state city county job work de del la el los las un una para por con mi necesito busco cerca habla hablan que');
  // languages as people type them -> as firms list them
  var LANGS={spanish:'Spanish',espanol:'Spanish',hispanic:'Spanish',latino:'Spanish',creole:'Haitian Creole',haitian:'Haitian Creole',kreyol:'Haitian Creole',french:'French',punjabi:'Punjabi',hindi:'Hindi',urdu:'Urdu',gujarati:'Gujarati',tamil:'Tamil',bengali:'Bengali',arabic:'Arabic',farsi:'Farsi',persian:'Farsi',mandarin:'Mandarin',chinese:'Mandarin',cantonese:'Cantonese',korean:'Korean',japanese:'Japanese',vietnamese:'Vietnamese',tagalog:'Tagalog',filipino:'Tagalog',russian:'Russian',ukrainian:'Ukrainian',polish:'Polish',portuguese:'Portuguese',italian:'Italian',greek:'Greek',turkish:'Turkish',hebrew:'Hebrew',german:'German',romanian:'Romanian',armenian:'Armenian',somali:'Somali',amharic:'Amharic'};
  function norm(s){ return String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/&/g,' and ').replace(/[.,'’]/g,' ').replace(/[-_\/]/g,' ').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim(); }
  function has(pad,w){ return pad.indexOf(' '+w+' ')!==-1; }
  function cut(pad,w){ return pad.replace(' '+w+' ',' '); }
  function words(s){ return s.split(' ').filter(Boolean); }
  var WORDS=[], VOC={}, PLACEVOC={}; CASES.concat(TOPICS).forEach(function(c){ c.words.forEach(function(w){ WORDS.push({id:c.id,w:norm(w)}); words(norm(w)).forEach(function(x){ if(x.length>=5) VOC[x]=1; }); }); });
  ['lawyer','lawyers','attorney','attorneys'].forEach(function(w){ VOC[w]=1; });
  Object.keys(LANGS).forEach(function(w){ if(w.length>=6) VOC[w]=1; });
  Object.keys(PROV_WORDS).forEach(function(w){ words(w).forEach(function(x){ if(x.length>=5) PLACEVOC[x]=1; }); });
  WORDS.sort(function(a,b){ return b.w.length-a.w.length; });

  /* Which place did they mean? One reader for the home page box, the Find page box and the map's box (lawdb-map.js), so they cannot disagree.
     LawdbWhere(raw, cities) with cities = [{n: normalised name, p: state code, k: how many firms, ...}] -> { city (one of those) | null, prov: 'OH' | null, words: [what named it] }
     - a state is its name, or its code. Codes that are also English words or city nicknames (in, or, me, la ...) count only where a code would be written: "Gary, IN", "Gary IN", "in OR"
     - a named state limits the city to that state; without one the longest city name wins, then the one with the most firms (Columbus is Ohio's) */
  var WORDY={'in':1,or:1,me:1,hi:1,ok:1,oh:1,la:1,ma:1,pa:1,de:1,al:1,co:1,id:1,ct:1,md:1,ms:1,mo:1};
  var NICK={nyc:'New York|NY','new york city':'New York|NY',la:'Los Angeles|CA',sf:'San Francisco|CA',philly:'Philadelphia|PA',vegas:'Las Vegas|NV','ft lauderdale':'Fort Lauderdale|FL','ft worth':'Fort Worth|TX'};
  var STATE_NAMES=Object.keys(PROV_WORDS).filter(function(k){ return k.length>2; }).sort(function(a,b){ return b.length-a.length; });
  function code(w){ w=String(w||'').toLowerCase(); return w.length===2&&Object.prototype.hasOwnProperty.call(PROV_WORDS,w)?PROV_WORDS[w]:null; }
  function where(raw,cities){
    raw=String(raw==null?'':raw).trim();
    var pad=' '+norm(raw).replace(/\bd c\b/g,'dc')+' ', toks=pad.trim().split(' '), last=toks[toks.length-1], prev=toks[toks.length-2], r={city:null,prov:null,words:[]}, st=null, sw=null, i, m;
    function named(list,only){ var b=null; list.forEach(function(c){ if(c.n.length<3||(only&&c.p!==only)||!has(pad,c.n)) return; if(!b||c.n.length>b.n.length||(c.n.length===b.n.length&&(c.k||0)>(b.k||0))) b=c; }); return b; }
    // the code after a comma: ", FL" in capitals anywhere, or in any case at the end
    var re=/,\s*([A-Za-z]{2})(?![A-Za-z])/g;
    while((m=re.exec(raw))){ if(code(m[1])&&(m[1]===m[1].toUpperCase()||re.lastIndex===raw.length)){ st=code(m[1]); sw=m[1].toLowerCase(); } }
    if(!st) for(i=0;i<toks.length;i++) if(code(toks[i])&&!WORDY[toks[i]]){ st=code(toks[i]); sw=toks[i]; break; }
    if(!st&&WORDY[last]&&toks.length>1){
      var caps=/[a-z]/.test(raw)&&/(^|[^A-Za-z])[A-Z]{2}$/.test(raw), before=' '+toks.slice(0,-1).join(' ')+' ';
      if((caps||(prev==='in'&&last!=='in'&&last!=='me'))&&last!=='la') st=code(last);
      else if(cities.some(function(c){ return c.p===code(last)&&c.n.length>2&&before.slice(-c.n.length-2)===' '+c.n+' '; })) st=code(last);
      if(st) sw=last;
    }
    // a state's name, unless it is part of a longer city name ("Kansas City", "Virginia Beach")
    var free=named(cities);
    if(!st) for(i=0;i<STATE_NAMES.length;i++){
      var k=STATE_NAMES[i]; if(!has(pad,k)) continue;
      if(free&&free.n!==k&&has(' '+free.n+' ',k)&&!has(cut(pad,free.n),k)) continue;
      st=PROV_WORDS[k]; sw=k; break;
    }
    if(st&&sw.length>2&&has(pad,sw+' state')){ r.prov=st; r.words=[sw,'state']; return r; }
    r.city=st?named(cities,st):free;
    if(r.city) r.words.push(r.city.n);
    if(!r.city&&!st) for(var a in NICK){
      if(!has(pad,a)||(a==='la'&&last!=='la')) continue;
      var pr=NICK[a].split('|'); r.city=cities.filter(function(c){ return c.n===norm(pr[0])&&c.p===pr[1]; })[0]||null;
      if(r.city){ r.words.push(a); break; }
    }
    if(st){ r.prov=st; if(r.words.indexOf(sw)<0) r.words.push(sw); }
    return r;
  }
  window.LawdbWhere=where;

  // how many letters are wrong, left out, added or swapped between two words; more than `max` counts as max+1
  function off(a,b,max){
    if(a===b) return 0;
    var la=a.length, lb=b.length, i, j; if(Math.abs(la-lb)>max) return max+1;
    var p2=[], p1=[], cur; for(j=0;j<=lb;j++) p1[j]=j;
    for(i=1;i<=la;i++){
      cur=[i]; var low=i;
      for(j=1;j<=lb;j++){
        var c=a.charAt(i-1)===b.charAt(j-1)?0:1, v=Math.min(p1[j]+1,cur[j-1]+1,p1[j-1]+c);
        if(i>1&&j>1&&a.charAt(i-1)===b.charAt(j-2)&&a.charAt(i-2)===b.charAt(j-1)) v=Math.min(v,p2[j-2]+1);
        cur[j]=v; if(v<low) low=v;
      }
      if(low>max) return max+1;
      p2=p1; p1=cur;
    }
    return Math.min(p1[lb],max+1);
  }
  function slack(t){ return t.length>=8?2:t.length>=4?1:0; }
  // every word typed is the start of a word in the name (a word of one or two letters is the whole word); from four letters it may be a letter off: how many are off, -1 when one is missing
  // (each word typed needs a word of its own: "morgan morgan" is Morgan & Morgan, not Mike Morgan)
  function nameHit(toks,ws){
    var sum=0, used={};
    for(var i=0;i<toks.length;i++){
      var t=toks[i], best=9, at=-1;
      for(var j=0;j<ws.length&&best;j++){
        if(used[j]) continue;
        var w=ws[j], d=9;
        if(t.length<3?w===t:w.indexOf(t)===0) d=0;
        else { var m=slack(t); if(m&&w.charAt(0)===t.charAt(0)) d=Math.min(off(t,w,m),off(t,w.slice(0,t.length),m)+(w.length>t.length?0.5:0)); if(d>m) d=9; }
        if(d<best){ best=d; at=j; }
      }
      if(best===9) return -1;
      used[at]=1; sum+=best;
    }
    return sum;
  }
  function rank(a,b){ return ((b.featured?1:0)-(a.featured?1:0)) || (b.rating-a.rating) || (b.count-a.count); }
  function hasCase(f,id){ return (f.caseTypes||[]).indexOf(id)!==-1; }
  function hasTopic(f,id){ return (f.tags||[]).some(function(t){ return TOPIC[id].tag.test(t); }); }
  function kmBetween(a,b,c,d){ var r=Math.PI/180,x=(c-a)*r,y=(d-b)*r,h=Math.sin(x/2)*Math.sin(x/2)+Math.cos(a*r)*Math.cos(c*r)*Math.sin(y/2)*Math.sin(y/2); return 6371*2*Math.asin(Math.min(1,Math.sqrt(h))); }
  function kmText(d){ var m=d/1.609344; return m<0.1?'under 0.1 mi':(m<10?m.toFixed(1):Math.round(m))+' mi'; }

  /* ================= the brain: a firm list in, answers out; it never touches the page ================= */
  window.LawdbSearch=function(list){
    var E={firms:list,cities:[],bySlug:{},index:null}, names=[], known={}, cityWord={}, seen={}, people=[], langs={};
    // a: the lawyer's own page, when they have one; h: the page that opens
    function person(name,f,page,title,home){ var ws=words(norm(name)); if(!ws.length) return; people.push({n:name,w:ws,f:f,a:page||'',t:title||'',h:page||home||f.slug+'/lawyers'}); ws.forEach(function(w){ known[w]=known[w]||0; }); }
    function addPeople(f){ (f.lp||[]).forEach(function(l){ person(l.n,f,l.a,l.t); }); }
    list.forEach(function(f){
      var n=norm(f.name), ws=words(n); names.push({f:f,n:n,w:ws,s:n.replace(/ /g,''),s2:ws.filter(function(w){ return w!=='and'&&w!=='the'; }).join(''),h:f.slug.replace(/-/g,'')}); E.bySlug[f.slug]=f;
      ws.forEach(function(w,i){ if(ws.indexOf(w)===i) known[w]=(known[w]||0)+1; });
      var k=f.city+'|'+f.state; if(!seen[k]){ seen[k]={c:f.city,p:f.state,n:norm(f.city),k:0}; E.cities.push(seen[k]); words(seen[k].n).forEach(function(w){ if(w.length>=5) cityWord[w]=1; }); } seen[k].k++;
      addPeople(f);
    });
    E.cities.sort(function(a,b){ return b.n.length-a.n.length; });
    // an office in a town where nobody else is listed: the town counts as a word of the firm's name
    names.forEach(function(x){ (x.f.of||[]).forEach(function(o){ if(!seen[o.c+'|'+o.p]) x.w=x.w.concat(words(norm(o.c))); }); });
    // the lawyers and languages, once /api/search-index has arrived
    function who(f,ws){ return f.slug+'|'+ws[0]+' '+ws[ws.length-1]; } // "Mark T. Phillips" and "Mark Phillips" at one firm are one lawyer
    E.learn=function(ix){
      if(!ix||!Array.isArray(ix.firms)||E.index) return;
      E.index=ix; var at=ix.firms.map(function(s){ return E.bySlug[s]; }), have={}, many={};
      people.forEach(function(p){ have[who(p.f,p.w)]=1; });
      (ix.people||[]).forEach(function(p){ many[p[1]]=(many[p[1]]||0)+1; });
      // a firm with two names or more has a Lawyers tab with them; one name is on the firm's page itself
      (ix.people||[]).forEach(function(p){ var f=at[p[1]]; if(f&&!have[who(f,words(norm(p[0])))]) person(p[0],f,'','',many[p[1]]>1&&!f.lp?f.slug+'/lawyers':f.slug); });
      Object.keys(ix.langs||{}).forEach(function(l){ langs[l]=ix.langs[l].map(function(i){ return at[i]; }).filter(Boolean); });
    };
    E.speaks=function(l){ return !!langs[l]; };
    E.topicLabel=function(id){ return TOPIC[id].label; };
    E.cityObj=function(name,prov){ for(var i=0;i<E.cities.length;i++){ if(E.cities[i].c===name&&E.cities[i].p===prov) return E.cities[i]; } return null; };

    function read(raw){
      raw=String(raw).replace(/\bcerca de m[i\u00ed](?![a-z])/gi,'near me'); // "mi" is not Michigan
      var q=norm(raw).replace(/\bd c\b/g,'dc'), pad=' '+q+' ', nm=pad, i, r={q:q,kase:null,topic:null,city:null,prov:null,lang:null,near:/ (near me|nearby|close to me|around me) /.test(pad),rest:'',fixed:null};
      for(i=0;i<WORDS.length;i++){ if(!has(pad,WORDS[i].w)) continue;
        if(TOPIC[WORDS[i].id]){ if(r.topic) continue; r.topic=WORDS[i].id; r.kase=null; pad=cut(pad,WORDS[i].w); } // "workers comp injury lawyer" is workers' compensation
        else if(r.topic) pad=cut(pad,WORDS[i].w);
        else if(!r.kase){ r.kase=WORDS[i].id; pad=cut(pad,WORDS[i].w); } }
      var w=where(raw,E.cities); r.city=w.city; r.prov=w.city?null:w.prov; w.words.forEach(function(x){ pad=cut(pad,x); nm=cut(nm,x); });
      words(pad).forEach(function(t){ if(!LANGS.hasOwnProperty(t)||(r.lang&&r.lang!==LANGS[t])) return; r.lang=LANGS[t]; pad=cut(pad,t); nm=cut(nm,t); });
      if(r.near) nm=nm.replace(/ (near me|nearby|close to me|around me) /,' ');
      if(r.near) pad=pad.replace(/ (near me|nearby|close to me|around me) /,' ');
      r.toks=words(nm).filter(function(t){ return !FILLER[t]; });                 // what could be a name
      r.rest=words(pad).filter(function(t){ return !FILLER[t]&&!STORY[t]; }).join(' '); // what is left once the practice area, the place and the small words are gone
      r.some=!!(r.kase||r.topic||r.city||r.prov||r.lang);
      return r;
    }
    function starts(obj,t){ for(var w in obj){ if(w.indexOf(t)===0) return true; } return false; }
    // a word that is nothing we know, but nearly a practice area, a city or a state: "personl injury jacksonvile"
    function correct(raw){
      return raw.replace(/[A-Za-z\u00c0-\u024f]+/g,function(typed){
        var t=norm(typed);
        if(t.length<5||FILLER[t]||STORY[t]||LANGS.hasOwnProperty(t)||starts(VOC,t)||starts(cityWord,t)||starts(PLACEVOC,t)||starts(known,t)) return typed;
        if(E.places&&window.LawdbPlaces.suggest(t,1).length) return typed; // a town we have no firm in
        var best=typed, bd=9;
        (E.places?[cityWord,PLACEVOC,VOC]:[VOC]).forEach(function(set){ for(var w in set){ if(w.charAt(0)!==t.charAt(0)) continue; var d=off(t,w,slack(t)); if(d<=slack(t)&&d<bd){ bd=d; best=w; } } });
        return best;
      });
    }
    E.parse=function(raw){
      raw=String(raw==null?'':raw).trim();
      var r=read(raw); if(!r.q||!r.rest) return r;
      var c=correct(raw); if(c===raw) return r;
      var r2=read(c); if(((r2.kase||r2.topic)&&!(r.kase||r.topic))||(r2.city&&!r.city)||(r2.prov&&!r.prov&&!r.city)||r2.rest.length<r.rest.length){ r2.fixed=c; return r2; }
      return r;
    };
    // the same search in the words the results page knows: "I got fired in dallas" -> "employment lawyer in Dallas, TX"
    function cityQ(c){ return c.c+', '+c.p; }
    E.cityQ=cityQ;
    E.say=function(p){ return p.kase&&(p.city||p.prov)?BYID[p.kase].say+' in '+(p.city?cityQ(p.city):PROV_NAME[p.prov]):p.city?cityQ(p.city):p.kase?BYID[p.kase].say:''; };
    // the town typed, when no firm is in it ("bankruptcy lawyer in Naples")
    E.town=function(p){ if(!E.places||p.city||p.rest.length<3) return null; return window.LawdbPlaces.find(p.rest+(p.prov?', '+p.prov:''))[0]||null; };

    /* ---------- firms by name ---------- */
    function here(o,p){ return p.city?o.c===p.city.c&&o.p===p.city.p:o.p===p.prov; }
    E.offices=function(f){ return f.of||[{c:f.city,p:f.state,a:f.slug,s:f.slug}]; };
    E.lead=function(f){ return f.om&&E.bySlug[f.om]?E.bySlug[f.om]:f; };
    // [{ f: the firm (its main listing), s: how good (0 best), at: its office in the place typed, exact: the name begins with what was typed }]
    E.byName=function(p){
      if(p.q.length<2||(p.q.length===2&&(p.city||p.prov))) return [];
      var some=p.some, distinct=p.rest.length>=2||words(p.rest).length>1, flat=p.q.replace(/ /g,''), typed=p.toks.join(' '), hits=[], byLead={}, out=[];
      names.forEach(function(x){
        var s=-1, i=p.q.length<3?-1:x.n.indexOf(p.q); // two letters are a whole word of the name ("JD"), never the start of one
        if(i===0) s=0; else if(i>0&&x.n.charAt(i-1)===' ') s=1;
        else if(p.toks.length&&(!some||distinct)){ var o=nameHit(p.toks,x.w); if(o===0) s=p.toks.every(function(t){ return x.w.indexOf(t)!==-1; })?2:2.5; else if(o>0) s=4+o; } // "levin" is Levin before Levine
        if((s<0||s>3)&&flat.length>=6&&(x.s.indexOf(flat)===0||x.s2.indexOf(flat)===0||x.h.indexOf(flat)===0)) s=3; // "morganmorgan", or the address of its page ("1818 legal")
        if(s<0&&i>0&&!some) s=3.5;
        if(s<0) return;
        if(some&&!distinct&&!(s===0&&p.q.indexOf(' ')>0&&p.q.length>=8)) return; // "family lawyer in dallas" is a search, not a name (unless a firm is called exactly that: see `weak`)
        hits.push({x:x,s:s});
      });
      var sure=hits.some(function(h){ return h.s<4; });
      hits.forEach(function(h){
        if(sure&&h.s>=4) return; // a guess at the spelling only when nothing fits as typed
        var f=E.lead(h.x.f), e=byLead[f.slug], exact=h.s===0||(!!typed&&(h.x.n+' ').indexOf(typed)===0);
        if(!e){ e=byLead[f.slug]={f:f,s:h.s,exact:exact,whole:(' '+h.x.n+' ').indexOf(' '+p.q+' ')!==-1?1:0,full:h.x.n===p.q||h.x.n===typed}; out.push(e); } else { if(h.s<e.s) e.s=h.s; e.exact=e.exact||exact; }
      });
      if(p.city||p.prov){
        out.forEach(function(e){ e.at=E.offices(e.f).filter(function(o){ return here(o,p); }); });
        var inPlace=out.filter(function(e){ return e.at.length||e.s===0; }); if(inPlace.length) out=inPlace;
      }
      return out.sort(function(a,b){ return (a.s-b.s)||(b.whole-a.whole)||rank(a.f,b.f); }); // "levin": Levin before Levine
    };
    E.guess=function(l){ return l.length>0&&l[0].s>=4; };
    E.weakNames=function(p){ return p.some&&p.rest.length<2; }; // names that only repeat a normal search go after its results
    /* ---------- lawyers by name ---------- */
    E.byPerson=function(p){
      if(p.q.length<3) return [];
      var toks=words(p.q).filter(function(t){ return !FILLER[t]; }), out=[], got={};
      if(!toks.length) return out;
      function look(ts,where){
        people.forEach(function(x){
          if(where&&!E.offices(E.lead(x.f)).concat(E.offices(x.f)).some(function(o){ return here(o,p); })) return;
          var o=nameHit(ts,x.w); if(o<0||(o>0&&!x.a&&ts.length<2)) return;
          if(!x.a&&ts.length<2&&ts[0].length<4) return;
          var k=who(E.lead(x.f),x.w); if(got[k]) return; got[k]=1; // named at two offices of a firm: once
          out.push({l:x,f:x.f,off:o,sure:o===0&&(!!x.a||ts.length>1)});
        });
      }
      look(toks,false);
      if(!out.length&&(p.city||p.prov)&&p.rest.length>=3&&p.toks.length) look(p.toks,true);
      var clean=out.some(function(h){ return h.off===0; });
      return out.filter(function(h){ return !clean||h.off===0; }).sort(function(a,b){ return (a.off-b.off)||((b.l.a?1:0)-(a.l.a?1:0))||rank(a.f,b.f); });
    };
    /* ---------- firms by what they list: a topic, a language ---------- */
    function center(p){ var a=0,b=0,n=0; E.firms.forEach(function(f){ if(typeof f.lat==='number'&&(p.city?f.city===p.city.c&&f.state===p.city.p:f.state===p.prov)){ a+=f.lat; b+=f.lng; n++; } }); return n?{lat:a/n,lng:b/n}:null; }
    // Who does what was typed (p.topic, p.lang) in the place typed: the city, else its state, else the country. at: 'city' | 'state' | 'all' | 'spot' (nearest to spot {lat,lng}, each with km) | null (no
    // place typed). wide: nobody who speaks the language is listed for the practice area, so these are all who speak it.
    E.listed=function(p,spot){
      if(!p.topic&&!p.lang) return null;
      if(p.lang&&!langs[p.lang]) return p.topic?E.listed({topic:p.topic,city:p.city,prov:p.prov},spot):null;
      var what=function(f){ return p.topic?hasTopic(f,p.topic):!p.kase||hasCase(f,p.kase); };
      var pool=p.lang?langs[p.lang]:E.firms, l=pool.filter(what), r={list:l,at:null,wide:false};
      if(p.lang&&!l.length&&(p.kase||p.topic)){ l=pool; r.wide=true; }
      var st=p.city?p.city.p:p.prov, inC=p.city?l.filter(function(f){ return f.city===p.city.c&&f.state===p.city.p; }):[], inS=st?l.filter(function(f){ return f.state===st; }):[];
      if(spot){ r.at='spot'; r.km={}; l.forEach(function(f){ if(typeof f.lat==='number'&&typeof f.lng==='number') r.km[f.slug]=kmBetween(spot.lat,spot.lng,f.lat,f.lng); });
        r.list=l.filter(function(f){ return r.km[f.slug]<=320; }).sort(function(a,b){ return r.km[a.slug]-r.km[b.slug]; }).slice(0,40); return r; }
      if(inC.length){ r.at='city'; l=inC; } else if(inS.length){ r.at='state'; l=inS; } else if(st) r.at='all';
      // none in the place itself: Featured firms first as everywhere, then the ones closest to it
      var mid=r.at==='all'||(r.at==='state'&&p.city)?center(p):null, d={}; if(mid) l.forEach(function(f){ d[f.slug]=typeof f.lat==='number'?kmBetween(mid.lat,mid.lng,f.lat,f.lng):1e9; });
      r.list=l.slice().sort(mid?function(a,b){ return (r.at==='state'?(b.featured?1:0)-(a.featured?1:0):0)||(d[a.slug]-d[b.slug]); }:rank); return r;
    };
    // nothing fits: the firms and lawyers that share an unusual word with what was typed ("yiwei zhang" -> Yiwei)
    E.closest=function(p){
      var ts=p.toks.filter(function(t){ return t.length>=4&&!STORY[t]&&known.hasOwnProperty(t)&&known[t]<=6&&!VOC[t]; }), got={}, out=[]; if(!ts.length) return out;
      names.forEach(function(x){
        var r=9; ts.forEach(function(t){ if(x.w.indexOf(t)!==-1) r=Math.min(r,known[t]); }); if(r===9) return;
        var f=E.lead(x.f); if(!got[f.slug]){ got[f.slug]=1; out.push({f:f,r:r}); }
      });
      return out.sort(function(a,b){ return (a.r-b.r)||rank(a.f,b.f); }).slice(0,3);
    };
    // What Enter and the Search button do with the text: { go } a page, { stay } the list in the box is the answer, { q } a search the results page understands, null: nothing special
    E.answer=function(raw){
      var p=E.parse(raw); if(!p.q) return null;
      var who=E.byPerson(p), f=E.byName(p), weak=E.weakNames(p), town=p.kase||p.topic||p.lang?E.town(p):null;
      if(town&&(!f.length||f[0].s>=2)) f=[]; // "criminal lawyer in Naples" is the town, not a firm with Naples in its name
      if(E.guess(f)&&p.kase&&(p.city||p.prov)) f=[];
      if(who.length===1&&(who[0].sure||(!f.length&&who[0].off===0&&!p.some))&&!(f.length&&f[0].full)) return {go:who[0].l.h};
      if(f.length&&!weak){
        var one=f.length===1||(f[0].full&&!f[1].full);
        if(one&&(f[0].exact||f[0].s<=3)) return {go:f[0].at&&f[0].at.length===1?f[0].at[0].a:f[0].f.slug};
        if(!p.kase||!(p.city||p.prov)) return {stay:true};
      }
      if(p.topic||(p.lang&&langs[p.lang])) return {stay:true};
      if(who.length&&!p.some) return {stay:true};
      if(p.kase&&town) return {q:BYID[p.kase].say+' in '+town.label};
      if(p.near&&!p.city&&!p.prov) return {near:true,kase:p.kase};
      if(p.kase&&p.prov&&p.rest.length>=3) return null; // a town in that state we do not know yet: the results page looks it up
      if(p.kase&&(p.city||p.prov)) return {q:E.say(p)};
      if(p.kase&&(!p.rest||p.fixed||E.places)) return {q:E.say(p)}; // what is left is not a town: "my husband left me and took the kids"
      return p.fixed?{q:p.fixed}:null;
    };
    return E;
  };

  /* ================= the box ================= */
  var POPULAR=[['injury','Miami','FL'],['family','Atlanta','GA'],['criminal','Houston','TX'],['business','New York','NY']];
  function ico(stroke,path){ return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="'+stroke+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>'; }
  var ICON={
    search:ico('#5f5f5f','<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
    pin:ico('#5f5f5f','<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
    near:ico('#e2bd6a','<circle cx="12" cy="12" r="3.2"/><circle cx="12" cy="12" r="7.5"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/>'),
    past:ico('#5f5f5f','<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.2 2"/>'),
    chat:ico('#c9a050','<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>')
  };
  function esc(t){ return String(t==null?'':t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
  function plural(n){ return n+' firm'+(n===1?'':'s'); }
  // the letters that were typed, underlined in the name
  function lit(text,toks){
    if(!toks||!toks.length) return esc(text);
    return String(text).split(/(\s+)/).map(function(w){
      var lead=(w.match(/^[^A-Za-z0-9\u00c0-\u024f]*/)||[''])[0], body=w.slice(lead.length), n=norm(body), hit=0;
      toks.forEach(function(t){ if(n&&n.indexOf(t)===0) hit=Math.max(hit,t.length); });
      return hit?esc(lead)+'<mark>'+esc(body.slice(0,hit))+'</mark>'+esc(body.slice(hit)):esc(w);
    }).join('');
  }
  /* lately searched: this browser tab only */
  var RECENT='lawdb.recent';
  function recent(){ try{ var l=JSON.parse(sessionStorage.getItem(RECENT)||'[]'); return Array.isArray(l)?l.filter(function(x){ return x&&typeof x.t==='string'; }).slice(0,4):[]; }catch(e){ return []; } }
  function remember(t,a){ if(!t||t.length>80) return; try{ sessionStorage.setItem(RECENT,JSON.stringify([a?{t:t,a:a}:{t:t}].concat(recent().filter(function(x){ return x.t.toLowerCase()!==t.toLowerCase(); })).slice(0,4))); }catch(e){} }

  window.LawdbSuggest=function(input,box,opt){
    opt=opt||{};
    var root=opt.root||'', firms=null, E=null, pending=null, items=[], active=-1, seq=0, all=false, field=input.closest('.ls-field');
    var clearBtn=field&&field.querySelector('.ls-x');
    input.setAttribute('role','combobox'); input.setAttribute('aria-autocomplete','list'); input.setAttribute('aria-expanded','false');
    if(box.id) input.setAttribute('aria-controls',box.id);
    box.setAttribute('role','listbox');

    function load(){
      if(pending) return pending;
      pending=(typeof opt.firms==='function'?Promise.resolve(opt.firms()):opt.firms?Promise.resolve(opt.firms):fetch(root+'firms_data.json').then(function(r){return r.json();})).then(function(d){
        firms=d; E=window.LawdbSearch(d);
        return d;
      });
      pending.catch(function(){ pending=null; }); // the next letter tries again
      return pending;
    }
    // lawyers and languages: with the first letters typed, once
    var indexP=null;
    function loadIndex(){
      if(!indexP) indexP=(opt.index?Promise.resolve(opt.index):typeof fetch==='function'?fetch(root+'api/search-index').then(function(r){ if(!r.ok) throw new Error('index '+r.status); return r.json(); }):Promise.reject(new Error('no fetch')))
        .then(function(ix){ return load().then(function(){ E.learn(ix); }); }).catch(function(){ indexP=null; });
      return indexP;
    }
    /* ---------- where the visitor is: kept in this tab by "Lawyers near me", never sent anywhere ---------- */
    function here(){
      try{ var k=JSON.parse(sessionStorage.getItem('lawdb.near')||'null'); if(k&&typeof k.lat==='number'&&typeof k.lng==='number'&&Date.now()-k.t<1800000) return k; }catch(e){}
      return null;
    }
    var centers=null;
    function cityCenters(){
      if(centers||!firms) return centers;
      var m={}; firms.forEach(function(f){ if(typeof f.lat!=='number'||typeof f.lng!=='number') return; var k=f.city+'|'+f.state,c=m[k]||(m[k]={c:f.city,p:f.state,lat:0,lng:0,n:0}); c.lat+=f.lat; c.lng+=f.lng; c.n++; });
      centers=Object.keys(m).map(function(k){ var c=m[k]; return {c:c.c,p:c.p,lat:c.lat/c.n,lng:c.lng/c.n}; });
      return centers;
    }
    // the city (one we list) closest to the visitor, when one is within 120 km
    function nearestCity(){
      var h=here(); if(!h||!firms) return null;
      var best=null,bd=1e9; cityCenters().forEach(function(c){ var d=kmBetween(h.lat,h.lng,c.lat,c.lng); if(d<bd){ bd=d; best=c; } });
      return best&&bd<=120?{c:best.c,p:best.p,km:bd}:null;
    }
    function cityObj(name,prov){ return E?E.cityObj(name,prov):null; }
    /* towns without a firm of their own: places.json is fetched the first time someone types a place we do not list */
    var placesP=null, placesOK=false;
    function loadPlaces(){
      if(placesP) return placesP;
      placesP=new Promise(function(res,rej){
        function go(){ window.LawdbPlaces.load(root).then(function(){ placesOK=true; res(); },rej); }
        if(window.LawdbPlaces) return go();
        var sc=document.createElement('script'); sc.src=root+'lawdb-places.js?v=2'; sc.onload=go; sc.onerror=function(){ rej(new Error('places')); };
        document.head.appendChild(sc);
      }).catch(function(){ placesP=null; });
      return placesP;
    }
    function closestInfo(pl,kase){
      var r=window.LawdbPlaces.nearest(firms,pl.lat,pl.lng,{caseId:kase,max:1,minCase:1});
      return r.list.length?{f:r.list[0].f,km:r.list[0].km}:null;
    }
    // places for a typed fragment that are not already one of our firm cities
    function placeRows(frag,kase,prov){
      if(!placesOK||!frag||frag.length<3) return [];
      return window.LawdbPlaces.suggest(frag,6).filter(function(pl){ return !cityObj(pl.name,pl.prov)&&(!prov||pl.prov===prov); }).slice(0,4);
    }
    function rowPlace(pl,kase){
      var info=closestInfo(pl,kase), what=kase?BYID[kase].plural:'Lawyers';
      return '<div class="ls-i" role="option" data-k="place" data-place="'+esc(pl.label)+'" data-case="'+(kase||'')+'"><span class="ls-ico">'+ICON.pin+'</span><span class="ls-t"><b>'+esc(pl.label)+'</b><small>'+esc(what)+' nearest to '+esc(pl.name)+'</small></span>'+(info?'<span class="ls-r">closest '+kmText(info.km)+'</span>':'')+'</div>';
    }
    function inCity(f,c){ return f.city===c.c&&f.state===c.p; }
    function cnt(pred){ var n=0; firms.forEach(function(f){ if(pred(f)) n++; }); return n; }

    /* ---------- row builders ---------- */
    function rowCombo(icon,main,sub,query,count,fill){
      return '<div class="ls-i" role="option" data-k="'+(fill?'fill':'pick')+'" data-q="'+esc(query)+'"><span class="ls-ico">'+ICON[icon]+'</span><span class="ls-t"><b>'+esc(main)+'</b><small>'+esc(sub)+'</small></span>'+(count!=null?'<span class="ls-r">'+plural(count)+'</span>':'')+'</div>';
    }
    function rowNear(kase){
      return '<div class="ls-i" role="option" data-k="near" data-case="'+(kase||'')+'"><span class="ls-ico">'+ICON.near+'</span><span class="ls-t"><b>Lawyers near me</b><small>Use my location</small></span></div>';
    }
    // once the visitor has shared where they are: "Family lawyers near you", the city they are in, one tap, no second prompt
    function nearRow(kase){
      if(!here()) return rowNear(kase);
      var nc=nearestCity(), what=kase?BYID[kase].plural:'Lawyers';
      return '<div class="ls-i ls-here" role="option" data-k="near" data-case="'+(kase||'')+'"><span class="ls-ico">'+ICON.near+'</span><span class="ls-t"><b>'+esc(what)+' near you</b><small>'+(nc?esc(nc.c)+', '+esc(nc.p)+' &middot; closest firms first':'Closest firms to where you are')+'</small></span></div>';
    }
    function logo(f){
      var ini=esc(f.initials||String(f.name).slice(0,2).toUpperCase());
      var u=f.logoUrl||(f.type==='logo'&&f.src?root+f.src:'');
      return '<span class="ls-logo" style="background:#3a3a3a">'+ini+(u?'<img src="'+esc(u)+'" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()" style="background:'+(f.dark?'#2a2a2a':'#fff')+'">':'')+'</span>';
    }
    function tagOf(f,kase){ return (kase&&hasCase(f,kase))?BYID[kase].label:((f.tags&&f.tags[0])||'Law firm'); }
    function spotName(o){ return esc(o.c)+(o.p?', '+esc(o.p):''); }
    // one firm: its name, and where it is beside it. x: { kase, toks, why: what it is listed for, at: the one of its offices to open, one: just this listing, without the firm's other offices, km }
    function rowFirm(f,x){
      x=x||{}; var at=x.at, of=x.one?null:f.of, spot=at&&at.s&&E.bySlug[at.s]||f, n=of?of.length:0;
      var sub=at?spotName(at)+' &middot; 1 of '+n+' offices':(n?n+' offices':spotName({c:f.city,p:f.state}))+' &middot; '+esc(x.why||tagOf(f,x.kase));
      var rate=x.km!=null?'<span class="ls-r">'+kmText(x.km)+'</span>':n&&!at?'':(!at||at.s)&&spot.count>0?'<span class="ls-r ls-rate"><b>&#9733; '+Number(spot.rating).toFixed(1)+'</b> ('+spot.count+')</span>':'';
      return '<a class="ls-i ls-firm'+(f.featured?' is-feat':'')+'" role="option" data-k="firm" href="'+root+esc(at?at.a:f.slug)+'">'+logo(f)+
        '<span class="ls-t"><b><span>'+lit(f.name,x.toks)+'</span>'+(f.featured?'<em class="ls-feat">Featured</em>':'')+'</b><small>'+sub+'</small></span>'+rate+'</a>'+
        (n&&!at?'<div class="ls-offs">'+of.slice(0,6).map(function(o){ return '<a class="ls-i ls-pill" role="option" data-k="firm" href="'+root+esc(o.a)+'" aria-label="'+esc(f.name)+', '+spotName(o)+'">'+spotName(o)+'</a>'; }).join('')+(n>6?'<a class="ls-i ls-pill" role="option" data-k="firm" href="'+root+esc(f.slug)+'#locations">+'+(n-6)+' more</a>':'')+'</div>':'');
    }
    function initials(name){ return String(name).split(/\s+/).filter(Boolean).slice(0,2).map(function(w){ return w.charAt(0); }).join('').toUpperCase(); }
    // a lawyer: their own page when they have one, otherwise the page of the firm that names them
    function rowLawyer(h,toks){
      var l=h.l, f=h.f;
      return '<a class="ls-i ls-firm ls-lawyer" role="option" data-k="firm" href="'+root+esc(l.h)+'"><span class="ls-pic">'+esc(initials(l.n))+'</span>'+
        '<span class="ls-t"><b><span>'+lit(l.n,toks)+'</span></b><small>'+(l.t?esc(l.t)+' &middot; ':'')+esc(f.name)+', '+esc(f.city)+'</small></span></a>';
    }
    function head(t){ return '<div class="ls-h">'+t+'</div>'; }
    function allRow(label,query){ return '<div class="ls-i ls-all" role="option" data-k="pick" data-q="'+esc(query)+'"><span class="ls-t"><b>'+esc(label)+'</b></span><span class="ls-r">Enter &#8629;</span></div>'; }
    // a list that stays in the box: the first five, and a row that shows more
    function listRows(l,x){
      var cap=all?40:5, m=Math.min(l.length,40);
      return l.slice(0,cap).map(function(f){ return rowFirm(f,{kase:x.kase,one:true,why:x.why,km:x.km?x.km[f.slug]:null}); }).join('')+(l.length>cap&&!all?'<div class="ls-i ls-all" role="option" data-k="more"><span class="ls-t"><b>Show '+(l.length>40?'the first '+m:'all '+m)+' firms</b></span></div>':'');
    }
    function hint(){ return '<div class="ls-empty">No match yet. Try a city or a practice area, like <b>car accident lawyer in Miami</b>.</div><a class="ls-i" role="option" data-k="ai" data-open-ai href="'+root+'find-lawyers"><span class="ls-ico">'+ICON.chat+'</span><span class="ls-t"><b>Ask LawDB AI</b><small>Describe your situation in your own words</small></span></a>'; }

    function start(){
      var html='', past=recent();
      if(past.length) html+='<div class="ls-h ls-hx">Recent<button type="button" class="ls-clear" data-k="clear">Clear</button></div>'+past.map(function(x){
        return x.a?'<a class="ls-i" role="option" data-k="firm" href="'+root+esc(x.a)+'"><span class="ls-ico">'+ICON.past+'</span><span class="ls-t"><b>'+esc(x.t)+'</b></span></a>'
          :'<div class="ls-i" role="option" data-k="pick" data-q="'+esc(x.t)+'"><span class="ls-ico">'+ICON.past+'</span><span class="ls-t"><b>'+esc(x.t)+'</b></span></div>'; }).join('');
      html+=head('Try');
      if(opt.near!==false) html+=nearRow(null);
      var nc0=nearestCity(), cityCount=function(c,id){ return cnt(function(f){ return inCity(f,c)&&hasCase(f,id); }); };
      if(firms&&nc0&&opt.popular!==false){
        var mine=CASES.map(function(c){ return {c:c,n:cityCount(cityObj(nc0.c,nc0.p)||{c:nc0.c,p:nc0.p},c.id)}; }).filter(function(x){ return x.n>0; }).sort(function(a,b){ return b.n-a.n; }).slice(0,3);
        mine.forEach(function(x){ html+=rowCombo('search',x.c.plural+' in '+nc0.c+', '+nc0.p,'Popular where you are',x.c.say+' in '+nc0.c+', '+nc0.p,x.n); });
      } else if(opt.popular!==false&&past.length<2) POPULAR.forEach(function(x){ var c=firms?cityObj(x[1],x[2]):{c:x[1],p:x[2]}; if(!c) return; html+=rowCombo('search',BYID[x[0]].plural+' in '+c.c+', '+c.p,'Popular search',BYID[x[0]].say+' in '+c.c+', '+c.p,firms?cityCount(c,x[0]):null); });
      return html+head('Or pick a practice area')+'<div class="ls-pills">'+CASES.slice(0,8).map(function(c){ return '<div class="ls-i ls-pill" role="option" data-k="fill" data-q="'+esc(c.say+' in ')+'">'+esc(c.label)+'</div>'; }).join('')+'</div>';
    }

    // what to show for the text: the sure answers first (a lawyer, a firm), then the search it describes, then what is close to it
    function build(raw){
      if(!norm(raw)) return start();
      var p=E.parse(raw), toks=p.toks, who=E.byPerson(p), fm=E.byName(p), weak=E.weakNames(p), some=p.some, top='', end='', town=p.kase||p.topic||p.lang?E.town(p):null;
      if(town&&fm.length&&fm[0].s>=2) fm=[];
      var sure=who.filter(function(h){ return h.sure||(h.l.a&&p.q.length>=4); }).slice(0,4), maybe=sure.length?[]:who.slice(0,3);
      if(sure.length&&!(fm.length&&fm[0].full)) top+=head('Lawyers')+sure.map(function(h){ return rowLawyer(h,words(p.q)); }).join('');
      var mid=middle(p,fm.length>0||sure.length>0,town), rows=fm.slice(0,some?3:4).map(function(e){ return rowFirm(e.f,{kase:p.kase,toks:toks,at:e.at&&e.at.length===1&&e.f.of?e.at[0]:null}); }).join('');
      if(rows){
        rows=head('Law firms')+rows;
        if(some?!weak&&!(p.rest&&mid.places):!mid.cases) top+=rows; else end+=rows; // before a village of the same name, after a city or a practice area being typed
      }
      if(sure.length&&fm.length&&fm[0].full) end+=head('Lawyers')+sure.map(function(h){ return rowLawyer(h,words(p.q)); }).join('');
      if(maybe.length) end+=head('Lawyers')+maybe.map(function(h){ return rowLawyer(h,words(p.q)); }).join('');
      var html=top+mid.html+end;
      if(html.indexOf('ls-i')===-1){
        var c=E.closest(p);
        if(c.length) html=head('Closest matches')+c.map(function(e){ return rowFirm(e.f,{toks:toks}); }).join('');
        else if(p.q.length>=3&&!placesOK&&placesP) html='<div class="ls-empty">Looking for &ldquo;'+esc(p.rest||p.q)+'&rdquo;&hellip;</div>';
        else html=mid.none?mid.none+hint().slice(hint().indexOf('<a ')):hint();
      }
      return (p.fixed&&html.indexOf('ls-i')!==-1?'<div class="ls-fix">Showing results for <b>'+esc(p.fixed)+'</b></div>':'')+html;
    }
    // a topic or a language ("bankruptcy lawyer in Tampa", "Spanish speaking family lawyer"): the firms themselves, because the results page cannot filter by it
    function listed(p,town){
      var t=p.topic&&TOPIC[p.topic], me=!town&&!p.city&&!p.prov&&!p.rest&&here(), r=E.listed(p,town||me||null); if(!r) return null;
      if(!r.list.length&&r.at==='spot') r=E.listed({topic:p.topic,lang:p.lang,kase:p.kase,city:null,prov:town?town.prov:null});
      if(!r.list.length) return null;
      var spoken=p.lang&&E.speaks(p.lang), area=t?t.plural:p.kase?BYID[p.kase].plural:'Lawyers', say=(spoken?p.lang.toLowerCase()+' speaking ':'')+(t?t.say:p.kase?BYID[p.kase].say:'lawyer');
      if(r.wide) area='Lawyers';
      var title=spoken?p.lang+'-speaking '+area.charAt(0).toLowerCase()+area.slice(1):area, html='';
      if(!r.at&&r.list.length>8){ // no place yet: which city?
        var n={}, frag=p.rest, mc=nearestCity(); r.list.forEach(function(f){ var k=f.city+'|'+f.state; n[k]=(n[k]||0)+1; });
        var cs=Object.keys(n).map(function(k){ var x=k.split('|'); return {c:x[0],p:x[1],n:n[k],mine:!!mc&&mc.c===x[0]&&mc.p===x[1]}; })
          .filter(function(x){ var w=norm(x.c); return !frag||w.indexOf(frag)===0||w.indexOf(' '+frag)!==-1; }).sort(function(a,b){ return (b.mine-a.mine)||(b.n-a.n); }).slice(0,6);
        if(!cs.length) return {html:''};
        return {html:head(esc(title)+' &middot; where are you?')+cs.map(function(c){ return rowCombo('pin',c.c+', '+c.p,title+' in '+c.c,say+' in '+c.c+', '+c.p,c.n,true); }).join(''),places:!!frag};
      }
      var pl=p.city?p.city.c:p.prov?PROV_NAME[p.prov]:town?town.name:'';
      html=head(esc(title)+(r.at==='spot'?' closest to '+(town?esc(town.name):'you'):r.at==='city'||(r.at==='state'&&!p.city)?' in '+esc(pl)+' &middot; '+plural(r.list.length):r.at==='state'?' &middot; none in '+esc(pl)+' yet, elsewhere in '+esc(PROV_NAME[p.city.p]):r.at==='all'?' &middot; none in '+esc(pl)+' yet, the closest ones':' &middot; '+plural(r.list.length)));
      html+=listRows(r.list,{kase:p.kase,why:spoken?'Speaks '+p.lang:t?t.label:null,km:r.km});
      if(spoken) html+='<div class="ls-note">Firms whose website says so. Others may speak it too, so it is worth asking.</div>';
      var kase=p.kase||(t&&t.kase), what=kase?BYID[kase]:null, place=p.city||p.prov;
      if(place&&(what||!t)&&cnt(function(f){ return (p.city?inCity(f,p.city):f.state===p.prov)&&(!kase||hasCase(f,kase)); })) html+=rowCombo('pin',(what?what.plural:'All lawyers')+' in '+pl,'See them on the map',E.say({kase:kase,city:p.city,prov:p.prov}));
      return {html:html};
    }
    // the words typed are whole words of a firm's name ("morgan"), so a city that only begins with them (Morgantown) comes second
    function whole(p){ var f=E.byName(p)[0], w=f?words(norm(f.f.name)):[]; return !!f&&p.toks.length>0&&p.toks.every(function(t){ return w.indexOf(t)!==-1; }); }
    // the search the text describes. { html, places: a town is being typed, cases: a practice area is being typed, none: what to say when nothing fits }
    function middle(p,named,town){
      var html='', list, i;
      var provCount=function(prov,id){ return cnt(function(f){ return f.state===prov&&(!id||hasCase(f,id)); }); };
      var cityCount=function(c,id){ return cnt(function(f){ return inCity(f,c)&&(!id||hasCase(f,id)); }); };
      if(p.topic||p.lang){ var sp=listed(p,town); if(sp) return sp; }
      if(p.kase&&p.city){
        list=firms.filter(function(f){ return inCity(f,p.city)&&hasCase(f,p.kase); });
        var note='';
        if(!list.length){ list=firms.filter(function(f){ return inCity(f,p.city); }); note=' &middot; none listed for '+esc(BYID[p.kase].label)+', showing all'; }
        list.sort(rank);
        if(p.near) html+=nearRow(p.kase);
        if(list.length){
          html+=head(esc(BYID[p.kase].label)+' in '+esc(p.city.c)+' &middot; '+plural(list.length)+(note||', Featured first'));
          html+=list.slice(0,named?3:opt.max||5).map(function(f){ return rowFirm(f,{kase:p.kase,one:true}); }).join('');
          html+=allRow(list.length>(opt.max||5)?'See all '+list.length+' firms':'Show these on the map',BYID[p.kase].say+' in '+E.cityQ(p.city));
        }
        return {html:html};
      }
      if(p.kase&&p.prov){
        var cs=E.cities.filter(function(c){ return c.p===p.prov; }).map(function(c){ return {c:c,n:cityCount(c,p.kase)}; }).filter(function(x){ return x.n>0; }).sort(function(a,b){ return b.n-a.n; }).slice(0,6);
        var inSt=placeRows(p.rest,p.kase,p.prov); if(inSt.length) return {html:head('Closest lawyers')+inSt.map(function(pl){ return rowPlace(pl,p.kase); }).join(''),places:true};
        html+=head(esc(BYID[p.kase].label)+' in '+esc(PROV_NAME[p.prov])+' &middot; pick a city');
        html+=rowCombo('pin',BYID[p.kase].plural+' in all of '+PROV_NAME[p.prov],'State',BYID[p.kase].say+' in '+PROV_NAME[p.prov],provCount(p.prov,p.kase));
        html+=cs.map(function(x){ return rowCombo('pin',x.c.c+', '+x.c.p,BYID[p.kase].plural+' in '+x.c.c,BYID[p.kase].say+' in '+E.cityQ(x.c),x.n); }).join('');
        return {html:html};
      }
      if(p.kase){
        var frag=p.rest, cc=E.cities.map(function(c){ return {c:c,n:cityCount(c,p.kase)}; }).filter(function(x){ return x.n>0&&(!frag||x.c.n.indexOf(frag)===0||x.c.n.indexOf(' '+frag)!==-1); }).sort(function(a,b){ return b.n-a.n; }).slice(0,6);
        var pr=placeRows(frag,p.kase), provs='';
        if(frag&&frag.length>=3) Object.keys(PROV_WORDS).forEach(function(w){ if(w.length>3&&w.indexOf(frag)===0){ var pv=PROV_WORDS[w]; provs+=rowCombo('pin',PROV_NAME[pv],BYID[p.kase].plural+' in all of '+PROV_NAME[pv],BYID[p.kase].say+' in '+PROV_NAME[pv],provCount(pv,p.kase)); } });
        if(frag&&!cc.length&&!pr.length&&!provs) return {html:'',none:placesOK?'<div class="ls-empty">We could not find a place, a firm or a lawyer called &ldquo;'+esc(frag)+'&rdquo;. Try the nearest bigger town, or <b>'+esc(BYID[p.kase].say)+' in New York</b>.</div>':''};
        html+=head(esc(BYID[p.kase].label)+' &middot; where are you?');
        if(!frag&&opt.near!==false) html+=nearRow(p.kase);
        var mc=!frag&&nearestCity();
        if(mc&&cityCount(cityObj(mc.c,mc.p)||{c:mc.c,p:mc.p},p.kase)>0){ cc=cc.filter(function(x){ return !(x.c.c===mc.c&&x.c.p===mc.p); }); html+=rowCombo('pin',mc.c+', '+mc.p,BYID[p.kase].plural+' in '+mc.c+' (where you are)',BYID[p.kase].say+' in '+mc.c+', '+mc.p,cityCount(cityObj(mc.c,mc.p)||{c:mc.c,p:mc.p},p.kase)); }
        html+=cc.map(function(x){ return rowCombo('pin',x.c.c+', '+x.c.p,BYID[p.kase].plural+' in '+x.c.c,BYID[p.kase].say+' in '+E.cityQ(x.c),x.n); }).join('')+provs;
        html+=pr.map(function(pl){ return rowPlace(pl,p.kase); }).join('');
        return {html:html,places:!!frag};
      }
      if(p.city||p.prov){
        var scope=p.city?function(f){ return inCity(f,p.city); }:function(f){ return f.state===p.prov; };
        var nm=p.city?p.city.c:PROV_NAME[p.prov];
        var rows=CASES.map(function(c){ return {c:c,n:cnt(function(f){ return scope(f)&&hasCase(f,c.id); })}; }).filter(function(x){ return x.n>0; }).sort(function(a,b){ return b.n-a.n; }).slice(0,named?3:6);
        html+=head(esc(nm)+' &middot; what do you need?');
        html+=rows.map(function(x){ return rowCombo('search',x.c.plural+' in '+nm,'Practice area',x.c.say+' in '+(p.city?E.cityQ(p.city):nm),x.n); }).join('');
        if(p.city) html+=rowCombo('pin','All lawyers in '+p.city.c+', '+p.city.p,'Browse every practice area',E.cityQ(p.city),cityCount(p.city));
        return {html:html};
      }
      /* nothing recognised yet: partial words */
      var n=p.q;
      var cl=n.length>=2?CASES.concat(TOPICS).filter(function(c){ return c.words.some(function(w){ return norm(w).indexOf(n)===0; })||norm(c.label).indexOf(n)===0; }).slice(0,3):[];
      var ct=n.length>=2?E.cities.filter(function(c){ return c.n.indexOf(n)===0||c.n.indexOf(' '+n)!==-1; }).slice(0,4):[];
      var pv=n.length>=3?Object.keys(PROV_WORDS).filter(function(w){ return w.length>3&&w.indexOf(n)===0; }).map(function(w){ return PROV_WORDS[w]; }):[];
      var pls=ct.length?[]:placeRows(n,null).slice(0,named?2:4);
      if(cl.length||ct.length||pv.length||pls.length) html+=head('Suggestions');
      html+=cl.map(function(c){ return rowCombo('search',c.plural,'Practice area · add a city',c.say+' in ',cnt(function(f){ return TOPIC[c.id]?hasTopic(f,c.id):hasCase(f,c.id); }),true); }).join('');
      html+=ct.map(function(c){ return rowCombo('pin',c.c+', '+c.p,'City · all practice areas',E.cityQ(c),cityCount(c)); }).join('');
      html+=pv.map(function(v){ return rowCombo('pin',PROV_NAME[v],'State · pick a practice area',PROV_NAME[v]+' ',provCount(v),true); }).join('');
      html+=pls.map(function(pl){ return rowPlace(pl,null); }).join('');
      return {html:html,cases:cl.length+ct.length>1||(cl.length+ct.length===1&&!whole(p))};
    }

    /* the firms that match what is typed, for a live preview next to the search box (opt.onLive is called after every keystroke; opt.api.live(raw) gives the same answer on demand) */
    function live(raw){
      if(!E) return null;
      var p=E.parse(raw||''), l, title='', inS=function(f){ return p.city?inCity(f,p.city):f.state===p.prov; }, pl=p.city?p.city.c:p.prov?PROV_NAME[p.prov]:'', fm=p.q?E.byName(p):[];
      if(!p.q){ l=firms.slice().sort(rank); return {list:l.slice(0,3),total:l.length,title:'LawDB',idle:true}; }
      if(fm.length&&!E.weakNames(p)){ l=fm.map(function(e){ return e.f; }); return {list:l.slice(0,3),total:l.length,title:'"'+raw.trim()+'"'}; }
      if(p.topic||p.lang){ var r=E.listed(p,E.town(p)); if(r&&r.list.length) return {list:r.list.slice(0,3),total:r.list.length,title:'"'+(p.fixed||raw.trim())+'"'}; }
      if(p.kase&&pl){ l=firms.filter(function(f){ return inS(f)&&hasCase(f,p.kase); }); title=BYID[p.kase].label+' in '+pl; if(!l.length){ l=firms.filter(inS); title=pl; } }
      else if(p.kase){ l=firms.filter(function(f){ return hasCase(f,p.kase); }); title=BYID[p.kase].label; }
      else if(pl){ l=firms.filter(inS); title=pl; }
      else { var got={}; l=E.byPerson(p).map(function(h){ return h.f; }).filter(function(f){ return !got[f.slug]&&(got[f.slug]=1); }); title='"'+raw.trim()+'"'; }
      l=l.slice().sort(rank);
      return {list:l.slice(0,3),total:l.length,title:title};
    }
    function tell(raw){ if(opt.onLive) opt.onLive(live(raw),raw); }
    /* ---------- open / close / paint ---------- */
    function sync(){ if(field) field.classList.toggle('has-val',!!input.value); }
    function close(){ box.classList.remove('open'); input.setAttribute('aria-expanded','false'); input.removeAttribute('aria-activedescendant'); active=-1; }
    function paint(html){
      box.innerHTML=html; box.classList.add('open'); input.setAttribute('aria-expanded','true');
      items=[].slice.call(box.querySelectorAll('.ls-i')); active=-1;
      items.forEach(function(el,i){ el.id=(box.id||'ls')+'-o'+i; });
      fit();
    }
    // on a phone the keyboard covers half of the screen: the list ends where the keyboard begins
    function fit(){
      var v=window.visualViewport; if(!v||!box.getBoundingClientRect||window.innerWidth>640){ if(box.style) box.style.maxHeight=''; return; }
      var room=v.offsetTop+v.height-box.getBoundingClientRect().top-10; box.style.maxHeight=room>=180?Math.round(room)+'px':'';
    }
    // and the field moves to the top of the screen, so the answers have room under it
    function lift(){
      if(!field||!field.getBoundingClientRect||window.innerWidth>640||!window.scrollTo) return;
      var bar=document.querySelector('header'), h=bar&&/sticky|fixed/.test(getComputedStyle(bar).position)?bar.getBoundingClientRect().height:0, by=field.getBoundingClientRect().top-h-12;
      if(by>40) window.scrollTo({top:window.pageYOffset+by,behavior:'smooth'});
    }
    function render(){
      sync();
      var raw=input.value.trim(), my=++seq;
      if(!E){ if(!raw) paint(start()); else if(!box.classList.contains('open')) paint('<div class="ls-empty">Searching&hellip;</div>'); } // something to see while the firm list is on its way
      load().then(function(){ if(my!==seq) return; paint(build(raw)); tell(raw); }).catch(function(){ if(my===seq&&raw) close(); });
      if(raw.length<2) return;
      // the lawyers and topics, and the towns: drawn again when they arrive
      if(!E||!E.index) loadIndex().then(function(){ if(E&&E.index&&my===seq&&box.classList.contains('open')){ paint(build(raw)); tell(raw); } });
      if(raw.length>=3&&!placesOK) Promise.all([load(),loadPlaces()]).then(function(){ if(placesOK){ E.places=true; if(my===seq&&document.activeElement===input){ paint(build(raw)); tell(raw); } } }).catch(function(){});
    }
    function setActive(i){
      items.forEach(function(e){ e.classList.remove('is-active'); });
      active=i;
      if(i>=0&&items[i]){ items[i].classList.add('is-active'); input.setAttribute('aria-activedescendant',items[i].id); items[i].scrollIntoView({block:'nearest'}); }
      else input.removeAttribute('aria-activedescendant');
    }
    function pick(q){
      close(); remember(q);
      if(opt.onPick) opt.onPick(q);
      else window.location.href=root+'find-lawyers?q='+encodeURIComponent(q);
    }
    function pickPlace(label,kase){
      close();
      if(opt.onPlace) opt.onPlace(label,kase);
      else window.location.href=root+'find-lawyers?near='+encodeURIComponent(label)+(kase?'&case='+encodeURIComponent(kase):'');
    }
    function fill(q){ input.value=q; input.focus(); input.dispatchEvent(new Event('input',{bubbles:true})); }
    // what the text means, once everything it may need is here (LawdbSearch answer())
    // (a slow connection does not hold the search up: after two and a half seconds it answers with what is here)
    function answer(raw){
      var extra=Promise.all([loadIndex(),loadPlaces().then(function(){ if(E&&placesOK) E.places=true; })]), late=new Promise(function(res){ setTimeout(res,2500); });
      return Promise.race([Promise.all([load(),extra]),late]).then(function(){ return E?E.answer(raw):null; });
    }
    // the Search button (and Enter with nothing chosen): straight to the firm or lawyer that was named, the list in the box when that is the answer, otherwise `run` with a search the results page understands
    // (replace: a search that arrived in the address, ?q=, is not left behind for the Back button to run again)
    function ask(raw,run,replace){
      answer(raw).then(function(a){
        if(a&&a.go){ close(); remember(raw,a.go); if(replace) window.location.replace(root+a.go); else window.location.href=root+a.go; }
        else if(a&&a.stay){ input.focus(); render(); }
        else if(a&&a.near) nearest(a.kase).catch(function(){ run(a.kase?BYID[a.kase].say:raw); });
        else run(a&&a.q||raw);
      },function(){ run(raw); });
    }
    if(input.form&&!opt.onPick) input.form.addEventListener('submit',function(e){ var raw=input.value.trim(); if(!raw) return; e.preventDefault(); ask(raw,pick); });
    function locateMe(){
      var k=here(); if(k) return Promise.resolve({lat:k.lat,lng:k.lng});
      return new Promise(function(res,rej){
        if(!navigator.geolocation) return rej();
        navigator.geolocation.getCurrentPosition(function(pos){ res({lat:pos.coords.latitude,lng:pos.coords.longitude}); },function(){ rej(); },{timeout:9000,maximumAge:600000});
      });
    }
    /* "Lawyers near me": the lawyers closest to where the person is, whatever town that is. The spot stays in this browser tab (sessionStorage), never in the address. */
    function nearest(kase){
      return locateMe().then(function(pos){
        close();
        if(opt.onNear){ opt.onNear(pos,kase); return; }
        if(!here()){ try{ sessionStorage.setItem('lawdb.near',JSON.stringify({lat:Math.round(pos.lat*1000)/1000,lng:Math.round(pos.lng*1000)/1000,t:Date.now()})); }catch(e){} }
        window.location.href=root+'find-lawyers?near=me'+(kase?'&case='+encodeURIComponent(kase):'');
      });
    }
    function near(row){
      var sm=row.querySelector('small');
      if(!here()) sm.textContent='Finding where you are\u2026';
      nearest(row.getAttribute('data-case')||null).catch(function(){ sm.textContent='Location is off. No problem, type your town instead.'; });
    }

    box.addEventListener('mousedown',function(e){ if(e.target.closest&&e.target.closest('.ls-i,.ls-clear')) e.preventDefault(); });
    box.addEventListener('click',function(e){
      if(e.target.closest&&e.target.closest('.ls-clear')){ e.preventDefault(); try{ sessionStorage.removeItem(RECENT); }catch(x){} render(); return; }
      var o=e.target.closest&&e.target.closest('.ls-i'); if(!o) return;
      var k=o.getAttribute('data-k');
      if(k==='firm'){ var b=o.querySelector('b span')||o.querySelector('b'); remember(o.getAttribute('aria-label')||(b?b.textContent:''),String(o.getAttribute('href')).slice(root.length)); return; }
      if(k==='ai'){ close(); if(!window.__lawdbAI) return; e.preventDefault(); return; } // ai-search.js opens the chat (data-open-ai)
      e.preventDefault();
      if(k==='near') near(o);
      else if(k==='more'){ all=true; paint(build(input.value.trim())); }
      else if(k==='place') pickPlace(o.getAttribute('data-place'),o.getAttribute('data-case')||null);
      else if(k==='fill') fill(o.getAttribute('data-q'));
      else pick(o.getAttribute('data-q'));
    });
    input.addEventListener('input',function(){ all=false; render(); });
    input.addEventListener('focus',function(){ load().catch(function(){}); render(); lift(); });
    if(window.visualViewport&&window.visualViewport.addEventListener) window.visualViewport.addEventListener('resize',function(){ if(box.classList.contains('open')) fit(); });
    input.addEventListener('keydown',function(e){
      var open=box.classList.contains('open');
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault(); if(!open){ render(); return; }
        if(!items.length) return;
        setActive(e.key==='ArrowDown'?(active+1)%items.length:(active<=0?items.length-1:active-1));
      } else if(e.key==='Enter'){
        if(open&&active>=0){ e.preventDefault(); items[active].click(); return; }
        var raw=input.value.trim();
        if(open&&raw&&items.length&&E){
          var a=E.answer(raw), p=E.parse(raw);
          if(a){
            e.preventDefault();
            if(a.go){ close(); remember(raw,a.go); window.location.href=root+a.go; } else if(a.q) pick(a.q); else if(a.near){ var nr=items.filter(function(el){ return el.getAttribute('data-k')==='near'; })[0]; if(nr) near(nr); else nearest(a.kase).catch(function(){}); }
            return;
          }
          if(!p.kase&&!p.city&&!p.prov){ var first=items.filter(function(el){ return el.getAttribute('data-k')!=='near'&&el.getAttribute('data-k')!=='ai'; })[0]; if(first){ e.preventDefault(); first.click(); } }
          else if(p.kase&&!p.city&&!p.prov){ var pl=items.filter(function(el){ return el.getAttribute('data-k')==='place'; })[0]; if(pl){ e.preventDefault(); pl.click(); } }
        }
      } else if(e.key==='Escape'){ close(); }
    });
    document.addEventListener('click',function(e){
      if(e.target===input||box.contains(e.target)||(clearBtn&&clearBtn.contains(e.target))||!document.contains(e.target)) return; // a row that was just drawn over is not "outside"
      close();
    });
    if(clearBtn){
      clearBtn.addEventListener('mousedown',function(e){ e.preventDefault(); });
      clearBtn.addEventListener('click',function(){ input.value=''; input.focus(); input.dispatchEvent(new Event('input',{bubbles:true})); });
    }
    /* e.g. "family lawyer in Dallas": the example in the box is the visitor's own city once they have shared where they are */
    function localPlaceholder(){
      if(opt.placeholder===false||!here()) return;
      load().then(function(){
        var nc=nearestCity(); if(!nc) return;
        if(input.getAttribute('data-ls-ph')===null) input.setAttribute('data-ls-ph',input.getAttribute('placeholder')||'');
        if(!/^e\.g\./i.test(input.getAttribute('data-ls-ph'))) return;
        var c={c:nc.c,p:nc.p}, best=CASES.map(function(k){ return {k:k,n:cnt(function(f){ return inCity(f,c)&&hasCase(f,k.id); })}; }).sort(function(a,b){ return b.n-a.n; })[0];
        if(best&&best.n>0) input.setAttribute('placeholder','e.g. '+best.k.say+' in '+nc.c);
        if(box.classList.contains('open')&&!input.value.trim()) render();
      }).catch(function(){});
    }
    window.addEventListener('lawdb:location',localPlaceholder);
    localPlaceholder();
    sync();
    opt.api={ load:load, close:close, render:render, setVal:fill, live:live, answer:answer, ask:ask };
    return opt.api;
  };
})();
