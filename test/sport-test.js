'use strict';
// node test/sport-test.js      reading programme titles: what is a match, what is not, and the same match on several channels
const { readTitle, isSportName, group, nameKey, followed } = require('../src/features/sport.js');
let ok = 0, bad = 0;
const check = (name, yes, got) => { if (yes) ok++; else { bad++; console.log('FAIL', name, '->', JSON.stringify(got)); } };

// title | side | side | sport | competition ('' = none) ; all on a sports channel
const MATCH = `
Ajax - PSV|Ajax|PSV|football|
Ajax – PSV|Ajax|PSV|football|
Ajax v PSV|Ajax|PSV|football|
Ajax vs PSV|Ajax|PSV|football|
Ajax vs. PSV|Ajax|PSV|football|
Ajax x PSV|Ajax|PSV|football|
LIVE: Ajax - PSV|Ajax|PSV|football|
Live Ajax - PSV|Ajax|PSV|football|
[LIVE] Ajax - PSV|Ajax|PSV|football|
Ajax - PSV (LIVE)|Ajax|PSV|football|
Ajax - PSV LIVE|Ajax|PSV|football|
ᴸᶦᵛᵉ Ajax - PSV|Ajax|PSV|football|
20:45 Ajax - PSV|Ajax|PSV|football|
Eredivisie: Ajax - PSV|Ajax|PSV|football|Eredivisie
Eredivisie - Ajax - PSV|Ajax|PSV|football|Eredivisie
Ajax - PSV - Eredivisie|Ajax|PSV|football|Eredivisie
Ajax - PSV (Eredivisie)|Ajax|PSV|football|Eredivisie
Voetbal: Eredivisie, Ajax - PSV|Ajax|PSV|football|Eredivisie
Voetbal: Eredivisie: Ajax - PSV (speelronde 12)|Ajax|PSV|football|Eredivisie
Voetbal Ajax - PSV|Ajax|PSV|football|
Eredivisie: Ajax-PSV|Ajax|PSV|football|Eredivisie
TOTO KNVB Beker: Go Ahead Eagles - AZ|Go Ahead Eagles|AZ|football|KNVB Beker
Keuken Kampioen Divisie: Jong Ajax - FC Den Bosch|Jong Ajax|FC Den Bosch|football|Keuken Kampioen Divisie
WK-kwalificatie: Nederland - Polen|Nederland|Polen|football|International
Premier League: Arsenal v Chelsea|Arsenal|Chelsea|football|Premier League
Live Premier League Football: Everton v Fulham|Everton|Fulham|football|Premier League
Premier League | Manchester United vs Liverpool|Manchester United|Liverpool|football|Premier League
Brighton & Hove Albion v Aston Villa|Brighton & Hove Albion|Aston Villa|football|
FA Cup: Wrexham v Sheffield Wednesday|||football|
UEFA Champions League - Real Madrid CF v FC Barcelona|Real Madrid CF|FC Barcelona|football|Champions League
Champions League: Paris Saint-Germain - Olympique Lyonnais|Paris Saint-Germain|Olympique Lyonnais|football|Champions League
Paris Saint-Germain v Marseille|Paris Saint-Germain|Marseille|football|
Fußball: Bundesliga, 12. Spieltag: FC Bayern München - Borussia Dortmund|FC Bayern München|Borussia Dortmund|football|Bundesliga
LIVE Bundesliga: 1. FC Köln - VfB Stuttgart|1. FC Köln|VfB Stuttgart|football|Bundesliga
DFB-Pokal: Arminia Bielefeld - Bayer 04 Leverkusen|Arminia Bielefeld|Bayer 04 Leverkusen|football|DFB-Pokal
2. Bundesliga: Hertha BSC gegen Hamburger SV|Hertha BSC|Hamburger SV|football|2. Bundesliga
Football : Ligue 1 : Lyon - Monaco|Lyon|Monaco|football|Ligue 1
Ligue 1 - OM contre PSG|OM|PSG|football|Ligue 1
En direct : Coupe de France, Lens - Lille|Lens|Lille|football|Coupe de France
Fútbol: LaLiga: Real Betis - Sevilla FC|Real Betis|Sevilla FC|football|LaLiga
LaLiga EA Sports: Girona - Getafe|Girona|Getafe|football|LaLiga
En vivo: Copa del Rey, Athletic Club - Osasuna|Athletic Club|Osasuna|football|Copa del Rey
Calcio: Serie A, Juventus - Inter|Juventus|Inter|football|Serie A
Diretta: Coppa Italia: Napoli - Lazio|Napoli|Lazio|football|Coppa Italia
Serie A Enilive - Atalanta vs Fiorentina|Atalanta|Fiorentina|football|Serie A
Trendyol Süper Lig: Galatasaray - Fenerbahçe|Galatasaray|Fenerbahçe|football|Süper Lig
Canlı: Beşiktaş - Trabzonspor|Beşiktaş|Trabzonspor|football|
Süper Lig | Kasımpaşa - Göztepe|Kasımpaşa|Göztepe|football|Süper Lig
UEFA Europa League: Bodø/Glimt - Roma|Bodø/Glimt|Roma|football|Europa League
Nations League: Türkiye - Nederland|Türkiye|Nederland|football|Nations League
MLS: Inter Miami CF vs. LA Galaxy|Inter Miami CF|LA Galaxy|football|MLS
Jupiler Pro League: Club Brugge - RSC Anderlecht|Club Brugge|RSC Anderlecht|football|Pro League
Women's Champions League: Chelsea FC Women v Lyon|Chelsea FC Women|Lyon|football|Women's Champions League
Winter Cup: Ajax - PSV|Ajax|PSV|football|Winter Cup
NBA: Boston Celtics @ LA Lakers|Boston Celtics|LA Lakers|basketball|NBA
NBA Basketball: Miami Heat vs Chicago Bulls|Miami Heat|Chicago Bulls|basketball|NBA
EuroLeague: Anadolu Efes - Real Madrid|Anadolu Efes|Real Madrid|basketball|EuroLeague
Basketbol: Fenerbahçe Beko - Panathinaikos|Fenerbahçe Beko|Panathinaikos|basketball|
Tennis: Djokovic - Alcaraz|Djokovic|Alcaraz|tennis|
Wimbledon: Sinner v Medvedev|Sinner|Medvedev|tennis|Wimbledon
Wimbledon - Sinner v Medvedev - Semi-final|Sinner|Medvedev|tennis|Wimbledon
Roland-Garros : Swiatek - Gauff|Swiatek|Gauff|tennis|Roland Garros
ATP 500 Rotterdam: Griekspoor - Rune|Griekspoor|Rune|tennis|ATP
NFL: Kansas City Chiefs at Buffalo Bills|||american|
NFL: Kansas City Chiefs @ Buffalo Bills|Kansas City Chiefs|Buffalo Bills|american|NFL
NHL: Rangers vs Bruins|Rangers|Bruins|american|NHL
MLB: New York Yankees v Boston Red Sox|New York Yankees|Boston Red Sox|american|MLB
Premier League Darts: Van Gerwen v Littler|Van Gerwen|Littler|darts|Premier League Darts
UFC 300: Pereira vs Hill|Pereira|Hill|combat|UFC
Boxing: Fury v Usyk|Fury|Usyk|combat|
Boksen: Verhoeven - Hari|Verhoeven|Hari|combat|
Rugby Six Nations: Ireland v France|Ireland|France|other|Six Nations
Handball: THW Kiel - SG Flensburg-Handewitt|THW Kiel|SG Flensburg-Handewitt|other|
Volleybal: Nederland - Polen|Nederland|Polen|other|
Cricket: India v Australia|India|Australia|other|
Hockey: Bloemendaal - Kampong|Bloemendaal|Kampong|other|`.trim().split('\n').map((l) => l.split('|'));
for (const row of MATCH) {
  // the title itself may hold a bar: count from the end
  const [a, b, sport, comp] = row.slice(-4), title = row.slice(0, -4).join('|'), r = readTitle(title, true);
  if (!a) { check(title, r && r.sport === sport, r); continue; }
  check(title, r && r.kind === 'match' && r.a === a && r.b === b && r.sport === sport && r.comp === comp, r);
}
const EVENT = `Formula 1: Monaco Grand Prix|motorsport
LIVE: F1 GP Nederland, race|motorsport
Formule 1 Kwalificatie Zandvoort|motorsport
Formel 1: Großer Preis von Österreich, Rennen|motorsport
MotoGP - Gran Premio d'Italia - Gara|motorsport
Grand Prix|motorsport
Tour de France - Stage 5|cycling
Tour de France: 5e etappe, Lille - Dunkerque|cycling
Wielrennen: Paris-Roubaix|cycling
Milano-Sanremo|cycling
Giro d'Italia - Tappa 12|cycling
Wimbledon - Day 3|tennis
Tennis Open|tennis
Australian Open - Final|tennis
Live: ATP Masters 1000 Paris|tennis
World Darts Championship - Round 2|darts
UFC Fight Night|combat
Golf: The Masters - Round 1|other
Olympic Games - Swimming finals|other`.split('\n').map((l) => l.split('|'));
for (const [t, sport] of EVENT) { const r = readTitle(t, true); check(t, r && (r.kind === 'event' || /etappe, /.test(t)) && r.sport === sport, r); }
// never a live match or event, not even on a sports channel
for (const t of ['News - Weather', 'Sports News - Weekend', 'Matchday Live', 'Champions Night', 'Goal Rush', 'Ajax - PSV (repeat)', 'Herhaling: Ajax - PSV', 'Ajax - PSV (R)', 'Bayern - Dortmund (Wdh.)', 'Rediffusion : Lyon - Monaco',
  'Tekrar: Galatasaray - Fenerbahçe', 'Premier League Highlights', 'Highlights: Ajax - PSV', 'Samenvatting Ajax - PSV', 'Eredivisie samenvattingen', 'Résumé Ligue 1', 'Resumen: Barcelona - Sevilla', 'Sintesi Serie A: Roma - Lazio', 'Özet: Beşiktaş - Göztepe',
  'Zusammenfassung Bundesliga', 'Studio Sport', 'Studio Voetbal: Ajax - PSV', 'Bundesliga Magazine', 'Premier League Preview Show', 'Voorbeschouwing: Ajax - PSV', 'Classic Matches: Brazil v Italy 1970', 'The Making of a Champion - Part 2', 'Match of the Day',
  'Football Stories - Johan', 'Fishing with Friends', 'Poker After Dark', 'Teleshopping', 'Formula 1 Magazine', 'Inside the NBA', 'NBA Top 10', 'Best of Wimbledon', 'Season Review - Week 12', 'Goals of the Week', 'Persconferentie: Ajax - PSV', ''])
  { const r = readTitle(t, true); check('not live: ' + t, !r || !['match', 'event'].includes(r.kind), r); }
