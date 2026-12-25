'use strict';
// Orbyt feature: the Sport screen and the kick-off guard (main process). See DEVELOPMENT.md, "Main-process features".
// The upper half reads programme titles and is plain logic (test/sport-test.js); the lower half scans the guide in
// slices, keeps who you follow, and says so when a match you follow is about to start.
const { cleanChannel } = require('../../renderer/tidy.js');

// ---------- reading a title ----------
// Lower case without accents, and exactly as long as what went in, so a place found here is the same place there.
const FOLD = { 'ı': 'i', 'ø': 'o', 'ł': 'l', 'đ': 'd', '–': '-', '—': '-', '‒': '-', '’': "'", '\u00a0': ' ' };
const plain = (s) => String(s).replace(/[^\x00-\x7f]/g, (c) => FOLD[c] || FOLD[c.toLowerCase()] || c.normalize('NFD')[0].toLowerCase()[0]).toLowerCase();

// Competitions and what sport they are. The first one that fits wins, so the precise ones come first.
const COMPS = [
  [/premier league (of )?darts/, 'Premier League Darts', 'darts'], [/(pdc )?world (darts championship|matchplay)|wk darts|darts[- ]wm/, 'World Darts Championship', 'darts'],
  [/rugby world cup|wk rugby/, 'Rugby World Cup', 'other'], [/six nations/, 'Six Nations', 'other'], [/top 14/, 'Top 14', 'other'], [/ryder cup/, 'Ryder Cup', 'other'], [/pga tour/, 'PGA Tour', 'other'],
  [/(uefa )?women'?s champions league/, "Women's Champions League", 'football'],
  [/(uefa )?champions league|ligue des champions|liga de campeones|sampiyonlar ligi/, 'Champions League', 'football'],
  [/(uefa )?europa league|ligue europa|avrupa ligi/, 'Europa League', 'football'], [/(uefa )?(europa )?conference league|konferans ligi/, 'Conference League', 'football'],
  [/(uefa )?nations league|ligue des nations|uluslar ligi/, 'Nations League', 'football'],
  [/premier league/, 'Premier League', 'football'], [/efl championship/, 'Championship', 'football'], [/fa cup/, 'FA Cup', 'football'], [/carabao cup|efl cup/, 'Carabao Cup', 'football'],
  [/(vriendenloterij |vrouwen )?eredivisie( vrouwen)?/, 'Eredivisie', 'football'], [/keuken kampioen divisie|eerste divisie/, 'Keuken Kampioen Divisie', 'football'],
  [/(toto )?knvb[- ]beker/, 'KNVB Beker', 'football'], [/johan cruij?ff schaal/, 'Johan Cruijff Schaal', 'football'],
  [/2\. ?bundesliga/, '2. Bundesliga', 'football'], [/(1\. ?)?bundesliga/, 'Bundesliga', 'football'], [/dfb[- ]pokal/, 'DFB-Pokal', 'football'],
  [/la ?liga( ea sports)?/, 'LaLiga', 'football'], [/copa del rey/, 'Copa del Rey', 'football'], [/segunda division/, 'Segunda División', 'football'],
  [/serie a( tim| enilive)?/, 'Serie A', 'football'], [/serie b/, 'Serie B', 'football'], [/coppa italia/, 'Coppa Italia', 'football'],
  [/ligue 1/, 'Ligue 1', 'football'], [/ligue 2/, 'Ligue 2', 'football'], [/coupe de france/, 'Coupe de France', 'football'],
  [/(trendyol )?super ?lig/, 'Süper Lig', 'football'], [/turkiye kupasi/, 'Türkiye Kupası', 'football'],
  [/(jupiler )pro league/, 'Pro League', 'football'], [/croky cup/, 'Croky Cup', 'football'], [/primeira liga|liga portugal/, 'Liga Portugal', 'football'],
  [/scottish premiership/, 'Scottish Premiership', 'football'], [/\bmls\b/, 'MLS', 'football'], [/copa libertadores/, 'Copa Libertadores', 'football'], [/copa america/, 'Copa América', 'football'],
  [/(wk|ek)[- ](voetbal|kwalificatie)( vrouwen)?|fifa world cup|(world cup|euro|wm|em)[- ]qualif\w*/, 'International', 'football'],
  [/formula (1|one)|formule 1|formel 1|formula uno|\bf1\b/, 'Formula 1', 'motorsport'], [/form(ula|ule|el) ?2|\bf2\b/, 'Formula 2', 'motorsport'], [/form(ula|ule|el) ?3|\bf3\b/, 'Formula 3', 'motorsport'], [/form(ula|ule|el) e\b/, 'Formula E', 'motorsport'],
  [/moto ?gp/, 'MotoGP', 'motorsport'], [/moto ?2/, 'Moto2', 'motorsport'], [/moto ?3/, 'Moto3', 'motorsport'], [/(world )?superbikes?|\bwsbk\b/, 'Superbike', 'motorsport'], [/\bdtm\b/, 'DTM', 'motorsport'],
  [/nascar( cup series)?/, 'NASCAR', 'motorsport'], [/indy ?car( series)?/, 'IndyCar', 'motorsport'], [/24 (hours of|uur van|stunden von|heures du) (le )?mans/, '24 Hours of Le Mans', 'motorsport'], [/\bwrc\b/, 'WRC', 'motorsport'],
  [/wimbledon/, 'Wimbledon', 'tennis'], [/roland[- ]garros|french open/, 'Roland Garros', 'tennis'], [/australian open/, 'Australian Open', 'tennis'], [/us open(?!.*golf)/, 'US Open', 'tennis'],
  [/davis cup/, 'Davis Cup', 'tennis'], [/billie jean king cup/, 'Billie Jean King Cup', 'tennis'], [/\batp( tour| masters)?( \d{3,4})?\b/, 'ATP', 'tennis'], [/\bwta( tour)?( \d{3,4})?\b/, 'WTA', 'tennis'],
  [/\bwnba\b/, 'WNBA', 'basketball'], [/\bnba\b/, 'NBA', 'basketball'], [/euro ?league/, 'EuroLeague', 'basketball'], [/liga endesa|liga acb/, 'Liga Endesa', 'basketball'],
  [/tour de france( femmes)?/, 'Tour de France', 'cycling'], [/giro d'italia/, "Giro d'Italia", 'cycling'], [/(la )?vuelta( a espana)?/, 'La Vuelta', 'cycling'], [/paris ?- ?roubaix/, 'Paris-Roubaix', 'cycling'], [/paris ?- ?nice/, 'Paris-Nice', 'cycling'],
  [/milan(o)? ?- ?san ?remo/, 'Milano-Sanremo', 'cycling'], [/tirreno ?- ?adriatico/, 'Tirreno-Adriatico', 'cycling'], [/ronde van vlaanderen|tour of flanders/, 'Ronde van Vlaanderen', 'cycling'], [/amstel gold race/, 'Amstel Gold Race', 'cycling'], [/liege ?- ?bastogne ?- ?liege/, 'Liège-Bastogne-Liège', 'cycling'],
  [/\bufc\b( fight night)?( \d+)?/, 'UFC', 'combat'], [/bellator/, 'Bellator', 'combat'], [/\bnfl\b|super bowl/, 'NFL', 'american'], [/\bmlb\b|world series/, 'MLB', 'american'], [/\bnhl\b|stanley cup/, 'NHL', 'american'], [/\bncaa\b|college football/, 'NCAA', 'american'],
].map(([re, name, sport]) => ({ re: new RegExp(`(^|[^a-z0-9])(?:${re.source})(?![a-z0-9])`), name, sport }));
const WORDS = [
  [/table tennis|tafeltennis|tischtennis|futsal|waterpolo|water polo|badminton|padel/, 'other'],
  [/american football|baseball|honkbal|softball/, 'american'],
  [/darts?/, 'darts'], [/tennis|tenis/, 'tennis'], [/basket(ball|bal|bol|)|baloncesto|pallacanestro/, 'basketball'],
  [/cycling|wielrennen|radsport|cyclisme|ciclismo|bisiklet|veldrijden|cyclo-?cross/, 'cycling'],
  [/motorsports?|autosport|motorsporlari|grand prix|gran premio|grosser preis|großer preis|\bgp\b|rally|rallye/, 'motorsport'],
  [/boxing|boksen|boxen|boxe|boxeo|boks|mma|kick-?box\w*|judo|pugilato|wrestling|worstelen/, 'combat'],
  [/football|voetbal|soccer|fu(ss|ß|s)ball|futbol|calcio/, 'football'],
  [/golf|rugby|cricket|volley-?ball?|voleybol|handball?|hentbol|ice hockey|ijshockey|eishockey|hockey|schaatsen|speed skating|skiing|biathlon|bobsle\w+|snooker|athletics|atletiek|leichtathletik|athletisme|atletismo|swimming|zwemmen|schwimmen|olymp\w+/, 'other'],
].map(([re, sport]) => ({ re: new RegExp(`(^|[^a-z0-9])(?:${re.source})(?![a-z0-9])`), sport }));
// One look that tells most of a guide apart from sport: every programme of every channel goes through it.
const ANY = new RegExp(`(?:^|[^a-z0-9])(?:${[...COMPS, ...WORDS].map((c) => c.re.source.slice('(^|[^a-z0-9])'.length, -'(?![a-z0-9])'.length)).join('|')})(?![a-z0-9])`);
// Clubs whose names alone say football: enough to put a bare "Ajax - PSV" under the right chip.
const CLUBS = /(^|[^a-z])(f\.?c|s\.?c|a\.?f\.?c|c\.?f|vfl|vfb|tsv|fsv|ajax|psv|feyenoord|utrecht|twente|vitesse|heerenveen|willem ii|nec|sparta|anderlecht|club brugge|genk|gent|standard|arsenal|chelsea|liverpool|everton|tottenham|spurs|united|city|villa|newcastle|bayern|dortmund|leverkusen|schalke|gladbach|leipzig|hamburger|werder|real madrid|barcelona|atletico|sevilla|valencia|villarreal|betis|bilbao|juventus|inter|milan|napoli|roma|lazio|fiorentina|atalanta|psg|paris saint-germain|marseille|lyon|monaco|lille|galatasaray|fenerbahce|besiktas|trabzonspor|benfica|porto|sporting|celtic|rangers)(?![a-z])/;

const LIVE = 'live|en direct|en vivo|en directo|in diretta|diretta|canli|rechtstreeks|ao vivo|directo';
const LIVE_AT = new RegExp(`^\\s*[\\[(]?(?:${LIVE})[\\])]?(?:\\s*[:|.\\-!]+\\s*|\\s+)|[\\s\\-|:]*[\\[(](?:${LIVE}|l)[\\])]\\s*|[\\s\\-|:,]+(?:${LIVE})\\s*$`);
const B = (words) => new RegExp(`(^|[^a-z0-9])(?:${words})(?![a-z0-9])`);
const REPEAT = B("repeat|replay|re-?run|re-?live|encore|herhaling|hh|wdh\\.?|wiederholung|rediffusion|rediff\\.?|redifusion|repeticion|en diferido|diferido|differe|replica|differita|tekrar|tekrari|classics?|klassiekers?|klassiker|throwback|retro|greatest");
const REPEAT_MARK = /[([](r|h|w|rpt|rep)[)\]]/;
const CUTS = B("highlights?|samenvatting(en)?|zusammenfassung(en)?|resume|resumen|sintesi|ozet(i|leri)?|goals?|goles|buts|best of|the best|top \\d+|hoogtepunten|hohepunkte|temps forts|compilation");
const STUDIO = B("studio|magazine|magazin|talk|show|news|nieuws|nachrichten|noticias|notizie|haber(ler|i)?|journal|preview|previa|review|recap|round-?up|countdown|voorbeschouwing|nabeschouwing|vorberichte?|nachberichte?|analy(se|sis|ses)|documentary|documentaire|dokumentation|docu|making of|press conference|persconferentie|pressekonferenz|conference de presse|rueda de prensa|podcast|interview|matchday live|match of the day|sportschau|sportstudio|weather|weer|wetter|meteo|teleshopping|build-?up|warm-?up show|legends|story|stories|uncovered|inside|series|episode|aflevering|folge|afl\\.?|pre-?match|post-?match|draw|loting|auslosung|draft");
// Words that say "this is not a side", next to a dash.
const NOT_SIDE = B("round|ronde|speelronde|matchday|spieltag|journee|jornada|giornata|hafta|day|dag|tag|jour|dia|gun|stage|etappe|etape|etapa|tappa|session|sessie|qualifying|qualifications?|kwalificatie|qualifikation|qualifiche|clasificacion|practice|training|free|race|rennen|course|carrera|gara|yaris|finals?|finale|halve|kwartfinale|halbfinale|viertelfinale|quarter-?finals?|semi-?finals?|demi-?finale|group|groep|gruppe|groupe|grupo|part|deel|teil|partie|parte|week|court|centre court|first half|second half|monday|tuesday|wednesday|thursday|friday|saturday|sunday|maandag|dinsdag|woensdag|donderdag|vrijdag|zaterdag|zondag|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|morning|evening|night|tonight|vandaag|heute|special|event|events|world cup|championships?|kampioenschap|weltcup|coupe du monde|warm-?up|main card|prelims|victims|unit|movie|film|s\\d+ ?e\\d+|season|seizoen|staffel|saison|extra|time|grand prix|gp");
const EVENT = B("grand prix|gran premio|grosser preis|großer preis|gp|race|rennen|course|carrera|gara|yaris|sprint|qualif\\w*|kwalificatie|clasificacion|finals?|finale|semi-?finals?|halve finales?|kwartfinales?|quarter-?finals?|demi-?finales?|halbfinale|viertelfinale|stage|etappe|etape|etapa|tappa|round|ronde|day|dag|tag|session|sessie|heat|fight night|main card|title fight|open|cup|masters|championships?|kampioenschap|tour|tournament|toernooi|turnier|tournoi|torneo|turnuva|\\d+ ?(km|e|\\.) ?(etappe|etape)?|rally|rallye|center court|centre court|court \\d+|practice|training|roubaix|vlaanderen|\\d{2,3}");
const SIDE_TAIL = /\s*(?:[-,]\s*)?(?:live|hd|uhd|4k|\d{1,2}[:.]\d{2}(?: ?uur)?|\(.*\)?|\[.*\]?|20\d\d)\s*$/i;

const find = (list, p) => { for (const c of list) { const m = c.re.exec(p); if (m) return { ...c, at: m.index + m[1].length, end: m.index + m[0].length }; } return null; };
const fits = (list, p) => list.some((c) => c.re.test(p));

// One side of a match, cleaned; '' when this cannot be the name of a team or a player.
function side(s) {
  let t = s.trim(), was;
  // "Voetbal Ajax" and "Premier League Arsenal": what stands before the name goes
  for (const list of [COMPS, WORDS.slice(-2, -1)]) { const c = find(list, plain(t)); if (c && c.at === 0) t = t.slice(c.end).trim(); }
  do { was = t; t = t.replace(SIDE_TAIL, '').replace(/^[\s\-:,.|]+|[\s\-:,|]+$/g, ''); } while (t !== was);
  const p = plain(t);
  if (t.length < 2 || t.length > 60 || t.split(/\s+/).length > 7 || !/\p{L}/u.test(t) || !/^[\p{Lu}\p{Lo}\p{N}]/u.test(t)) return '';
  if (/^(men|women|men's|women's|heren|dames|vrouwen|mannen|herren|damen)$/.test(p) || NOT_SIDE.test(p) || STUDIO.test(p) || CUTS.test(p) || REPEAT.test(p) || /[?!"]/.test(t)) return '';
  return t;
}
function sides(seg, sure) {
  const p = plain(seg);
  const cut = (m) => { const a = side(seg.slice(0, m.index)), b = side(seg.slice(m.index + m[0].length).split(/\s+-\s+/)[0]); return a && b && plain(a) !== plain(b) ? [a.split(/\s+[-–—]\s+/).pop(), b] : null; };
  let m = /\s(?:vs?\.?|versus|contre|contra|gegen|tegen|x|×|@)\s/.exec(p);
  if (m) return cut(m);
  const parts = seg.split(/\s+[-–—]\s+|\s+[-–—](?=\p{Lu})|(?<=\p{L})[-–—]\s+/u).map(side).filter((x) => x && !/^[\d\s.]+$/.test(x));
  if (parts.length >= 2) return plain(parts[0]) !== plain(parts[1]) ? [parts[0], parts[1]] : null;
  // "Ajax-PSV", only when the title itself says it is sport: too many real names have a hyphen
  if (sure && (m = /^([^-–]{3,})[-–]([^-–]{3,})$/.exec(seg.trim())) && !/\b(saint|st|sint|al|bodo|vitoria|baden)$/.test(plain(m[1]).trim())) {
    const a = side(m[1]), b = side(m[2]); if (a && b) return [a, b];
  }
  return null;
}

// What a programme is. onSport: the channel is a sports channel. desc only helps to name the sport and the competition.
// -> null, or { kind: 'match' | 'event' | 'repeat' | 'cuts' | 'show', live, sport, comp, a, b, title }
function readTitle(raw, onSport, desc) {
  let t = String(raw || '').slice(0, 220).replace(/[ᴸᴵⱽᴱᶫᶦᵛᵉ]{4}/g, 'LIVE').replace(/\s+/g, ' ').trim();
  if (t.length < 3) return null;
  let p = plain(t);
  if (!onSport && !ANY.test(p)) return null;
  const comp = find(COMPS, p), word = find(WORDS, p);
  if (!onSport && !comp && !word) return null;
  let live = false, m;
  for (let i = 0; i < 3 && (m = LIVE_AT.exec(p)); i++) { live = true; t = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).trim(); p = plain(t); }
  t = t.replace(/^\d{1,2}[:.]\d{2}\s*(uur|uhr|h)?\s*[-:|]?\s*/i, ''); p = plain(t);
  if (REPEAT_MARK.test(p) || REPEAT.test(p)) return { kind: 'repeat', live: false };
  if (CUTS.test(p)) return { kind: 'cuts', live: false };
  const d = desc ? plain(String(desc).slice(0, 300)) : '';
  // A competition keeps its place in line when it carries a dash itself (Paris-Roubaix, DFB-Pokal).
  const whole = comp && /-/.test(t.slice(...at(comp, p))) ? t.slice(0, at(comp, p)[0]) + ' : ' + t.slice(at(comp, p)[1]) : t;
  const segs = whole.split(/\s*[:|•·;]\s+|\s+[:|•·]\s*|,\s+|\s*[()[\]]\s*/).map((x) => x.trim()).filter(Boolean);
  let two = null;
  for (const s of segs) if ((two = sides(s, !!(comp || word || live)))) break;
  if (!two && STUDIO.test(p)) return { kind: 'show', live: false };
  if (two && STUDIO.test(plain(segs.filter((s) => !s.includes(two[0])).join(' ')))) return { kind: 'show', live: false };
  // "Batman v Superman" on a film channel never gets here; on a sports channel a match names no sport at all quite often.
  const hint = comp || word || (d && (find(COMPS, d) || find(WORDS, d))) || null;
  const c = comp || (d && find(COMPS, d)) || null;
  if (two) {
    const sport = hint ? hint.sport : CLUBS.test(plain(two[0])) || CLUBS.test(plain(two[1])) ? 'football' : 'other';
    return { kind: 'match', live, sport, comp: c && c.sport === sport ? c.name : cupIn(segs, two), a: two[0], b: two[1], title: two.join(' - ') };
  }
  const own = comp || word;
  if (own && (live || EVENT.test(p) || (comp && onSport && comp.sport !== 'football'))) return { kind: 'event', live, sport: own.sport, comp: comp ? comp.name : '', a: '', b: '', title: t.replace(/^[\s\-:|]+|[\s\-:|]+$/g, '').slice(0, 90) };
  return null;
}
function at(c, p) { const m = c.re.exec(p); return m ? [m.index + m[1].length, m.index + m[0].length] : [0, 0]; }
// A competition Orbyt does not know, by the words such names have.
const CUP = B('cup|league|liga|ligi|lig|pokal|beker|coupe|copa|coppa|kupasi|divisie|division|trophy|masters|friendly|friendlies|oefenwedstrijd|testspiel|amical|amistoso|amichevole');
function cupIn(segs, two) {
  for (const s of segs) for (const x of s.split(/\s+[-–—]\s+/)) if (x.length < 40 && !x.includes(two[0]) && !x.includes(two[1]) && CUP.test(plain(x))) return x.trim();
  return '';
}

const SPORT_CHANNEL = /(^|[^a-z])(sport\w*|deportes?|esportes?|spor|sportv|eurosports?|supersports?|espn ?\d*|dazn ?\d*|bein|ziggo ?sport\w*|viaplay|setanta|movistar (laliga|liga|deportes)|laliga|f1 ?tv|nba|nfl|mlb|nhl|ufc|tennis|golf|bundesliga|football|voetbal|futbol|fussball|soccer|motorsport|fight|sky sport\w*|tnt sports?|rmc sport|arena sport|polsat sport|s ?sport ?\d*|tivibu|canal\+ (sport|foot)|match!? ?tv|sport1)(?![a-z])/;
const isSportName = (s) => SPORT_CHANNEL.test(plain(String(s || '')));

// ---------- the same thing on several channels ----------
const SHORT = { 'man utd': 'manchester united', 'man united': 'manchester united', 'man city': 'manchester city', psg: 'paris saint germain', spurs: 'tottenham hotspur', inter: 'internazionale', 'inter milan': 'internazionale', 'inter milaan': 'internazionale', 'bayern munich': 'bayern munchen', 'bvb': 'borussia dortmund', barca: 'barcelona' };
const DROP = new Set(['fc', 'afc', 'sc', 'cf', 'ac', 'as', 'ss', 'fk', 'sk', 'sv', 'bv', 'rc', 'cd', 'ud', 'club', 'de', 'the', '1']);
const OTHER_TEAM = /^(jong|young|youth|u\d\d|o\d\d|ii|b|women|w|vrouwen|frauen|dames|feminin|femenino|ladies|wfc)$/;
function nameKey(s) {
  const w = plain(s).replace(/['.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const kept = w.split(' ').filter((x) => !DROP.has(x)).join(' ') || w;
  return (SHORT[kept] || kept).slice(0, 60);
}
function sameSide(x, y) {
  if (x === y) return true;
  const a = x.split(' '), b = y.split(' ');
  if (a.filter((w) => OTHER_TEAM.test(w)).join() !== b.filter((w) => OTHER_TEAM.test(w)).join()) return false;
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  return s.every((w) => l.includes(w)) && s.join('').length > 3;
}
const HOUR = 3600e3;
// items: [{ id, start, end, title, r }] with r from readTitle, any order -> one entry per match or event, by time
function group(items) {
  const out = [];
  const list = items.filter((x) => x.r && (x.r.kind === 'match' || x.r.kind === 'event')).sort((a, b) => a.start - b.start);
  const keyed = new Map();
  let first = 0;
  for (const x of list) {
    const r = x.r, match = r.kind === 'match', ka = nameKey(r.a), kb = nameKey(r.b), kt = nameKey(r.title);
    while (first < out.length && out[first].seen < x.start - HOUR) first++;
    let g = null;
    for (let i = first; i < out.length && !g; i++) {
      const o = out[i];
      if (o.kind !== r.kind || o.sport !== r.sport && match === false) continue;
      if (match ? (sameSide(o.ka, ka) && sameSide(o.kb, kb)) || (sameSide(o.ka, kb) && sameSide(o.kb, ka))
        : x.start - o.seen <= 20 * 60e3 && (o.kt === kt || (o.comp && o.comp === r.comp && (r.sport === 'motorsport' || r.sport === 'cycling')))) g = o;
    }
    if (g && !g.ch.some((c) => c.id === x.id)) {
      g.ch.push({ id: x.id, start: x.start, end: x.end });
      if (!g.comp && r.comp) g.comp = r.comp;
      if (g.sport === 'other' && r.sport !== 'other') g.sport = r.sport;
      g.live = g.live || r.live; g.end = Math.max(g.end, x.end);
      continue;
    }
    if (g) { g.end = Math.max(g.end, x.end); const c = g.ch.find((y) => y.id === x.id); c.end = Math.max(c.end, x.end); continue; } // cut in two by the guide
    // The same two again later on, without the word live: a repeat. Only the first showing counts.
    const k = match ? [ka, kb].sort().join('|') : r.sport + '|' + kt;
    const before = keyed.get(k);
    if (before && !r.live && x.start - before < 72 * HOUR) continue;
    if (!before) keyed.set(k, x.start);
    out.push({ k, ka, kb, kt, seen: x.start, kind: r.kind, sport: r.sport, comp: r.comp || '', a: r.a, b: r.b, title: r.title, live: r.live, start: x.start, end: x.end, ch: [{ id: x.id, start: x.start, end: x.end }] });
  }
  // Channels open their coverage at different times: the start most of them give is the one, the later one when they disagree.
  for (const g of out) {
    const n = new Map(); for (const c of g.ch) n.set(c.start, (n.get(c.start) || 0) + 1);
    g.start = [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
    g.id = g.k + '@' + g.start;
  }
  return out.sort((a, b) => a.start - b.start);
}
const followed = (ev, list) => list.some((f) => (f.t === 'comp' ? !!ev.comp && nameKey(ev.comp) === f.k : ev.kind === 'match' && (ev.ka === f.k || ev.kb === f.k)));

module.exports = { readTitle, isSportName, group, nameKey, followed, register };

// ---------- in the app ----------
function register(ctx) {
  const QUIET = !!process.env.ORBYT_QUIET;
  let made = {};              // tests only: programmes added to what the scanner sees
  let kept = null;            // { guide, sig, events, sport }: the last scan, good until the guide or the list of channels changes
  let busy = null, dutch = false;

  async function scan() {
    if (busy) return busy;
    const account = ctx.activeId;
    const p = (async () => {
      const list = await ctx.shown('live'); // locked and hidden channels are never read
      const cats = new Map((await ctx.source.categories('live')).map((c) => [String(c.id), isSportName(c.name)]));
      const sport = list.filter((c) => cats.get(String(c.cat)) || isSportName(c.name));
      const ids = new Set(sport.map((c) => String(c.id)));
      let guide;
      // Without one file for the whole guide every channel is a question to the provider: only the sports channels, and not too many.
      if (ctx.source.guideAll) guide = (await ctx.guide.whole());
      else if (kept && kept.asked > Date.now() - 30 * 60e3 && kept.guide.for === account) guide = kept.guide;
      else guide = { for: account, data: await ctx.guide.range(sport.slice(0, 150).map((c) => c.id), Date.now() - 24 * HOUR, Date.now() + 48 * HOUR) };
      const sig = account + '|' + list.length + '|' + list.reduce((h, c) => (h * 31 + (+c.id || String(c.id).length)) % 1e9, 7) + '|' + Object.keys(made).length + (made.t || '');
      if (kept && kept.guide === guide && kept.sig === sig) return kept;
      const from = Date.now() - 26 * HOUR, to = Date.now() + 50 * HOUR, items = [];
      let n = 0, t = Date.now();
      const data = (guide && guide.data) || {};
      for (const c of list) {
        const on = ids.has(String(c.id)), progs = data[c.id], extra = made.d && made.d[c.id];
        for (const x of extra || progs || []) {
          if (++n % 200 === 0 && Date.now() - t > 8) { await new Promise((r) => setImmediate(r)); t = Date.now(); }
          if (!(x.end > from && x.start < to && x.end > x.start)) continue;
          const r = readTitle(x.title, on, x.desc);
          if (r && (r.kind === 'match' || r.kind === 'event')) items.push({ id: c.id, start: x.start, end: x.end, r });
        }
        if (items.length > 20000) break;
      }
      if (ctx.activeId !== account) throw new Error('Another account was opened.');
      kept = { guide, sig, asked: Date.now(), events: group(items), sport: sport.map((c) => c.id), empty: !Object.keys(data).length };
      return kept;
    })();
    busy = p;
    try { return await p; } finally { if (busy === p) busy = null; }
  }

  // ----- who you follow: part of the person who watches, so it is read again every time -----
  function mine() {
    if (!ctx.user) return { follow: [], told: [] };
    const all = ctx.user.mine && typeof ctx.user.mine === 'object' ? ctx.user.mine : (ctx.user.mine = {});
    const m = all.sport && typeof all.sport === 'object' ? all.sport : (all.sport = {});
    m.follow = (Array.isArray(m.follow) ? m.follow : []).filter((f) => f && typeof f.k === 'string' && typeof f.n === 'string' && (f.t === 'team' || f.t === 'comp')).slice(0, 100);
    m.told = (Array.isArray(m.told) ? m.told : []).filter((x) => x && typeof x.k === 'string' && x.t > Date.now() - 48 * HOUR).slice(-80);
    return m;
  }
  ctx.handle('sport.follow', (t, name, on) => {
    if (!ctx.user || (t !== 'team' && t !== 'comp') || typeof name !== 'string') throw new Error('Orbyt cannot follow this.');
    const n = name.replace(/\s+/g, ' ').trim().slice(0, 60), k = nameKey(n);
    if (k.length < 2) throw new Error('That name is too short to follow.');
    const m = mine();
    m.follow = m.follow.filter((f) => !(f.t === t && f.k === k));
    if (on) { if (m.follow.length >= 100) throw new Error('You already follow 100 teams and competitions. Remove one first.'); m.follow.push({ t, k, n }); }
    ctx.saveUser(); plan(400);
    return m.follow;
  });
  ctx.handle('sport.follows', () => mine().follow);
  ctx.handle('sport.replan', () => { plan(400); });

  // Everything from now on, for the channels the window may show.
  ctx.handle('sport.today', async (ids, lang) => {
    if (!Array.isArray(ids) || ids.length > 200000) throw new Error('Which channels?');
    dutch = lang === 'nl';
    const allow = new Set(ids.map(String)), now = Date.now(), s = await scan(), follow = mine().follow;
    const events = [];
    for (const g of s.events) {
      if (g.end <= now || events.length >= 600) continue;
      const ch = g.ch.filter((c) => allow.has(String(c.id)) && c.end > now);
      if (ch.length) events.push({ ...g, ch, mine: followed(g, follow) });
    }
    return { events, sport: s.sport.filter((id) => allow.has(String(id))).slice(0, 60), follow, empty: s.empty };
  });

  // ----- never missing the start: one timer, for the next match or for a fresh look at the guide -----
  let timer = null, round = 0;
  function plan(wait = 0) { clearTimeout(timer); timer = null; const me = ++round; if (wait) timer = setTimeout(() => work(me), wait); else return work(me); }
  async function work(me) {
    if (!ctx.user || !ctx.source || ctx.pref('sport.tell', true) === false || !mine().follow.length) return;
    let next = Date.now() + HOUR;
    try {
      const before = Math.min(60, Math.max(1, +ctx.pref('sport.before', 5) || 5)) * 60e3, s = await scan();
      if (me !== round || !ctx.user) return;
      const m = mine(), now = Date.now();
      for (const g of s.events) {
        if (g.start < now - 10 * 60e3 || !followed(g, m.follow) || m.told.some((x) => x.k === g.k && Math.abs(x.t - g.start) < 8 * HOUR)) continue;
        if (g.start - before > now) { next = Math.min(next, g.start - before); continue; }
        m.told.push({ k: g.k, t: g.start }); ctx.saveUser();
        await tell(g);
        if (me !== round || !ctx.user) return;
      }
    } catch { next = Date.now() + 10 * 60e3; }
    if (me === round) timer = setTimeout(() => work(me), Math.max(1000, next - Date.now()));
  }
  async function tell(g) {
    const playing = ctx.player.open() && ctx.mpv.current();
    if (playing && g.ch.some((c) => String(c.id) === String(playing.chId) || String(c.id) === String(playing.liveId))) return; // already watching it
    const ch = [];
    for (const c of g.ch.slice(0, 12)) if (!(await ctx.isSecret('live', c.id))) ch.push(c);
    if (!ch.length) return;
    const ev = { id: g.id, kind: g.kind, sport: g.sport, comp: g.comp, a: g.a, b: g.b, title: g.title, start: g.start, end: g.end, ch };
    ctx.send('sport.soon', ev);
    if (require('electron').BrowserWindow.getFocusedWindow()) return;
    const c = (await ctx.shown('live')).find((x) => x.id === ch[0].id), name = c ? cleanChannel(c.name).name || c.name : '', min = Math.round((g.start - Date.now()) / 60e3);
    const when = min > 0 ? (dutch ? `Begint over ${min} ${min === 1 ? 'minuut' : 'minuten'}` : `Starts in ${min} minute${min === 1 ? '' : 's'}`) : dutch ? 'Is begonnen' : 'Has started';
    ctx.notify({ kind: 'sport', title: g.title, body: `${when}${name ? (dutch ? ' op ' : ' on ') + name : ''}. ${dutch ? 'Klik om te kijken.' : 'Click to watch.'}`, data: { id: g.id }, click: () => { ctx.show(); ctx.send('sport.watch', ev); } });
  }
  ctx.onAccount(() => { kept = null; made = {}; plan(20000); });
  ctx.onQuit(() => clearTimeout(timer));

  // The note over a picture that fills the window, and its answer.
  ctx.handle('sport.card', (o) => {
    if (!o || typeof o !== 'object' || !(o.start > 0) || !(o.end > 0)) return;
    ctx.player.send('sport.soon', { id: String(o.id).slice(0, 200), title: String(o.title).slice(0, 140), channel: String(o.channel || '').slice(0, 80), start: +o.start, end: +o.end });
  });
  ctx.player.handle('sport.answer', (id, watch) => { ctx.send('sport.answered', { id: String(id).slice(0, 200), watch: watch === true }); });

  if (QUIET) ctx.handle('test.sport', (d) => { made = d ? { d, t: Date.now() } : {}; if (ctx.user) mine().told = []; plan(200); return true; });
}
