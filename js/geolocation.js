/* GPS via de Geolocation API. Alleen actief tijdens een wandeling of als je zelf "mijn locatie" aanzet.
   Er wordt niets opgeslagen: alleen de laatste positie in het geheugen.
   Mobiele browsers geven op de achtergrond of bij een vergrendeld scherm vaak geen updates;
   daarom wordt het volgen hervat zodra de pagina weer zichtbaar wordt.

   status: 'uit' | 'zoeken' | 'actief' | 'geweigerd' | 'onbeschikbaar'                              */

export function createGeo({ onFix, onStatus }) {
  let id = null, want = false, status = 'uit', last = null, lastAt = 0;
  const set = (s, extra) => { status = s; onStatus && onStatus(s, extra); };

  function start() {
    want = true;
    if (!('geolocation' in navigator)) return set('onbeschikbaar');
    if (id != null) return;
    set('zoeken');
    id = navigator.geolocation.watchPosition(
      (pos) => {
        last = { p: [pos.coords.latitude, pos.coords.longitude], acc: pos.coords.accuracy, t: pos.timestamp || Date.now() };
        lastAt = Date.now();
        if (status !== 'actief') set('actief');
        onFix && onFix(last);
      },
      (err) => {
        if (err.code === 1) { stopWatch(); want = false; set('geweigerd'); }
        else if (status !== 'actief') set('zoeken', { fout: err.code === 3 ? 'traag' : 'onbekend' });
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
  }
  function stopWatch() { if (id != null) { navigator.geolocation.clearWatch(id); id = null; } }
  function stop() { want = false; stopWatch(); last = null; set('uit'); }

  // Na terugkomen uit de achtergrond: opnieuw starten, want sommige browsers laten de watch stilvallen.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && want) { stopWatch(); start(); }
  });

  /** Eén positie ophalen (met tijdslimiet), zonder te blijven volgen. */
  function once(timeout = 10000) {
    return new Promise((res, rej) => {
      if (!('geolocation' in navigator)) return rej(Object.assign(new Error('onbeschikbaar'), { code: 2 }));
      if (last && Date.now() - lastAt < 15000) return res(last);
      navigator.geolocation.getCurrentPosition(
        (pos) => res({ p: [pos.coords.latitude, pos.coords.longitude], acc: pos.coords.accuracy, t: Date.now() }),
        rej, { enableHighAccuracy: true, maximumAge: 10000, timeout },
      );
    });
  }

  /** Is toestemming al gegeven? (zodat we na herladen zonder extra tik kunnen hervatten) */
  async function granted() {
    try { return (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch { return false; }
  }

  return { start, stop, once, granted, get status() { return status; }, get last() { return last; }, get on() { return want; } };
}
