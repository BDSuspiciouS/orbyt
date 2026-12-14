'use strict';
// Cleans up the names providers use ("NL▌ NPO 1 HD 8K ◉ rec") into what people expect to read ("NPO 1"),
// and pulls out the country and picture quality so they can be shown as small labels instead.

const COUNTRIES = {
  NL: 'Netherlands', BE: 'Belgium', DE: 'Germany', AT: 'Austria', CH: 'Switzerland', UK: 'United Kingdom', GB: 'United Kingdom',
  IE: 'Ireland', FR: 'France', ES: 'Spain', PT: 'Portugal', IT: 'Italy', GR: 'Greece', TR: 'Turkey', PL: 'Poland', CZ: 'Czechia',
  SK: 'Slovakia', HU: 'Hungary', RO: 'Romania', BG: 'Bulgaria', RS: 'Serbia', HR: 'Croatia', BA: 'Bosnia', SI: 'Slovenia',
  MK: 'North Macedonia', AL: 'Albania', XK: 'Kosovo', ME: 'Montenegro', SE: 'Sweden', NO: 'Norway', DK: 'Denmark', FI: 'Finland',
  IS: 'Iceland', EE: 'Estonia', LV: 'Latvia', LT: 'Lithuania', UA: 'Ukraine', RU: 'Russia', BY: 'Belarus', US: 'United States',
  USA: 'United States', CA: 'Canada', MX: 'Mexico', BR: 'Brazil', AR: 'Arabic', CL: 'Chile', CO: 'Colombia', PE: 'Peru',
  AU: 'Australia', NZ: 'New Zealand', IN: 'India', PK: 'Pakistan', BD: 'Bangladesh', CN: 'China', JP: 'Japan', KR: 'Korea',
  PH: 'Philippines', TH: 'Thailand', VN: 'Vietnam', ID: 'Indonesia', MY: 'Malaysia', IR: 'Iran', IQ: 'Iraq', SA: 'Saudi Arabia',
  AE: 'Emirates', QA: 'Qatar', KW: 'Kuwait', EG: 'Egypt', MA: 'Morocco', DZ: 'Algeria', TN: 'Tunisia', LY: 'Libya', SY: 'Syria',
  LB: 'Lebanon', JO: 'Jordan', IL: 'Israel', AF: 'Afghanistan', KU: 'Kurdish', AZ: 'Azerbaijan', AM: 'Armenia', GE: 'Georgia',
  NG: 'Nigeria', GH: 'Ghana', KE: 'Kenya', ZA: 'South Africa', SO: 'Somalia', ET: 'Ethiopia', CY: 'Cyprus', MT: 'Malta', LU: 'Luxembourg',
  ARA: 'Arabic', AR_: 'Arabic', AFR: 'Africa', EXYU: 'Ex-Yu', 'EX-YU': 'Ex-Yu', LAT: 'Latino', LATAM: 'Latin America', CARIB: 'Caribbean',
  GER: 'Germany', ENG: 'United Kingdom', FRA: 'France', ITA: 'Italy', ESP: 'Spain', POR: 'Portugal', NED: 'Netherlands', TUR: 'Turkey',
  POL: 'Poland', SWE: 'Sweden', NOR: 'Norway', DEN: 'Denmark', FIN: 'Finland', ALB: 'Albania', GRE: 'Greece', ROM: 'Romania', RUS: 'Russia',
  IND: 'India', PAK: 'Pakistan', CAN: 'Canada', AUS: 'Australia', BEL: 'Belgium', SUI: 'Switzerland', AUT: 'Austria', IRL: 'Ireland',
};
const ALIAS = { GB: 'UK', ENG: 'UK', GER: 'DE', FRA: 'FR', ITA: 'IT', ESP: 'ES', POR: 'PT', NED: 'NL', TUR: 'TR', POL: 'PL', SWE: 'SE',
  NOR: 'NO', DEN: 'DK', FIN: 'FI', ALB: 'AL', GRE: 'GR', ROM: 'RO', RUS: 'RU', IND: 'IN', PAK: 'PK', CAN: 'CA', AUS: 'AU', BEL: 'BE',
  SUI: 'CH', AUT: 'AT', IRL: 'IE', USA: 'US', 'EX-YU': 'EXYU' };

