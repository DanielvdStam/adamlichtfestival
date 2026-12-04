/* Kaart, routes, logboek en foto's. Draait zonder server: alles wordt in de browser bewaard. */
{
const B={n:52.3800,s:52.3590,w:4.8955,e:4.9255},W0=1020,H0=1168,KX=68000*0.5,KY=111200*0.5;
const P=([la,lo])=>[(lo-B.w)*KX,(B.n-la)*KY];
const unP=(x,y)=>[+(B.n-y/KY).toFixed(5),+(x/KX+B.w).toFixed(5)];
const pts=a=>a.map(p=>P(p).map(v=>v.toFixed(1)).join(',')).join(' ');
const hav=(a,b)=>{const R=6371000,r=Math.PI/180,dla=(b[0]-a[0])*r,dlo=(b[1]-a[1])*r;const h=Math.sin(dla/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dlo/2)**2;return 2*R*Math.asin(Math.sqrt(h))};
const len=a=>a.reduce((s,p,i)=>i?s+hav(a[i-1],p):0,0);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);

const canals=[
 {w:34,p:[[52.3676,4.8955],[52.3672,4.8985],[52.3669,4.9005],[52.3662,4.9018],[52.3645,4.9022],[52.3625,4.9026],[52.3590,4.9038]]},
 {w:14,p:[[52.3660,4.9022],[52.3663,4.9045],[52.3664,4.9070],[52.3666,4.9090],[52.3675,4.9106],[52.3692,4.9110],[52.3706,4.9118]]},
 {w:14,p:[[52.3641,4.9024],[52.3645,4.9070],[52.3648,4.9125]]},
 {w:14,p:[[52.3622,4.9026],[52.3625,4.9070],[52.3629,4.9112],[52.3640,4.9126]]},
 {w:14,p:[[52.3648,4.9125],[52.3648,4.9175],[52.3643,4.9225],[52.3636,4.9255]]},
 {w:12,p:[[52.3706,4.9118],[52.3716,4.9132],[52.3724,4.9140]]},
 {w:16,p:[[52.3706,4.9118],[52.3700,4.9160],[52.3695,4.9255]]},
 {w:16,p:[[52.3730,4.9070],[52.3716,4.9055],[52.3706,4.9040],[52.3699,4.9022]]},
 {w:12,p:[[52.3699,4.9022],[52.3690,4.9008],[52.3674,4.8993]]},
 {w:10,p:[[52.3697,4.8982],[52.3674,4.8978]]},
 {w:12,p:[[52.3651,4.8955],[52.3656,4.9016]]},
 {w:12,p:[[52.3634,4.8955],[52.3640,4.9020]]}
];
const dock=[[52.3730,4.9070],[52.3757,4.9075],[52.3772,4.9060],[52.3778,4.9100],[52.3772,4.9180],[52.3745,4.9190],[52.3726,4.9160],[52.3723,4.9140],[52.3731,4.9105]];
const streets=[
 [[52.3692,4.9038],[52.3665,4.9066],[52.3640,4.9070],[52.3600,4.9080]],
 [[52.3672,4.9070],[52.3666,4.9120],[52.3660,4.9200],[52.3652,4.9255]],
 [[52.3790,4.8990],[52.3772,4.9030],[52.3745,4.9055],[52.3730,4.9068],[52.3726,4.9100],[52.3721,4.9160],[52.3716,4.9255]],
 [[52.3727,4.9003],[52.3700,4.9020],[52.3688,4.9042]],
 [[52.3600,4.9042],[52.3615,4.9110],[52.3628,4.9200],[52.3632,4.9255]]
];
const labels=[
 ['Amstel',[52.3606,4.9045],1],['Nieuwe Herengracht',[52.3658,4.9044],1],['Nieuwe Keizersgracht',[52.3639,4.9046],1],
 ['Nieuwe Prinsengracht',[52.3619,4.9050],1],['Plantage Muidergracht',[52.3655,4.9200],1],['Oudeschans',[52.3722,4.9032],1],
 ['Zwanenburgwal',[52.3693,4.8970],1],['Oosterdok',[52.3751,4.9148],1],['Entrepotdok',[52.3692,4.9200],1],
 ['Hortus',[52.3676,4.9068],0],['Artis',[52.3667,4.9180],0],['Wertheimpark',[52.3685,4.9122],0],
 ['Waterlooplein',[52.3685,4.9045],0],['Nieuwmarkt',[52.3732,4.8985],0],['Centraal Station',[52.3792,4.9045],0],['Stadhuis',[52.3683,4.8985],0]
];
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

/* ---------- map ---------- */
const svg=$('svg'),mapEl=$('map');
let cur=(()=>{try{return localStorage.getItem('alf-route')||'A'}catch(e){return 'A'}})();
let vb={x:0,y:0,w:W0,h:H0},placing=null,openId=null,filt='all';

