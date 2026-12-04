/* Kaart, routes, logboek en foto's. Draait zonder server: alles wordt in de browser bewaard. */
{
const hav=(a,b)=>{const R=6371000,r=Math.PI/180,dla=(b[0]-a[0])*r,dlo=(b[1]-a[1])*r;const h=Math.sin(dla/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dlo/2)**2;return 2*R*Math.asin(Math.sqrt(h))};
const len=a=>a.reduce((s,p,i)=>i?s+hav(a[i-1],p):0,0);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);

const metro=[['Waterlooplein',[52.3672,4.9022]],['Weesperplein',[52.3612,4.9078]],['Nieuwmarkt',[52.3725,4.9002]]];
const infoPt=[52.3679,4.9002],infoCS=[52.3780,4.9022];


R.forEach(r=>r.m=len(r.p));

/* ---------- state ---------- */
const LK='alf15-state';
const blank=()=>({seen:{},stars:{},notes:{},pos:{},photos:{},custom:[],ts:0});
const clean=o=>{const s=blank();if(!o||typeof o!=='object')return s;
 for(const k of ['seen','stars','notes','pos'])if(o[k]&&typeof o[k]==='object')s[k]={...o[k]};
 if(o.photos&&typeof o.photos==='object')for(const k in o.photos){const v=o.photos[k];if(Array.isArray(v)){const ok=v.filter(x=>typeof x==='string'&&(/^[A-Za-z0-9_.:-]{1,200}$/.test(x)||/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/.test(x))).slice(0,12);if(ok.length)s.photos[k]=ok}}
 if(Array.isArray(o.custom))s.custom=o.custom.filter(c=>c&&typeof c.id==='string').map(c=>({id:c.id,t:String(c.t||'Eigen kunstwerk').slice(0,120),a:String(c.a||'').slice(0,120),d:String(c.d||'').slice(0,1000)}));
 for(const k in s.pos){const v=s.pos[k];if(!Array.isArray(v)||v.length!==2||!isFinite(v[0])||!isFinite(v[1]))delete s.pos[k]}
 s.ts=+o.ts||0;return s};
let S=blank();try{S=clean(JSON.parse(localStorage.getItem(LK)))}catch(e){}
let dbRef=null,writing=false,dirty=false,tmr=0;
function save(){S.ts=Date.now();try{localStorage.setItem(LK,JSON.stringify(S))}catch(e){}
 if(dbRef){dirty=true;clearTimeout(tmr);tmr=setTimeout(flush,800)}}
async function flush(){if(!dbRef||writing||!dirty)return;writing=true;dirty=false;
 try{const c=JSON.parse(JSON.stringify(S));if(JSON.stringify(c).length>200000)for(const k in c.photos)c.photos[k]=c.photos[k].filter(x=>!x.startsWith('data:'));await dbRef.set(c);$('sync').textContent='Opgeslagen in je account, alleen voor jou zichtbaar'}
 catch(e){$('sync').textContent='Kon niet naar je account schrijven; opgeslagen op dit apparaat';if(e&&e.code==='invalid_argument')dbRef=null}
 writing=false;if(dirty)flush()}

