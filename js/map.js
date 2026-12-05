/* Kaart (Leaflet + OpenStreetMap). Eén kaart, gedeeld door Ontdek en Wandel. */
import { esc } from './ui.js';
import { PROVIDER } from './routing.js';

export function createMap(elId, mapEl) {
  /* global L */
  const map = L.map(elId, { zoomControl: false, scrollWheelZoom: false, minZoom: 12, maxZoom: 19, maxBounds: [[52.30, 4.80], [52.45, 5.02]], tap: false }).setView([52.3695, 4.9070], 15);
  map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  // Standaard OSM-tegels, via CSS (.nacht) donker gemaakt. Tegelbeleid OSMF: attributie, geen bulk-downloads.
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: 'nacht',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers · <a href="https://www.openstreetmap.org/fixthemap">verbeter de kaart</a>',
  }).addTo(map);
  map.attributionControl.addAttribution(PROVIDER.attributie);
  const layers = {
    route: L.layerGroup().addTo(map),
    walk: L.layerGroup().addTo(map),
    poi: L.layerGroup().addTo(map),
    pin: L.layerGroup().addTo(map),
    me: L.layerGroup().addTo(map),
  };
  // Scrollwiel pas na klik of focus, zodat de pagina gewoon scrolt.
  map.on('focus click', () => map.scrollWheelZoom.enable());
  map.on('blur', () => map.scrollWheelZoom.disable());
  mapEl.addEventListener('mouseleave', () => { if (document.activeElement !== map.getContainer()) map.scrollWheelZoom.disable(); });
  new ResizeObserver(() => map.invalidateSize()).observe(mapEl);
  return { map, layers };
}

export function drawPOI(layer, POI, INFO, startEnd = {}) {
  layer.clearLayers();
  const mk = (p, cls, txt, title, size) => L.marker(p, { title, alt: title, keyboard: false, icon: L.divIcon({ className: 'poi ' + cls, html: txt, iconSize: size }) }).addTo(layer);
  for (const x of POI) mk(x.p, x.k === 'cs' ? 'cs' : 'm', x.k === 'cs' ? 'CS' : 'M', x.n, x.k === 'cs' ? [30, 22] : [22, 22]);
  for (const x of INFO) mk(x.p, 'i', 'i', x.n, [22, 22]);
  if (startEnd.start) mk(startEnd.start, 'start', '', 'Startpunt', [16, 16]);
}

export function pinIcon({ label, color, sel, seen, next, off, photo }) {
  if (photo) {
    const d = sel || next ? 54 : 44;
    return L.divIcon({ className: 'pin', iconSize: [d, d],
      html: `<span class="pp${sel ? ' sel' : ''}" style="--c:${color}"><img src="${esc(photo)}" alt=""></span><b class="pb${seen ? ' s' : ''}" style="--c:${color}">${label}</b>` });
  }
  const d = sel || next ? 32 : 26;
  return L.divIcon({ className: 'pin', iconSize: [d, d],
    html: `<span class="pn${sel ? ' sel' : ''}${seen ? ' s' : ''}${next ? ' nx' : ''}${off ? ' off' : ''}" style="--c:${color}">${label}</span>` });
}

/** Blauwe GPS-stip met nauwkeurigheidscirkel. */
export function createMe(layer) {
  let dot = null, acc = null;
  return {
    show(fix) {
      const ll = L.latLng(fix.p[0], fix.p[1]);
      if (!dot) {
        acc = L.circle(ll, { radius: fix.acc || 0, color: '#4aa3ff', weight: 1, fillColor: '#4aa3ff', fillOpacity: 0.12, interactive: false }).addTo(layer);
        dot = L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#2f8cff', fillOpacity: 1, interactive: false }).addTo(layer);
      } else { dot.setLatLng(ll); acc.setLatLng(ll).setRadius(fix.acc || 0); }
    },
    hide() { layer.clearLayers(); dot = acc = null; },
  };
}