function base(){
 let h=`<rect x="-500" y="-500" width="${W0+1000}" height="${H0+1000}" fill="var(--land)"/>`;
 h+=streets.map(s=>`<polyline points="${pts(s)}" fill="none" stroke="var(--street)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
 h+=`<polygon points="${pts(dock)}" fill="var(--water)"/>`;
 h+=canals.map(c=>`<polyline points="${pts(c.p)}" fill="none" stroke="var(--water)" stroke-width="${c.w}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
 h+=`<g id="routes"></g><g id="lab" fill="#c7d8d5" font-family="Inter,sans-serif"></g><g id="pins" font-family="Inter,sans-serif"></g>`;
 svg.innerHTML=h;
}
function drawRoutes(){
 const order=[...R.filter(r=>r.id!==cur),R.find(r=>r.id===cur)];
 $('routes').innerHTML=order.map(r=>{const on=r.id===cur;return `<polyline points="${pts(r.p)}" fill="none" stroke="${r.c}" stroke-width="${on?10:4}" stroke-opacity="${on?0.25:0.22}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`+(on?`<polyline class="glow" points="${pts(r.p)}" fill="none" stroke="${r.c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="10 8" vector-effect="non-scaling-stroke"/>`:'')}).join('');
}
function drawOverlay(){
 const k=vb.w/(svg.clientWidth||W0),fs=12*k,r=11*k;
 $('lab').innerHTML=labels.map(([t,p,s])=>{const[x,y]=P(p);return `<text x="${x}" y="${y}" font-size="${fs.toFixed(1)}" font-style="${s?'italic':'normal'}" opacity="${s?0.75:0.95}" text-anchor="middle" paint-order="stroke" stroke="#0c1416" stroke-width="${3*k}">${esc(t)}</text>`}).join('');
 let h=metro.map(([t,p])=>{const[x,y]=P(p);return `<g><title>Metro ${esc(t)}</title><rect x="${x-r*0.7}" y="${y-r*0.7}" width="${r*1.4}" height="${r*1.4}" rx="${r*0.25}" fill="#e8f0ef"/><text x="${x}" y="${y+r*0.35}" font-size="${r}" text-anchor="middle" font-weight="700" fill="#0c1416">M</text></g>`}).join('');
 {const[x,y]=P(infoPt);h+=`<g><title>Infopunt Amstel 1</title><circle cx="${x}" cy="${y}" r="${r*0.8}" fill="#7fe7dc"/><text x="${x}" y="${y+r*0.35}" font-size="${r}" text-anchor="middle" font-weight="700" fill="#0c1416">i</text></g>`}
 {const[x,y]=P(infoCS);h+=`<g><title>Infopunt Centraal (Middenkom)</title><circle cx="${x}" cy="${y}" r="${r*0.8}" fill="#7fe7dc"/><text x="${x}" y="${y+r*0.35}" font-size="${r}" text-anchor="middle" font-weight="700" fill="#0c1416">i</text></g>`}
 {const[x,y]=P(CS);h+=`<g><title>Centraal Station</title><rect x="${x-r*0.9}" y="${y-r*0.7}" width="${r*1.8}" height="${r*1.4}" rx="${r*0.25}" fill="#e8f0ef"/><text x="${x}" y="${y+r*0.35}" font-size="${r*0.85}" text-anchor="middle" font-weight="700" fill="#0c1416">CS</text></g>`}
 let defs='';
 all().forEach((a,i)=>{const p=posOf(a);if(!p)return;const[x,y]=P(p),seen=S.seen[a.id],sel=a.id===openId,col=seen?'#3c5a5e':'#ff5c8a',ph=ph1(a.id),rr=(ph?1.7:1)*(sel?r*1.25:r),lab=seen?'✓':i+1;
  if(ph){const cid='cp'+i;defs+=`<clipPath id="${cid}"><circle cx="${x}" cy="${y}" r="${rr}"/></clipPath>`;const br=r*0.62,bx=x+rr*0.72,by=y-rr*0.72;
   h+=`<g class="pin" data-id="${esc(a.id)}" style="cursor:pointer"><circle cx="${x}" cy="${y}" r="${rr*1.45}" fill="${col}" opacity="${sel?0.4:0.2}"/><image href="${esc(phUrl(ph))}" x="${x-rr}" y="${y-rr}" width="${rr*2}" height="${rr*2}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${cid})"/><circle cx="${x}" cy="${y}" r="${rr}" fill="none" stroke="${sel?'#fff':col}" stroke-width="${(sel?3:2.2)*k}"/><circle cx="${bx}" cy="${by}" r="${br}" fill="${col}" stroke="#fff" stroke-width="${1.2*k}"/><text x="${bx}" y="${by+br*0.38}" font-size="${br*1.05}" text-anchor="middle" font-weight="700" fill="${seen?'#eef6f4':'#1a0710'}">${lab}</text></g>`}
  else h+=`<g class="pin" data-id="${esc(a.id)}" style="cursor:pointer"><circle cx="${x}" cy="${y}" r="${rr*2}" fill="${col}" opacity="${sel?0.4:0.2}"/><circle cx="${x}" cy="${y}" r="${rr}" fill="${col}" stroke="#fff" stroke-width="${(sel?2.5:1.5)*k}"/><text x="${x}" y="${y+rr*0.4}" font-size="${rr*1.1}" text-anchor="middle" font-weight="700" fill="${seen?'#eef6f4':'#1a0710'}">${lab}</text></g>`});
 h=`<defs>${defs}</defs>`+h;
 $('pins').innerHTML=h;
}
function setVB(){
 vb.w=Math.min(W0,Math.max(220,vb.w));vb.h=vb.w*H0/W0;
 vb.x=Math.min(W0-vb.w,Math.max(0,vb.x));vb.y=Math.min(H0-vb.h,Math.max(0,vb.y));
 svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);drawOverlay();
}
function zoom(f,cx,cy){
 if(cx===undefined){cx=vb.x+vb.w/2;cy=vb.y+vb.h/2}
 const nw=Math.min(W0,Math.max(220,vb.w*f)),q=nw/vb.w;
 vb.x=cx-(cx-vb.x)*q;vb.y=cy-(cy-vb.y)*q;vb.w=nw;setVB();
}
function centerOn(p){const[x,y]=P(p);if(vb.w>560)vb.w=420;vb.x=x-vb.w/2;vb.y=y-vb.w*H0/W0/2+vb.w*0.12;setVB()}
function fitRoute(r){
 const xy=r.p.map(P),xs=xy.map(a=>a[0]),ys=xy.map(a=>a[1]);
 const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
 const w=Math.max(x1-x0+90,(y1-y0+90)*W0/H0);
 vb.w=w;vb.x=(x0+x1)/2-w/2;vb.y=(y0+y1)/2-w*H0/W0/2;setVB();
}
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
$('zin').onclick=()=>zoom(0.7);$('zout').onclick=()=>zoom(1/0.7);
$('zreset').onclick=()=>{vb={x:0,y:0,w:W0,h:H0};setVB()};