const all=()=>ART.concat(S.custom.map(c=>({...c,custom:true,l:'Door jou toegevoegd',p:null,st:'eigen'})));
const posOf=a=>S.pos[a.id]||a.p||null;
const phUrl=v=>v.startsWith('data:')?v:'/_blob/'+v;
const ph1=id=>(S.photos[id]||[])[0];
let assets=null,uploading=0;
function shrink(file,max,q){return new Promise((res,rej)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{const k=Math.min(1,max/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.round(im.naturalWidth*k);c.height=Math.round(im.naturalHeight*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);URL.revokeObjectURL(u);c.toBlob(b=>b?res(b):rej(new Error('blob')),'image/jpeg',q)};im.onerror=()=>{URL.revokeObjectURL(u);rej(new Error('img'))};im.src=u})}
const toData=b=>new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result);f.readAsDataURL(b)});
async function addPhotos(id,files){
 uploading+=files.length;if(openId===id)openSheet(id);
 for(const f of files){try{
  let v;if(assets){const b=await shrink(f,1400,0.82);const r=await assets.upload(b);v=r.id}else{v=await toData(await shrink(f,420,0.72))}
  (S.photos[id]=S.photos[id]||[]).push(v);save();
 }catch(e){}uploading--;}
 renderList();drawOverlay();if(openId===id)openSheet(id);
}
let pickFor=null;
$('fileIn').addEventListener('change',e=>{const fs=[...e.target.files].filter(f=>f.type.startsWith('image/'));e.target.value='';if(pickFor&&fs.length)addPhotos(pickFor,fs)});
$('lb').addEventListener('click',()=>$('lb').classList.remove('open'));
const status=a=>S.pos[a.id]?(a.p?'Door jou verplaatst':'Door jou op de kaart gezet'):a.custom?'Eigen toevoeging, nog zonder plek':'Plek volgens de gratis routekaart van Mokum Tour';

/* ---------- map (Leaflet + OpenStreetMap/CARTO) ---------- */
const mapEl=$('map');
let cur=(()=>{try{return localStorage.getItem('alf-route')||'A'}catch(e){return 'A'}})();
let placing=null,openId=null,filt='all';
const map=L.map('lmap',{zoomControl:false,scrollWheelZoom:false,minZoom:12,maxZoom:19,maxBounds:[[52.30,4.80],[52.45,5.02]],tap:false}).setView([52.3695,4.9070],15);
map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
/* Standaard OSM-tegels, via CSS (.nacht) donker gemaakt. CARTO dark_all vraagt sinds 2026 een API-sleutel. */
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,className:'nacht',
 attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-bijdragers'}).addTo(map);
const routeL=L.layerGroup().addTo(map),poiL=L.layerGroup().addTo(map),pinL=L.layerGroup().addTo(map),meL=L.layerGroup().addTo(map);
/* scrollwiel alleen na focus, zodat de pagina gewoon scrolt */
map.on('focus click',()=>map.scrollWheelZoom.enable());
map.on('blur',()=>map.scrollWheelZoom.disable());
mapEl.addEventListener('mouseleave',()=>{if(document.activeElement!==map.getContainer())map.scrollWheelZoom.disable()});

