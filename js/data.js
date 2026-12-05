/* Kunstwerken en routes van Amsterdam Light Festival, editie 15 (2026-2027).
   Posities: gratis routekaart van Mokum Tour. Pas hier titels, teksten, posities en routes aan. */
const SRC={mokum:['https://mokumtour.nl/amsterdam-light-festival-route','Mokum Tour (gratis routekaart)'],alf:['https://amsterdamlightfestival.com/en/news/meet-the-artists-of-edition-15','Amsterdam Light Festival – de kunstenaars'],oost:['https://www.ams-oost.nl/artikel/amsterdam-light-festival-vijftiende-editie-geopend','AMS.Oost'],nh:['https://www.nhnieuws.nl/nieuws/365869/light-festival-is-weer-van-start-mooi-om-als-amsterdammer-hier-te-staan','NH Nieuws'],ht:['https://www.hollandtimes.nl/2026-edition-8-november/amsterdam-after-dark-fifteen-years-of-light-and-imagination/','Holland Times'],gem:['https://www.amsterdam.nl/nieuws/nieuwsoverzicht/bijzondere-lichtkunst-gevel-stadhuis/','Gemeente Amsterdam'],nemo:['https://www.nemosciencemuseum.nl/en/to-do/event/amsterdam-light-festival','NEMO'],ias:['https://www.iamsterdam.com/en/whats-on/calendar/exhibitions/all-exhibitions/het-ei-by-touki-delphine','I amsterdam'],gk:['https://go-kids.nl/amsterdam/agenda/jubileumeditie-amsterdam-light-festival','Go-Kids'],uxu:['https://amsterdamlightfestival.com/en/artworks/inversion-waterfall','Amsterdam Light Festival'],luz:['https://www.re-thinkingthefuture.com/public-building/8135-on-blank-pages-nuit-blanche-taipei-by-luzinterruptus/','RTF (eerdere versie in Taipei)'],lac:['https://lightart-collection.com/artworks/darth-fisher','Light Art Collection']};
const ART=[
 {id:'hope',t:'Little Light, Big Hope',a:'Neil Flory & Salvatore Gullifa (Australië)',l:'Kikkerbilssluis, Prins Hendrikkade',p:[52.37278,4.90798],s:['mokum','alf'],
  d:'Werk van een Australisch duo van creatief directeuren die samen een kunstproject oprichtten. Inhoudelijk is er nog niets over gepubliceerd: kijk zelf en schrijf het op.'},
 {id:'burman',t:'We Are Here Coz You Were There',a:'Chila Kumari Burman (Verenigd Koninkrijk)',l:'Montelbaanstoren, Oudeschans',p:[52.37201,4.90563],s:['oost','alf'],
  d:'De Brits-Indiase kunstenaar heeft de hele Montelbaanstoren aangekleed met kleurrijke ledpanelen en elementen uit de hindoeïstische cultuur. Het werk gaat over koloniale geschiedenis en over hoe andere culturen de Nederlandse mee hebben gevormd; de titel knipoogt naar het antikoloniale motto ‘we are here because you were there’.'},
 {id:'frag',t:'Fragmented Transmission',a:'Ivan Kalinichev (Georgië)',l:'Zwanenburgwal, bij de Sint Antoniessluis',p:[52.36987,4.90172],s:['ht','mokum'],
  d:'Over verbinding en vervreemding in het digitale tijdperk: haperende, onderbroken communicatie wordt een bewust versplinterd beeld. Kalinichev werkt met installaties, augmented reality en video.'},
 {id:'shadow',t:'Schaduwlevens (Shadow Lives)',a:'Thomas Maas, René te Riele & Coen van Bergeijk (camera: Sam van Zoest)',l:'Gevel van het stadhuis (Stopera)',p:[52.36765,4.89936],s:['gem','mokum'],
  d:'Een projectie op de gevel van het stadhuis, dat voor het eerst op de route staat. Je ziet mensen in kamers die een plek zoeken, die innemen en weer verlaten: over hoe we ruimte delen en hoe onze keuzes anderen raken.'},
 {id:'unbound',t:'(un)bound',a:'Kunstenaar niet gevonden',l:'Amstel, bij het stadhuis',p:[52.36734,4.89998],s:['mokum'],
  d:'Titel en plek staan op de routekaart, maar welke kunstenaar dit maakte is nergens openbaar gekoppeld.'},
 {id:'leap',t:'The Leap',a:'Atelier Haute Cuisine (België)',l:'Op de Amstel, voor het H\'ART Museum',p:[52.36525,4.90210],s:['mokum','oost','ht'],
  d:'Een 17 meter hoge duikplank boven de Amstel: een schuine, wit verlichte toren met uitstekende platforms. Het gaat om dat moment vlak voor je springt, de spanning en de moed. Atelier Haute Cuisine is het duo Bernd Tyskens en Benny Conings.'},
 {id:'waterfall',t:'Inversion Waterfall',a:'UxU Studio (Taiwan)',l:'Amstel, zuidelijk deel',p:[52.36248,4.90292],s:['uxu','mokum'],
  d:'De ‘onmogelijke waterval’: een waterval van licht die omhoog stroomt in plaats van omlaag. Hij was in editie 11 een publiekslieveling op de gevel van NEMO en keert terug voor het jubileum. UxU is een Taiwanees collectief van architecten en ontwerpers.'},
 {id:'nieto',t:'Tightrope Walkers of the Present',a:'Ángeles Nieto (Spanje), vrijwel zeker',l:'Weesperbuurt (Kleine Prinsengracht)',p:[52.36392,4.90885],s:['nh','mokum'],
  d:'Lichtende lijnsculpturen van mensen in onmogelijke houdingen die boven het water lijken te dansen, balancerend tussen veiligheid en gevaar. Volgens Nieto gaat het over leven in een ingewikkelde maatschappij met oorlog, AI, crises en sociale media. De koppeling van deze titel aan Nieto is afgeleid: beschrijving en plek komen overeen.'},
 {id:'less',t:'Less Less Less',a:'Maarten Baas (Nederland)',l:'Bij Roeterseiland',p:[52.36482,4.91151],s:['oost','mokum'],
  d:'Ironisch werk van de ontwerper van de Schiphol-klok: de boodschap is ‘minder’, maar er is juist enorm veel te zien. Kritiek op de druk om steeds meer te kopen, op overconsumptie, fast fashion en de opmars van AI.'},
 {id:'m2',t:'M2 / Your Housing Rights!',a:'Meeus van Dis (Nederland)',l:'J.W. van Overloopplantsoen',p:[52.36613,4.90869],s:['nh','gk'],
  d:'Kleurrijk lichtwerk over de woningcrisis, met als oproep: bouw leegstaande kantoren om tot woningen. Gemaakt samen met Lowlands. Van Dis maakte eerder lichtinstallaties voor clubs als Trouw, De School en Doka.'},
 {id:'fluid',t:'Fluid Boundaries',a:'Kunstenaar niet gevonden',l:'Tussen Amstel en Weesperstraat',p:[52.36507,4.90405],s:['mokum'],
  d:'Titel en plek staan op de routekaart, maar welke kunstenaar dit maakte is nergens openbaar gekoppeld.'},
 {id:'matisse',t:'Chez Matisse',a:'H\'ART Museum',l:'H\'ART Museum, Amstel 51',p:[52.36591,4.90249],s:['gk','mokum'],
  d:'Een kleurrijk lichtwerk geïnspireerd op de beroemde glas-in-loodramen van Matisse, bij de tentoonstelling Chez Matisse die nog t/m 14 februari 2027 in het museum loopt.'},
 {id:'books',t:'On Blank Pages',a:'Luzinterruptus (Spanje)',l:'Hortusplantsoen, bij de Reinwardt Academie',p:[52.36645,4.90579],s:['luz','alf'],
  d:'Een wand van oplichtende notitieboekjes met lege bladzijden, zo’n twee meter hoog. In eerdere versies ritselden de pagina’s in de wind en maakten ze samen een soort stem. Luzinterruptus is een anoniem collectief uit Madrid dat bezoekers vaak laat meedoen.'},
 {id:'egg',t:'Het Ei',a:'Touki Delphine (Amsterdam)',l:'Plantage, bij de Hortus',p:[52.36756,4.90803],s:['ias','mokum'],
  d:'Monumentale licht- en geluidsinstallatie, gebouwd van afgedankte materialen. Over de kringloop van het leven en wat mensen met de planeet doen. Touki Delphine maakt muzikaal-poëtische ontmoetingen tussen mens en machine.'},
 {id:'invisible',t:'Invisible Vision',a:'Joris Strijbos (Nederland)',l:'Plantage, bij de Hortus',p:[52.36798,4.90837],s:['alf','mokum'],
  d:'Strijbos onderzoekt de relatie tussen bewegend beeld en geluid, met invloeden uit cybernetica en zwermintelligentie. Over dit werk zelf is nog weinig gepubliceerd.'},
 {id:'darth',t:'Darth Fisher',a:'Streetart Frankey (Amsterdam)',l:'Nieuwe Herengracht',p:[52.36972,4.91124],s:['lac','oost','mokum'],
  d:'Darth Vader die rustig zit te vissen, met een hengel in plaats van een lichtzwaard. Frankeys eerste lichtsculptuur, uit editie 10 (2021), toen onder de Torontobrug. Terug als publiekslieveling.'},
 {id:'wirwar',t:'WirWarWeb',a:'Kunstenaar niet gevonden',l:'Schippersgracht',p:[52.37063,4.91184],s:['mokum'],
  d:'Titel en plek staan op de routekaart, maar welke kunstenaar dit maakte is nergens openbaar gekoppeld.'},
 {id:'air',t:'Light as Air (Amsterdam Edition)',a:'Chankalun (Hongkong)',l:'Entrepotdok',p:[52.37155,4.91432],s:['ht','alf'],
  d:'Handgebogen neon van Karen Chan. Interactief: houd met iemand aan de overkant elkaars hand vast en het werk gaat feller gloeien. Ga dus met z’n tweeën.'},
 {id:'liquid',t:'Liquid Reveries',a:'Nicky Assmann (Nederland)',l:'Gevel van NEMO',p:[52.37435,4.91198],s:['nemo','mokum'],
  d:'De ‘kolkende, iriserende zeep’: een videoprojectie op NEMO van de steeds veranderende kleuren in zeepvliezen, die als vloeibaar licht langs de gevel glijden.'}
];
const ORPHANS='Nog niet aan een werk gekoppeld: Ho Kun-Han & Po-Ching Chou (Taiwan), KITE met Sajoscha Talirz, Mario Carrillo (Mexico), Tessa Verbei en Rafael Lozano-Hemmer. Drie van hen horen waarschijnlijk bij (un)bound, Fluid Boundaries en WirWarWeb.';
const AP=Object.fromEntries(ART.map(a=>[a.id,a.p]));
const CS=[52.3785,4.9008],WL=[52.3672,4.9022];
/* Vaste vertrek- en eindpunten (ook gebruikt door de routeplanner). */
const POI=[
 {id:'cs',n:'Centraal Station',k:'cs',p:CS},
 {id:'wl',n:'Metro Waterlooplein',k:'m',p:WL},
 {id:'wp',n:'Metro Weesperplein',k:'m',p:[52.3612,4.9078]},
 {id:'nm',n:'Metro Nieuwmarkt',k:'m',p:[52.3725,4.9002]}
];
const INFO=[{n:'Infopunt Amstel 1',p:[52.3679,4.9002]},{n:'Infopunt Centraal (Middenkom)',p:[52.3780,4.9022]}];
const mk=seq=>seq.map(x=>typeof x==='string'?AP[x]:x);
const R=[
 {id:'A',from:'cs',to:'cs',c:'#ff5c8a',n:'Alle 19',s:'De complete route in festivalvolgorde, van Centraal Station langs alle 19 werken en via NEMO terug naar Centraal.',
  q:[CS,[52.3768,4.9035],[52.3745,4.9058],[52.3732,4.9072],'hope',[52.3725,4.9068],'burman',[52.3710,4.9043],'frag',[52.3690,4.9008],[52.3680,4.8998],'shadow','unbound',[52.3668,4.9010],[52.3660,4.9027],'leap',[52.3638,4.9030],'waterfall',[52.3627,4.9040],[52.3627,4.9072],'nieto',[52.3643,4.9105],'less',[52.3652,4.9100],'m2','fluid','matisse',[52.3664,4.9045],'books','egg','invisible',[52.3690,4.9112],'darth','wirwar','air',[52.3725,4.9140],[52.3733,4.9118],'liquid',[52.3755,4.9095],[52.3770,4.9050],CS]},
 {id:'B',from:'wl',to:'wl',c:'#63e6d9',n:'Amstel & Plantage',s:'Het hart van de route: twaalf werken in een lus vanaf metro Waterlooplein, met het stadhuis, The Leap en de Plantage.',
  q:[WL,[52.3675,4.9000],'shadow','unbound',[52.3668,4.9010],[52.3660,4.9027],'leap',[52.3638,4.9030],'waterfall',[52.3627,4.9040],[52.3627,4.9072],'nieto',[52.3643,4.9105],'less',[52.3652,4.9100],'m2','fluid','matisse',[52.3664,4.9045],'books','egg','invisible',[52.3672,4.9060],WL]},
 {id:'C',from:'cs',to:'wl',c:'#f2e86d',n:'Kort: oude stad',s:'Vijf werken in een klein uur: van Centraal Station via de Montelbaanstoren en het stadhuis naar metro Waterlooplein.',
  q:[CS,[52.3768,4.9035],[52.3745,4.9058],[52.3732,4.9072],'hope',[52.3725,4.9068],'burman',[52.3710,4.9043],'frag',[52.3690,4.9008],[52.3680,4.8998],'shadow','unbound',[52.3668,4.9010],WL]},
 {id:'D',from:'wl',to:'cs',c:'#c9a7ff',n:'Oost & NEMO',s:'Van metro Waterlooplein door de Plantage naar NEMO en Centraal: Matisse, Het Ei, Darth Fisher, Light as Air en de zeepprojectie.',
  q:[WL,[52.3664,4.9030],'matisse',[52.3664,4.9045],'books','egg','invisible',[52.3690,4.9112],'darth','wirwar','air',[52.3725,4.9140],[52.3733,4.9118],'liquid',[52.3755,4.9095],[52.3770,4.9050],CS]}
];
R.forEach(r=>{r.p=mk(r.q);r.via=r.q.filter(x=>typeof x==='string')});
if(typeof module!=='undefined')module.exports={SRC,ART,ORPHANS,POI,INFO,R};
