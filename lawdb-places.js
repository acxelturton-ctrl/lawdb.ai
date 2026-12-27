/* LawDB places: turns a town people type ("Orlando", "Naples, FL", "Fort Myers") into a spot on the map, and finds the firms nearest to a spot.
   Shared by the home page search, the Find Your Lawyer page and the map search box, so a place with no firm of its own never ends in "no match".
   LawdbPlaces.load(root)            -> Promise of the API; fetches places.json once the first time a place is needed
   LawdbPlaces.ready()               -> true once places.json has been read
   LawdbPlaces.find(text)            -> [{ name, prov, lat, lng, pop, label }] exact matches, the place with the most people first ("Naples, FL" picks the state)
   LawdbPlaces.suggest(text, max)    -> places whose name starts with what was typed so far, biggest first
   LawdbPlaces.nearest(firms, lat, lng, { caseId, max, minCase, featKm }) -> { list: [{ f, km }], widened, closest } the closest firms, nearest first (with featKm: Featured firms within that many km come first); when fewer than
                                       `minCase` firms of the practice area are within 150 km, every kind of firm is listed and `widened` is true
   Place names come from the firms we list (see tools/us-data/build_places.py). */
(function(root){
  'use strict';
  var PROV = {"alabama": "AL", "al": "AL", "alaska": "AK", "ak": "AK", "arizona": "AZ", "az": "AZ", "arkansas": "AR", "ar": "AR", "california": "CA", "ca": "CA", "colorado": "CO", "co": "CO", "connecticut": "CT", "ct": "CT", "delaware": "DE", "de": "DE", "district of columbia": "DC", "dc": "DC", "florida": "FL", "fl": "FL", "georgia": "GA", "ga": "GA", "hawaii": "HI", "hi": "HI", "idaho": "ID", "id": "ID", "illinois": "IL", "il": "IL", "indiana": "IN", "in": "IN", "iowa": "IA", "ia": "IA", "kansas": "KS", "ks": "KS", "kentucky": "KY", "ky": "KY", "louisiana": "LA", "la": "LA", "maine": "ME", "me": "ME", "maryland": "MD", "md": "MD", "massachusetts": "MA", "ma": "MA", "michigan": "MI", "mi": "MI", "minnesota": "MN", "mn": "MN", "mississippi": "MS", "ms": "MS", "missouri": "MO", "mo": "MO", "montana": "MT", "mt": "MT", "nebraska": "NE", "ne": "NE", "nevada": "NV", "nv": "NV", "new hampshire": "NH", "nh": "NH", "new jersey": "NJ", "nj": "NJ", "new mexico": "NM", "nm": "NM", "new york": "NY", "ny": "NY", "north carolina": "NC", "nc": "NC", "north dakota": "ND", "nd": "ND", "ohio": "OH", "oh": "OH", "oklahoma": "OK", "ok": "OK", "oregon": "OR", "or": "OR", "pennsylvania": "PA", "pa": "PA", "rhode island": "RI", "ri": "RI", "south carolina": "SC", "sc": "SC", "south dakota": "SD", "sd": "SD", "tennessee": "TN", "tn": "TN", "texas": "TX", "tx": "TX", "utah": "UT", "ut": "UT", "vermont": "VT", "vt": "VT", "virginia": "VA", "va": "VA", "washington": "WA", "wa": "WA", "west virginia": "WV", "wv": "WV", "wisconsin": "WI", "wi": "WI", "wyoming": "WY", "wy": "WY", "washington dc": "DC", "d c": "DC", "washington d c": "DC"};
  var list = null, byName = null, pending = null;

  function norm(s){
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[.,'’]/g, ' ').replace(/[-_\/]/g, ' ')
      .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\bsaint\b/g, 'st').replace(/\bsainte\b/g, 'ste');
  }
  function km(a, b, c, d){
    var t = Math.PI / 180, x = Math.sin((c - a) * t / 2) * Math.sin((c - a) * t / 2) + Math.cos(a * t) * Math.cos(c * t) * Math.sin((d - b) * t / 2) * Math.sin((d - b) * t / 2);
    return 2 * 6371 * Math.asin(Math.sqrt(x));
  }
  function build(rows){
    list = rows.map(function(r){ return { name: r[0], prov: r[1], lat: r[2], lng: r[3], pop: r[4], n: norm(r[0]), label: r[0] + ', ' + r[1] }; });
    byName = {};
    list.forEach(function(p){ (byName[p.n] = byName[p.n] || []).push(p); });
    return api;
  }
  function load(base){
    if(pending) return pending;
    pending = fetch((base || '') + 'places.json').then(function(r){ return r.json(); }).then(function(j){ return build(j.places || []); }).catch(function(e){ pending = null; throw e; });
    return pending;
  }

  // "naples", "naples, fl", "naples florida" -> { n: 'naples', prov: 'FL' | null }
  function split(text){
    var raw = String(text == null ? '' : text), prov = null, n;
    var comma = raw.lastIndexOf(',');
    if(comma > 0){ var tail = norm(raw.slice(comma + 1)); if(PROV[tail]){ prov = PROV[tail]; raw = raw.slice(0, comma); } }
    n = norm(raw);
    if(!prov){
      var words = Object.keys(PROV).sort(function(a, b){ return b.length - a.length; });
      for(var i = 0; i < words.length; i++){
        var w = words[i];
        if(w.length === 2 && n.split(' ').length < 2) continue; // a lone "on" or "bc" is not a place
        if(n.length > w.length + 1 && n.slice(-(w.length + 1)) === ' ' + w){ prov = PROV[w]; n = n.slice(0, -(w.length + 1)).trim(); break; }
      }
    }
    return { n: n, prov: prov };
  }
  function bySize(a, b){ return (b.pop - a.pop) || a.name.localeCompare(b.name); }

  function find(text){
    if(!list) return [];
    var s = split(text), hit = (byName[s.n] || []).slice();
    if(s.prov){ var same = hit.filter(function(p){ return p.prov === s.prov; }); if(same.length) hit = same; }
    return hit.sort(bySize);
  }
  function suggest(text, max){
    if(!list) return [];
    var s = split(text); if(s.n.length < 2) return [];
    var out = list.filter(function(p){
      if(s.prov && p.prov !== s.prov) return false;
      return p.n.indexOf(s.n) === 0 || (s.n.length >= 4 && p.n.indexOf(' ' + s.n) !== -1);
    });
    out.sort(function(a, b){ return ((a.n === s.n ? 0 : a.n.indexOf(s.n) === 0 ? 1 : 2) - (b.n === s.n ? 0 : b.n.indexOf(s.n) === 0 ? 1 : 2)) || bySize(a, b); });
    return out.slice(0, max || 4);
  }

  function nearest(firms, lat, lng, opt){
    opt = opt || {};
    var max = opt.max || 40, minCase = opt.minCase == null ? 3 : opt.minCase, kase = opt.caseId || null;
    var all = [];
    (firms || []).forEach(function(f){ if(typeof f.lat === 'number' && typeof f.lng === 'number') all.push({ f: f, km: km(lat, lng, f.lat, f.lng) }); });
    all.sort(function(a, b){ return a.km - b.km; });
    // Featured firms within `featKm` always make the list, at its top; the nearest others fill the rest
    function take(arr){
      var ft = opt.featKm ? arr.filter(function(x){ return x.f.featured && x.km <= opt.featKm; }) : [];
      return ft.concat(arr.filter(function(x){ return ft.indexOf(x) < 0; })).slice(0, max);
    }
    if(!kase) return { list: take(all), widened: false, closest: all[0] || null };
    var of = all.filter(function(x){ return (x.f.caseTypes || []).indexOf(kase) !== -1; });
    var close = of.filter(function(x){ return x.km <= 150; });
    if(close.length >= minCase) return { list: take(of), widened: false, closest: of[0] };
    return { list: take(all), widened: true, closest: all[0] || null };
  }

  var api = { load: load, ready: function(){ return !!list; }, build: build, find: find, suggest: suggest, nearest: nearest, norm: norm, km: km, split: split };
  if(typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LawdbPlaces = api;
})(typeof window !== 'undefined' ? window : this);