function drawPOI(){
 const mk=(p,cls,txt,title)=>L.marker(p,{title,alt:title,keyboard:false,icon:L.divIcon({className:'poi '+cls,html:txt,iconSize:cls==='cs'?[30,22]:[22,22]})});
 metro.forEach(([t,p])=>mk(p,'m','M','Metro '+t).addTo(poiL));
 mk(infoPt,'i','i','Infopunt Amstel 1').addTo(poiL);
 mk(infoCS,'i','i','Infopunt Centraal (Middenkom)').addTo(poiL);
 mk(CS,'cs','CS','Centraal Station').addTo(poiL);
}
function drawRoutes(){
 routeL.clearLayers();
 const order=[...R.filter(r=>r.id!==cur),R.find(r=>r.id===cur)];
 order.forEach(r=>{const on=r.id===cur;
  L.polyline(r.p,{color:r.c,weight:on?10:4,opacity:on?0.3:0.25,interactive:false,lineCap:'round',lineJoin:'round'}).addTo(routeL);
  if(on)L.polyline(r.p,{color:r.c,weight:4,opacity:1,dashArray:'10 8',className:'glow',interactive:false,lineCap:'round',lineJoin:'round'}).addTo(routeL)});
}
function pinIcon(a,i){
 const seen=S.seen[a.id],sel=a.id===openId,col=seen?'#3c5a5e':'#ff5c8a',ph=ph1(a.id),lab=seen?'✓':i+1;
 if(ph){const d=sel?54:44;return L.divIcon({className:'pin',iconSize:[d,d],
  html:`<span class="pp${sel?' sel':''}" style="--c:${col}"><img src="${esc(phUrl(ph))}" alt=""></span><b class="pb${seen?' s':''}" style="--c:${col}">${lab}</b>`})}
 const d=sel?32:26;return L.divIcon({className:'pin',iconSize:[d,d],html:`<span class="pn${sel?' sel':''}${seen?' s':''}" style="--c:${col}">${lab}</span>`});
}
function drawOverlay(){
 pinL.clearLayers();
 all().forEach((a,i)=>{const p=posOf(a);if(!p)return;
  L.marker(p,{icon:pinIcon(a,i),title:(i+1)+'. '+a.t+(S.seen[a.id]?' (gezien)':''),alt:a.t,riseOnHover:true,zIndexOffset:a.id===openId?1000:0})
   .on('click',e=>{if(placing)return map.fire('click',{latlng:e.latlng});openSheet(a.id);mapEl.scrollIntoView({behavior:'smooth',block:'start'})}).addTo(pinL)});
 nearest();
}
// Centreert p in het deel van de kaart dat zichtbaar is. Op telefoons ligt het kunstwerkpaneel over de onderkant
// van de kaart, dus dan komt p midden in de strook tussen bovenrand en paneel. Na het (vloeiende) scrollen naar de
// kaart verschuift die strook, dus dan nog één keer bijstellen.
let reCenter=null;
function centerOn(p,again){
 const z=Math.max(map.getZoom(),16),sh=$('sheet'),m=mapEl.getBoundingClientRect();let dy=0;
 if(sh.classList.contains('open')&&innerWidth<=860){
  const top=Math.max(m.top,0),bot=Math.min(m.bottom,innerHeight-sh.offsetHeight);
  if(bot>top+40)dy=(top+bot)/2-(m.top+m.height/2);
 }
 map.setView(map.unproject(map.project(p,z).subtract([0,dy]),z),z,{animate:true});
 if(!again){clearTimeout(reCenter&&reCenter.t);const go=()=>{if(!reCenter)return;const q=reCenter.p;clearTimeout(reCenter.t);reCenter=null;removeEventListener('scrollend',go);if(openId)centerOn(q,true)};
  reCenter={p,t:setTimeout(go,800)};addEventListener('scrollend',go,{once:true})}
}
function fitRoute(r){map.fitBounds(L.latLngBounds(r.p),{padding:[24,24]})}
function fitAll(){const ps=all().map(posOf).filter(Boolean);if(ps.length)map.fitBounds(L.latLngBounds(ps),{padding:[24,24]})}
map.on('click',e=>{
 if(!placing)return;
 S.pos[placing]=[+e.latlng.lat.toFixed(5),+e.latlng.lng.toFixed(5)];save();
 const id=placing;placing=null;mapEl.classList.remove('placing');renderList();openSheet(id);mapEl.scrollIntoView({behavior:'smooth',block:'start'});
});

/* ---------- mijn locatie ---------- */
let me=null,watching=false,firstFix=false,meDot=null,meAcc=null,nearId=null;
const fmtD=m=>m<950?Math.round(m/10)*10+' m':(m/1000).toFixed(1).replace('.',',')+' km';
function toast(html,id){const t=$('near');nearId=id||null;t.innerHTML=html;t.hidden=!html;t.classList.toggle('link',!!id)}
function nearest(){
 if(!me)return;const A=all();let best=null;
 A.forEach((a,i)=>{const p=posOf(a);if(!p||S.seen[a.id])return;const d=hav(me,p);if(!best||d<best.d)best={a,i,d}});
 toast(best?`<span>Dichtstbij nog te zien:</span> <b>${best.i+1}. ${esc(best.a.t)}</b> · ${fmtD(best.d)}`:'Je hebt alles op de kaart gezien!',best&&best.a.id);
}
function stopLocate(){map.stopLocate();watching=false;me=null;meL.clearLayers();meDot=meAcc=null;toast('');$('loc').setAttribute('aria-pressed','false')}
$('loc').onclick=()=>{
 if(watching)return stopLocate();
 if(!('geolocation' in navigator))return toast('Je browser kan je locatie niet bepalen.');
 watching=true;firstFix=true;$('loc').setAttribute('aria-pressed','true');toast('Locatie zoeken…');
 map.locate({watch:true,enableHighAccuracy:true,setView:false,maximumAge:10000});
};
map.on('locationfound',e=>{
 me=[e.latlng.lat,e.latlng.lng];
 if(!meDot){meAcc=L.circle(e.latlng,{radius:e.accuracy,color:'#4aa3ff',weight:1,fillColor:'#4aa3ff',fillOpacity:0.12,interactive:false}).addTo(meL);
  meDot=L.circleMarker(e.latlng,{radius:8,color:'#fff',weight:3,fillColor:'#2f8cff',fillOpacity:1,interactive:false}).addTo(meL)}
 else{meDot.setLatLng(e.latlng);meAcc.setLatLng(e.latlng).setRadius(e.accuracy)}
 if(firstFix){firstFix=false;if(map.options.maxBounds&&L.latLngBounds(map.options.maxBounds).contains(e.latlng))map.setView(e.latlng,Math.max(map.getZoom(),16))}
 nearest();
});
map.on('locationerror',e=>{const msg=e.code===1?'Geen toestemming voor je locatie. Sta het toe in je browser en probeer opnieuw.':'Je locatie is nu niet te bepalen.';stopLocate();toast(esc(msg))});
$('near').addEventListener('click',()=>{if(nearId){openSheet(nearId);mapEl.scrollIntoView({behavior:'smooth',block:'start'})}});

