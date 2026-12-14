/* LawDB map look (like the Google Maps look of MSPdatabase, 13 December 2026): light grey land, soft green parks, light blue water, white roads with golden highways, grey labels.
   LawdbMapStyle.load(name) fetches an OpenFreeMap style ("bright" or "liberty"), recolours it and resolves with the style object to give to MapLibre.
   If the style cannot be fetched it resolves with the plain style address, so a map still draws. The credit shown under the map is just the two the data licences require (see credit()). */
(function(){
  var BASE = 'https://tiles.openfreemap.org/styles/';
  var C = {
    land: '#f5f5f2', water: '#aad3ee', waterTxt: '#4f87b5',
    park: '#cde9c1', wood: '#bfe0b0', grass: '#d7eecb', wet: '#c8e6dd', sand: '#f1ebd2', res: '#f5f5f2', school: '#efe9d6', hospital: '#f7e3df', cemetery: '#d3e7cb',
    building: '#e7e5df', road: '#ffffff', roadCasing: '#d9dcdf', major: '#fff7d6', majorCasing: '#e4dba7', motorway: '#f9c859', motorwayCasing: '#e0a63a', path: '#f0eee6', rail: '#cfd2d6',
    text: '#3c4043', poi: '#5f6368', boundary: '#b8bdc2'
  };

  function recolor(style){
    (style.layers || []).forEach(function(l){
      var id = l.id, t = l.type, sl = l['source-layer'] || '', p = l.paint = l.paint || {};
      if(t === 'background'){ p['background-color'] = C.land; return; }
      if(t === 'raster'){ p['raster-opacity'] = ['interpolate', ['linear'], ['zoom'], 0, 0.55, 6, 0.4, 8, 0]; p['raster-saturation'] = 0.2; return; }
      if(t === 'fill'){
        if(sl === 'water') p['fill-color'] = C.water;
        else if(sl === 'park') p['fill-color'] = C.park;
        else if(sl === 'landcover'){ p['fill-color'] = /wood/.test(id) ? C.wood : /grass/.test(id) ? C.grass : /wet/.test(id) ? C.wet : /sand/.test(id) ? C.sand : /ice/.test(id) ? '#ffffff' : C.grass; }
        else if(sl === 'landuse'){ p['fill-color'] = /school/.test(id) ? C.school : /hospital/.test(id) ? C.hospital : /cemetery/.test(id) ? C.cemetery : /pitch|track|park|garden|playground|zoo/.test(id) ? C.park : C.res; }
        else if(sl === 'building'){ p['fill-color'] = C.building; p['fill-opacity'] = 0.6; }
        return;
      }
      if(t === 'fill-extrusion'){ p['fill-extrusion-color'] = C.building; p['fill-extrusion-opacity'] = 0.55; return; }
      if(t === 'line'){
        if(sl === 'waterway'){ p['line-color'] = C.water; return; }
        if(sl === 'park'){ p['line-color'] = '#b7dba9'; return; }
        if(sl === 'boundary'){ p['line-color'] = C.boundary; return; }
        if(sl === 'transportation'){
          var casing = /casing/.test(id);
          if(/rail|transit/.test(id)){ p['line-color'] = C.rail; return; }
          if(/path|pedestrian/.test(id)){ p['line-color'] = C.path; return; }
          if(/motorway/.test(id)) p['line-color'] = casing ? C.motorwayCasing : C.motorway;
          else if(/trunk|primary/.test(id)) p['line-color'] = casing ? C.majorCasing : C.major;
          else p['line-color'] = casing ? C.roadCasing : C.road;
        }
        return;
      }
      if(t === 'symbol'){
        var col = sl === 'water_name' || sl === 'waterway' ? C.waterTxt : sl === 'poi' || sl === 'transportation_name' || sl === 'aerodrome_label' ? C.poi : C.text;
        p['text-color'] = col; p['text-halo-color'] = 'rgba(255,255,255,0.92)'; p['text-halo-width'] = 1.4;
      }
    });
    return style;
  }
  // The credit under the map. OpenStreetMap's licence and OpenMapTiles require "© OpenMapTiles, Data from OpenStreetMap" and it stays. OpenFreeMap, which serves the tiles, says its own
  // name is optional ("You do not need to display the OpenFreeMap part, but it is nice if you do"), so the style carries just the two required credits, which MapLibre then shows.
  var CREDIT = '<a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">&copy; OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  function credit(style){
    Object.keys(style.sources || {}).forEach(function(k){ if(style.sources[k] && style.sources[k].type === 'vector') style.sources[k].attribution = CREDIT; });
    return style;
  }
  var cache = {};
  window.LawdbMapStyle = {
    colors: C,
    load: function(name){
      name = name || 'bright';
      if(!cache[name]) cache[name] = fetch(BASE + name).then(function(r){ if(!r.ok) throw new Error('style ' + r.status); return r.json(); }).then(recolor).then(credit).catch(function(){ return BASE + name; });
      return cache[name];
    }
  };
})();
