// Says which English texts have no Dutch yet: node nl-missing.js <worktree> "Text one" "Text two" ...  (or - to read lines from stdin)
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = process.argv[2];
const box = { window: {}, console };
box.window = box; box.self = box;
vm.createContext(box);
const dir = path.join(root, 'renderer');
const files = ['lang-nl.js', ...fs.readdirSync(path.join(dir, 'lang')).filter((f) => /^nl-.*\.js$/.test(f)).sort().map((f) => 'lang/' + f)];
for (const f of files) { try { vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), box, { filename: f }); } catch (e) { console.log('!! ' + f + ': ' + e.message); } }
const nl = box.ORBYT_NL || box.window.ORBYT_NL;
if (!nl) { console.log('no dictionary found; globals: ' + Object.keys(box).join(', ')); process.exit(1); }
let texts = process.argv.slice(3);
if (texts[0] === '-') texts = fs.readFileSync(0, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const has = (t) => Object.prototype.hasOwnProperty.call(nl.exact || {}, t) || (nl.patterns || []).some((p) => p[1] && p[1].test(t));
const miss = texts.filter((t) => !has(t));
console.log(Object.keys(nl.exact || {}).length + ' texts and ' + (nl.patterns || []).length + ' patterns in the dictionary; ' + miss.length + ' of ' + texts.length + ' asked are missing:');
for (const t of miss) console.log('  ' + t);