const ll=p=>p[0].toFixed(5)+','+p[1].toFixed(5);
function gmaps(r){
 const inner=r.p.slice(1,-1),n=Math.min(8,inner.length),w=[];
 for(let i=0;i<n;i++)w.push(ll(inner[Math.round((i+0.5)*inner.length/n-0.5)]));
 return 'https://www.google.com/maps/dir/?api=1&travelmode=walking&origin='+ll(r.p[0])+'&destination='+ll(r.p[r.p.length-1])+'&waypoints='+encodeURIComponent(w.join('|'));
}
function renderRoute(){
 const r=R.find(x=>x.id===cur),km=(r.m/1000).toFixed(1).replace('.',','),min=Math.round(r.m/1000/4.5*60);
 $('route').innerHTML=`<h2 style="color:${r.c}">${esc(r.n)}</h2><p style="margin:8px 0 0">${esc(r.s)}</p>
 <div class="stats"><div><b>≈ ${km} km</b>afstand</div><div><b>≈ ${min} min</b>doorlopen</div><div><b>${Math.round(min*1.6)}+ min</b>met kijken</div></div>
 <strong>${r.via.length} kunstwerken onderweg</strong><ol class="vial">${r.via.map(id=>{const i=ART.findIndex(a=>a.id===id),a=ART[i];return `<li><button class="vb" data-id="${id}"><b>${i+1}</b> ${esc(a.t)}${S.seen[id]?' ✓':''}</button></li>`}).join('')}</ol>
 <a class="go" href="${gmaps(r)}" target="_blank" rel="noopener">Open in Google Maps</a>
 <p class="small">Google Maps volgt tussenpunten langs de lijn en kiest zelf het looppad; op sommige telefoons worden niet alle tussenpunten meegenomen.</p>`;
 document.querySelectorAll('.chip').forEach(b=>b.setAttribute('aria-pressed',b.dataset.id===cur));
}
function pick(id,fit){cur=id;try{localStorage.setItem('alf-route',id)}catch(e){}drawRoutes();renderRoute();if(fit)fitRoute(R.find(x=>x.id===id))}