// "NL▌ ", "DE| ", "|UK| ", "[FR] ", "NL: ", "NL - ", "AR - "…
const PREFIX = /^\s*[[(|]?\s*([A-Za-z]{2,5}(?:-[A-Za-z]{2})?)\s*(?:[\])|▌│┃:]|\s[-–]\s)\s*/;
// regional-indicator flag emoji at the start
const FLAG = /^\s*([\u{1F1E6}-\u{1F1FF}]{2})\s*/u;
// junk and quality words providers put at the end of names
const TAIL = /(?:\s|^)(?:8K|4K|UHD|FHD|FULL\s?HD|HD|SD|HEVC|H\.?26[45]|HDR10?|DOLBY|VISION|\d{2,3}\s?FPS|RAW|BACKUP|\(BACKUP\)|LQ|HQ|MULTI(?:AUDIO)?|VIP|PLUS\+?|REC|ᴴᴰ|ᵁᴴᴰ|ᶠᴴᴰ|[◉●○◎★☆✪⁺•|▌│┃*+#-])\s*$/i;

function countryOf(name) {
  const s = String(name || '');
  const f = FLAG.exec(s);
  if (f) {
    const code = [...f[1]].map((ch) => String.fromCharCode(ch.codePointAt(0) - 0x1F1E6 + 65)).join('');
    return { cc: ALIAS[code] || code, rest: s.slice(f[0].length) };
  }
  const m = PREFIX.exec(s);
  if (m) {
    const code = m[1].toUpperCase();
    if (COUNTRIES[code]) return { cc: ALIAS[code] || code, rest: s.slice(m[0].length) };
  }
  return { cc: '', rest: s };
}

function qualityOf(raw) {
  const s = String(raw || '').toUpperCase();
  if (/\b(4K|UHD|2160P?)\b|ᵁᴴᴰ/.test(s) || (/\b8K\b/.test(s) && !/\b(F?HD|SD)\b/.test(s))) return '4K';
  if (/\b(FHD|FULL\s?HD|1080P?)\b|ᶠᴴᴰ/.test(s)) return 'FHD';
  if (/\bHD\b|ᴴᴰ|720P?/.test(s)) return 'HD';
  if (/\bSD\b|\bLQ\b/.test(s)) return 'SD';
  return '';
}
const QRANK = { '4K': 4, FHD: 3, HD: 2, '': 1.5, SD: 1 };

const COMMON = /^(SKY|THE|AND|FOR|NEW|ALL|ONE|TWO|NEWS|LIVE|KIDS|FILM|GOLD|PLUS|ZONE|MAIN|CLUB|TIME|LIFE|HOME|FOOD|STAR|BEST|FREE|TOP|HIT|HITS|MAX|PLAY|SHOW|MUSIC|SPORT|EEN|TWEE|DRIE|NET|VIER|ZES|ACHT|NEGEN|TIEN|DAS|DER|DIE|UND|LES|LE|LA|DE|DU|EL|LOS)$/;
// Words in all capitals become "Title case", but short ones (TV, OD, BBC) stay as they are.
function nicerCase(s) {
  if (!s || /[a-z]/.test(s)) return s;
  // Short words are usually brands (TV, BBC, ESPN, KIKA); common words still get a capital only at the start.
  return s.replace(/[\p{L}\d]+/gu, (w) => (w.length <= 4 && !COMMON.test(w) ? w : w[0] + w.slice(1).toLowerCase()));
}

// Some lists write labels in small capitals ("8ᴋ", "ʜᴅ"); read them as normal letters.
const SMALL = { 'ᴀ': 'A', 'ʙ': 'B', 'ᴄ': 'C', 'ᴅ': 'D', 'ᴇ': 'E', 'ꜰ': 'F', 'ɢ': 'G', 'ʜ': 'H', 'ɪ': 'I', 'ᴊ': 'J', 'ᴋ': 'K', 'ʟ': 'L', 'ᴍ': 'M',
  'ɴ': 'N', 'ᴏ': 'O', 'ᴘ': 'P', 'ʀ': 'R', 'ꜱ': 'S', 'ᴛ': 'T', 'ᴜ': 'U', 'ᴠ': 'V', 'ᴡ': 'W', 'ʏ': 'Y', 'ᴢ': 'Z' };
const unsmall = (s) => String(s || '').replace(/[ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢ]/g, (c) => SMALL[c]);

function cleanChannel(raw) {
  const { cc, rest } = countryOf(unsmall(raw));
  const backup = /\bbackup\b/i.test(rest);
  let name = rest;
  for (let i = 0; i < 8; i++) { const n = name.replace(TAIL, ''); if (n === name) break; name = n; }
  name = name.replace(/\s{2,}/g, ' ').replace(/[\s|▌│┃:-]+$/, '').trim();
  // a country code repeated at the end ("Sportzone DE") is noise once it's a label
  if (cc) name = name.replace(new RegExp(`\\s+${cc}$`), '');
  return { name: nicerCase(name) || String(raw).trim(), cc, quality: qualityOf(rest), backup };
}

function cleanCategory(raw) {
  const { cc, rest } = countryOf(raw);
  const name = nicerCase(rest.replace(/^[\s|▌│┃:-]+|[\s|▌│┃:-]+$/g, '').replace(/\s{2,}/g, ' ')) || String(raw).trim();
  return { name, cc };
}

const countryName = (cc) => COUNTRIES[cc] || cc || 'Other';
// key that matches the same channel in another quality: "npo 1"
const dupKey = (name) => String(name || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

if (typeof module !== 'undefined') module.exports = { cleanChannel, cleanCategory, countryOf, qualityOf, countryName, dupKey, QRANK };