// on ordinary channels
for (const t of ['Tom & Jerry', 'Law & Order - Special Victims', 'Law & Order: Special Victims Unit', 'News - Weather', 'Batman v Superman: Dawn of Justice', 'Kramer vs. Kramer', 'Alien vs. Predator', 'Star Wars - A New Hope', 'Spider-Man', 'Mission: Impossible - Fallout', 'Paris - Texas', 'NCIS - Los Angeles', 'Planet Earth - Oceans', 'Ajax - PSV', 'De Slimste Mens - Finale', 'Malcolm X', 'CSI: Miami'])
  { const r = readTitle(t, false); check('film channel: ' + t, r === null, r); }
{ const r = readTitle('Voetbal: Nederland - Duitsland', false); check('match on an ordinary channel', r && r.kind === 'match' && r.a === 'Nederland', r); }
{ const r = readTitle('Heracles - Volendam', true, 'Eredivisie, speelronde 9.'); check('the description names the competition', r && r.comp === 'Eredivisie' && r.sport === 'football', r); }
for (const s of ['NL▌ SPORT', 'Sports', 'Deportes', 'ESPN 2', 'Eurosport 1', 'DAZN 1', 'beIN Sports', 'TR: S Sport 2', 'Ziggo Sport Select', 'Sky Sports F1']) check('sports channel ' + s, isSportName(s), s);
for (const s of ['General', 'Transport TV', 'News', 'Nat Geo', 'Passport', 'UK▌ KIDS', 'Spotlight']) check('no sports channel ' + s, !isSportName(s), s);