/* ---------- list ---------- */
function renderList(){
 const A=all(),seenN=A.filter(a=>S.seen[a.id]).length;
 $('progtxt').textContent=`${seenN} van ${A.length} gezien`;$('progbar').style.width=(A.length?seenN/A.length*100:0)+'%';
 const show=A.map((a,i)=>({a,i})).filter(({a})=>filt==='all'||(filt==='seen'&&S.seen[a.id])||(filt==='todo'&&!S.seen[a.id])||(filt==='nopos'&&!posOf(a)));
 $('arts').innerHTML=show.map(({a,i})=>{const p=posOf(a),st=S.stars[a.id]||0,nt=S.notes[a.id];
  const ph=ph1(a.id);return `<button class="art${p?'':' nopos'}${S.seen[a.id]?' seen':''}" data-id="${esc(a.id)}">${ph?`<img class="n" src="${esc(phUrl(ph))}" alt="" style="width:52px;height:52px">`:`<span class="n">${S.seen[a.id]?'✓':i+1}</span>`}<h3>${ph?`<span class="num">${i+1}.</span>`:''}${esc(a.t)}${ph&&S.seen[a.id]?' ✓':''}</h3><p>${esc(a.a||'Kunstenaar onbekend')}</p><p class="tag">${esc(p?a.l:status(a))}${st?' · '+'★'.repeat(st):''}${nt?' · notitie':''}</p></button>`}).join('')
  +(filt==='all'||filt==='nopos'?`<button class="art add" id="addart">+ Kunstwerk toevoegen</button>`:'')
  +(show.length?'':`<p class="small">Niets in deze selectie.</p>`);
 document.querySelectorAll('#filters .btn').forEach(b=>b.setAttribute('aria-pressed',b.dataset.f===filt));
}

/* ---------- sheet ---------- */
let tts=('speechSynthesis' in window)?{speak:t=>new Promise((res,rej)=>{const u=new SpeechSynthesisUtterance(t);u.lang='nl-NL';u.onend=res;u.onerror=rej;speechSynthesis.cancel();speechSynthesis.speak(u)}),stop:()=>speechSynthesis.cancel()}:null;
function openSheet(id,focusNote){
 const A=all(),i=A.findIndex(a=>a.id===id);if(i<0)return;const a=A[i],p=posOf(a),st=S.stars[a.id]||0;
 openId=id;
 $('sheet').innerHTML=`<div class="grab"></div>
 <div class="sh-top"><h3 id="sh-title">${esc(a.t)}</h3><button class="x" data-act="close" aria-label="Sluiten">×</button></div>
 <p class="meta">${esc(a.a||'Kunstenaar onbekend')}${a.custom?'':' · '+esc(a.l)}</p>
 <span class="badge">${esc(status(a))}</span>
 <div class="gal">${(S.photos[a.id]||[]).map((v,j)=>`<div class="ph"><button class="ph" data-act="zoom" data-j="${j}" aria-label="Foto ${j+1} groot bekijken" style="width:100%;height:100%"><img src="${esc(phUrl(v))}" alt="Foto van ${esc(a.t)}" loading="lazy"></button><button class="rm" data-act="rmph" data-j="${j}" aria-label="Verwijder foto">×</button></div>`).join('')}<button class="addph" data-act="addph">${uploading?'Bezig met uploaden…':(S.photos[a.id]||[]).length?'+ Nog een foto':'+ Foto toevoegen<br><span style="font-size:12px;font-weight:400">maak er een of kies uit je galerij</span>'}</button></div>
 <p class="upl"><a href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent('"'+a.t+'" Amsterdam Light Festival')}" target="_blank" rel="noopener">Foto's van dit werk online bekijken</a>${assets?'':' · foto’s worden zonder account klein op dit apparaat bewaard'}</p>
 ${a.d&&!a.custom?`<p class="desc">${esc(a.d)}</p>`:''}
 ${a.s?`<p class="small">Bronnen: ${a.s.map(k=>`<a href="${esc(SRC[k][0])}" target="_blank" rel="noopener">${esc(SRC[k][1])}</a>`).join(' · ')}</p>`:''}
 <div class="row">
  <button class="btn${S.seen[a.id]?' on':''}" data-act="seen" aria-pressed="${!!S.seen[a.id]}">${S.seen[a.id]?'✓ Gezien':'Markeer als gezien'}</button>
  ${p?`<a class="btn" href="https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${ll(p)}" target="_blank" rel="noopener">Loop hierheen</a>`:''}
  <button class="btn" data-act="place">${p?'Verplaats op kaart':'Zet op kaart'}</button>
  ${S.pos[a.id]&&a.p?`<button class="btn" data-act="unplace">Oorspronkelijke plek</button>`:''}
  ${tts&&(a.d||S.notes[a.id])?`<button class="btn" data-act="speak" id="spk">Lees voor</button>`:''}
 </div>
 <div class="stars" role="group" aria-label="Jouw waardering">${[1,2,3,4,5].map(n=>`<button data-star="${n}" class="${n<=st?'on':''}" aria-label="${n} van 5">★</button>`).join('')}<span>${st?'jouw waardering':'geef een waardering'}</span></div>
 ${a.custom?`<label for="f-t">Titel</label><input id="f-t" value="${esc(a.t)}" maxlength="120"><label for="f-a">Kunstenaar</label><input id="f-a" value="${esc(a.a)}" maxlength="120">`:''}
 <label for="f-n">${a.custom?'Beschrijving en notities':'Jouw notities'}</label>
 <textarea id="f-n" maxlength="1000" placeholder="Wat zag je, wat vond je ervan, beste fotoplek…">${esc(S.notes[a.id]||'')}</textarea>
 <div class="nav"><button class="btn" data-act="prev">‹ Vorige</button>${a.custom?`<button class="btn del" data-act="delete">Verwijder</button>`:''}<button class="btn" data-act="next">Volgende ›</button></div>`;
 $('sheet').classList.add('open');drawOverlay();
 if(p)centerOn(p);
 if(focusNote)setTimeout(()=>{const f=$('f-t')||$('f-n');f&&f.focus()},300);
}
function closeSheet(){$('sheet').classList.remove('open');openId=null;if(tts)try{tts.stop()}catch(e){}drawOverlay()}
function step(d){const A=all(),i=A.findIndex(a=>a.id===openId);openSheet(A[(i+d+A.length)%A.length].id)}