const ptr=new Map();let moved=0,pinch=0;
const toSvg=(cx,cy)=>{const r=svg.getBoundingClientRect(),s=Math.max(vb.w/r.width,vb.h/r.height),ox=(r.width-vb.w/s)/2,oy=(r.height-vb.h/s)/2;return[vb.x+(cx-r.left-ox)*s,vb.y+(cy-r.top-oy)*s]};
svg.addEventListener('pointerdown',e=>{ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});moved=0;if(ptr.size===2){const[a,b]=[...ptr.values()];pinch=Math.hypot(a.x-b.x,a.y-b.y)}});
svg.addEventListener('pointermove',e=>{
 if(!ptr.has(e.pointerId))return;const last=ptr.get(e.pointerId),r=svg.getBoundingClientRect(),s=Math.max(vb.w/r.width,vb.h/r.height);
 if(ptr.size===1){const dx=e.clientX-last.x,dy=e.clientY-last.y;moved+=Math.abs(dx)+Math.abs(dy);if(moved>6){try{svg.setPointerCapture(e.pointerId)}catch(err){}vb.x-=dx*s;vb.y-=dy*s;setVB()}}
 ptr.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(ptr.size===2){const[a,b]=[...ptr.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(pinch){const[cx,cy]=toSvg((a.x+b.x)/2,(a.y+b.y)/2);zoom(pinch/d,cx,cy)}pinch=d;moved=99}
});
const up=e=>{ptr.delete(e.pointerId);if(ptr.size<2)pinch=0};
svg.addEventListener('pointerup',up);svg.addEventListener('pointercancel',up);
svg.addEventListener('wheel',e=>{e.preventDefault();const[cx,cy]=toSvg(e.clientX,e.clientY);zoom(e.deltaY>0?1.15:0.87,cx,cy)},{passive:false});
svg.addEventListener('click',e=>{
 if(moved>6)return;
 if(placing){const[x,y]=toSvg(e.clientX,e.clientY);S.pos[placing]=unP(x,y);save();const id=placing;placing=null;mapEl.classList.remove('placing');renderList();openSheet(id);mapEl.scrollIntoView({behavior:'smooth',block:'start'});return}
 const g=e.target.closest('.pin');if(g){openSheet(g.dataset.id);mapEl.scrollIntoView({behavior:'smooth',block:'start'})}
});

base();pick(cur,false);setVB();renderList();$('orph').textContent=ORPHANS+' Kom je iets tegen dat hier niet staat? Voeg het toe en zet het op de kaart.';
$('route').addEventListener('click',e=>{const b=e.target.closest('.vb');if(b){openSheet(b.dataset.id);mapEl.scrollIntoView({behavior:'smooth',block:'start'})}});
const ro=new ResizeObserver(()=>drawOverlay());ro.observe(svg);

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