// ----- grouping -----
const T = 1.8e12, H = 3600e3, it = (id, title, at, len = 2) => ({ id, start: T + at * H, end: T + (at + len) * H, r: readTitle(title, true) });
let g = group([it(1, 'Ajax - PSV', 0), it(2, 'Eredivisie: Ajax - PSV', 0), it(3, 'LIVE: AFC Ajax v PSV', -0.25), it(4, 'PSV - Ajax', 0), it(5, 'Ajax vs. PSV', 0), it(6, 'Jong Ajax - Jong PSV', 0)]);
check('five channels, one match', g.length === 2 && g.find((x) => x.a === 'Ajax' || x.a === 'AFC Ajax').ch.length === 5, g);
check('kick-off is the start most channels give', g.find((x) => x.ch.length === 5).start === T, g);
check('the competition comes from the channel that names it', g.find((x) => x.ch.length === 5).comp === 'Eredivisie', g);
g = group([it(1, 'Man City v Bayern', 0), it(2, 'Manchester City - Bayern München', 0)]); check('short names', g.length === 1, g);
g = group([it(1, 'Ajax - PSV', 0), it(1, 'Ajax - PSV', 5), it(2, 'Ajax - PSV', 22)]); check('shown again later is a repeat', g.length === 1 && g[0].ch.length === 1, g);
g = group([it(1, 'Formula 1: Monaco Grand Prix', 0), it(2, 'Formule 1 GP Monaco race', 0), it(3, 'Wimbledon - Day 3', 0), it(4, 'Wimbledon - Court 2', 0)]); check('one race, two courts', g.length === 3, g);
g = group([it(1, 'Ajax - PSV', 0)]);
check('follow a team', followed(g[0], [{ t: 'team', k: nameKey('AFC Ajax') }]) && !followed(g[0], [{ t: 'team', k: nameKey('Jong Ajax') }]), g);
check('follow a competition', followed(group([it(1, 'Eredivisie: Ajax - PSV', 0)])[0], [{ t: 'comp', k: nameKey('Eredivisie') }]), g);
{ const t = Date.now(); for (let i = 0; i < 100000; i++) readTitle('Some ordinary programme about nature - part ' + i, i % 10 === 0, 'A description of what it is about.'); const ms = Date.now() - t; check('100,000 titles in ' + ms + ' ms', ms < 8000, ms); console.log('100,000 titles:', ms, 'ms'); }
for (const x of ['-'.repeat(5000), ' v '.repeat(300), '(('.repeat(400), null, 7, {}]) { let r = null; try { readTitle(x, true); r = 1; } catch (e) { r = e.message; } check('odd input', r === 1, r); }
console.log(`${ok} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