$('sheet').addEventListener('click',async e=>{
 const b=e.target.closest('[data-act],[data-star]');if(!b||!openId)return;const id=openId,act=b.dataset.act;
 if(b.dataset.star){const n=+b.dataset.star;S.stars[id]=S.stars[id]===n?0:n;if(!S.stars[id])delete S.stars[id];save();renderList();openSheet(id);return}
 if(act==='close')closeSheet();
 else if(act==='seen'){if(S.seen[id])delete S.seen[id];else S.seen[id]=Date.now();save();renderList();renderRoute();openSheet(id)}
 else if(act==='place'){const a=all().find(x=>x.id===id);placing=id;$('placetxt').textContent=`Tik op de kaart waar ‘${a.t}’ staat`;mapEl.classList.add('placing');$('sheet').classList.remove('open');mapEl.scrollIntoView({behavior:'smooth',block:'center'})}
 else if(act==='unplace'){delete S.pos[id];save();renderList();openSheet(id)}
 else if(act==='addph'){pickFor=id;$('fileIn').click()}
 else if(act==='zoom'){$('lbimg').src=phUrl(S.photos[id][+b.dataset.j]);$('lb').classList.add('open')}
 else if(act==='rmph'){if(!b.dataset.arm){b.dataset.arm=1;b.textContent='Verwijder?';return}const j=+b.dataset.j,v=(S.photos[id]||[])[j];if(v===undefined)return;S.photos[id].splice(j,1);if(!S.photos[id].length)delete S.photos[id];save();if(assets&&!v.startsWith('data:'))try{assets.delete(v)}catch(e){}renderList();openSheet(id)}
 else if(act==='prev')step(-1);else if(act==='next')step(1);
 else if(act==='delete'){S.custom=S.custom.filter(c=>c.id!==id);for(const k of ['seen','stars','notes','pos','photos'])delete S[k][id];save();closeSheet();renderList()}
 else if(act==='speak'&&tts){const a=all().find(x=>x.id===id),t=[a.t,a.a?'Van '+a.a+'.':'',a.custom?'':a.d,S.notes[id]?'Jouw notitie: '+S.notes[id]:''].filter(Boolean).join(' ');
  try{if(b.dataset.on){tts.stop();return}b.dataset.on=1;b.textContent='Stop';await tts.speak(t.slice(0,2000),{language:'nl'})}catch(err){}
  if(b.isConnected){delete b.dataset.on;b.textContent='Lees voor'}}
});
let ntmr=0;
$('sheet').addEventListener('input',e=>{
 const id=openId;if(!id)return;
 if(e.target.id==='f-n'){const v=e.target.value;if(v)S.notes[id]=v;else delete S.notes[id]}
 else if(e.target.id==='f-t'||e.target.id==='f-a'){const c=S.custom.find(x=>x.id===id);if(c){if(e.target.id==='f-t'){c.t=e.target.value||'Eigen kunstwerk';$('sh-title').textContent=c.t}else c.a=e.target.value}}
 clearTimeout(ntmr);ntmr=setTimeout(()=>{save();renderList()},600);
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if($('lb').classList.contains('open'))$('lb').classList.remove('open');else if(placing)cancelPlace();else if(openId)closeSheet()}});
function cancelPlace(){const id=placing;placing=null;mapEl.classList.remove('placing');if(id)openSheet(id)}
$('placecancel').onclick=cancelPlace;

/* ---------- events ---------- */
$('chips').innerHTML=R.map(r=>`<button class="chip" data-id="${r.id}" aria-pressed="false"><i style="background:${r.c}"></i>${esc(r.n)} <span style="color:var(--mut);font-weight:400">${(r.m/1000).toFixed(1).replace('.',',')} km</span></button>`).join('');
$('chips').addEventListener('click',e=>{const b=e.target.closest('.chip');if(b)pick(b.dataset.id,true)});
$('arts').addEventListener('click',e=>{
 if(e.target.closest('#addart')){const id='c'+Date.now().toString(36);S.custom.push({id,t:'Nieuw kunstwerk',a:'',d:''});save();filt='all';renderList();openSheet(id,true);return}
 const b=e.target.closest('.art');if(b){openSheet(b.dataset.id);if(posOf(all().find(a=>a.id===b.dataset.id)))mapEl.scrollIntoView({behavior:'smooth',block:'start'})}
});
$('filters').addEventListener('click',e=>{const b=e.target.closest('[data-f]');if(b){filt=b.dataset.f;renderList()}});
$('zin').onclick=()=>map.zoomIn();$('zout').onclick=()=>map.zoomOut();
$('zreset').onclick=fitAll;

drawPOI();pick(cur,false);renderList();drawOverlay();fitRoute(R.find(x=>x.id===cur));$('orph').textContent=ORPHANS+' Kom je iets tegen dat hier niet staat? Voeg het toe en zet het op de kaart.';
$('route').addEventListener('click',e=>{const b=e.target.closest('.vb');if(b){openSheet(b.dataset.id);mapEl.scrollIntoView({behavior:'smooth',block:'start'})}});
const ro=new ResizeObserver(()=>map.invalidateSize());ro.observe(mapEl);

/* ---------- account sync + voorlezen ---------- */
(async()=>{
 if(!window.claude||typeof window.claude.use!=='function')return;
 try{const t=await window.claude.use('tts');if(t){tts=t;if(openId)openSheet(openId)}}catch(e){}
 try{const as=await window.claude.use('assets');if(as){assets=as;if(openId)openSheet(openId)}}catch(e){}
 try{
  const db=await window.claude.use('db'),u=await window.claude.use('user');const uid=u&&await u.id();
  if(!db||!uid)return;
  const ref=db.doc('data/users/'+uid+'/alf15');
  const to=setTimeout(()=>{$('sync').textContent='Account nog niet bereikbaar; opgeslagen op dit apparaat'},10000);
  const snap=await ref.get();clearTimeout(to);dbRef=ref;
  const remote=snap.exists?clean(snap.data()):null;
  if(remote&&remote.ts>=S.ts){S=remote;try{localStorage.setItem(LK,JSON.stringify(S))}catch(e){}renderList();drawOverlay();if(openId&&all().some(a=>a.id===openId))openSheet(openId)}
  else if(S.ts){dirty=true;flush()}
  $('sync').textContent='Opgeslagen in je account, alleen voor jou zichtbaar';
 }catch(e){}
})();
}
