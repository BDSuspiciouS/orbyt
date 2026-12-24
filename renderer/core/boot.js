'use strict';
// ---------- boot / login ----------
async function boot() {
  show('loading');
  try {
    const r = await orbyt.restore();
    if (!r) return showLogin();
    useAccount(r);
    if (r.offline) toast('Server unreachable right now: using saved lists.', true);
    await loadAll();
  } catch (e) { showLogin(e.message); }
}
function useAccount(r) {
  S.account = r.account; S.caps = r.caps || { vod: true, series: true, catchup: true };
  S.unlocked = false;
  for (const k of ['live', 'vod', 'series']) Object.assign(S[k], { cat: 'all', q: '', sel: null });
  epgCache.clear(); guideCache.clear();
}

// The sign-in screen is built here, so index.html stays a plain frame.
$('#login').innerHTML = `
<form id="login-form" class="login-card" autocomplete="off">
  <div class="login-head">
    <span class="logo big"></span>
    <h1>Welcome to Orbyt</h1>
    <p>Add the details your IPTV provider gave you.</p>
  </div>
  <div class="src-tabs" role="tablist">
    <button type="button" data-src="xtream" class="active">Xtream Codes</button>
    <button type="button" data-src="m3u">M3U playlist</button>
    <button type="button" data-src="stalker">Portal (MAC)</button>
  </div>
  <div class="src-pane" data-pane="xtream">
    <label>Server<input name="server" placeholder="http://server.tld:8080 or your full M3U link" spellcheck="false"></label>
    <label>Username<input name="username" spellcheck="false"></label>
    <label>Password<input name="password" type="password"></label>
  </div>
  <div class="src-pane hidden" data-pane="m3u">
    <label>Playlist link<div class="with-btn"><input name="url" placeholder="https://… .m3u or .m3u8" spellcheck="false"><button type="button" class="btn small" id="pick-file">Choose file…</button></div></label>
    <div id="file-chip" class="file-chip hidden"></div>
    <label><span>TV guide (XMLTV) <em>optional</em></span><input name="epgUrl" placeholder="https://… .xml or .xml.gz (read from the playlist if left empty)" spellcheck="false"></label>
  </div>
  <div class="src-pane hidden" data-pane="stalker">
    <label>Portal address<input name="portal" placeholder="http://portal.tld:8080/c/" spellcheck="false"></label>
    <label>MAC address<input name="mac" placeholder="00:1A:79:00:00:00" spellcheck="false"></label>
  </div>
  <label><span>Name <em>optional</em></span><input name="acctName" placeholder="e.g. Living room, Sports package" spellcheck="false"></label>
  <div id="login-error" class="form-error hidden"></div>
  <button class="btn primary wide" type="submit"><span>Sign in</span></button>
  <button class="btn ghost wide hidden" type="button" id="login-cancel">Cancel</button>
  <p class="hint">Your details are stored encrypted on this PC and never leave it.</p>
</form>
  `;

let loginSrc = 'xtream', loginFile = '';
function setSrc(t) {
  loginSrc = t;
  $$('.src-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.src === t));
  $$('.src-pane').forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== t));
  const first = $(`.src-pane[data-pane="${t}"] input`); if (first) setTimeout(() => first.focus(), 30);
}
$$('.src-tabs button').forEach((b) => { b.onclick = () => setSrc(b.dataset.src); });
$('#pick-file').onclick = async () => {
  const f = await orbyt.pickPlaylist().catch(() => null);
  if (!f) return;
  loginFile = f;
  const chip = $('#file-chip');
  chip.innerHTML = `<span>${esc(f.split(/[\\/]/).pop())}</span><button type="button" title="Remove">${I.x}</button>`;
  chip.classList.remove('hidden');
  $('button', chip).onclick = () => { loginFile = ''; chip.classList.add('hidden'); };
  $('#login-form [name=url]').value = '';
};
$('#login-cancel').onclick = () => { S.adding = false; show('shell'); showChrome(true); };

function showLogin(err, adding) {
  S.adding = !!adding;
  show('login'); showChrome(false); closeAllPages();
  $('#login-cancel').classList.toggle('hidden', !S.adding);
  $('.login-head h1').textContent = S.adding ? 'Add an account' : 'Welcome to Orbyt';
  const box = $('#login-error');
  box.textContent = err || ''; box.classList.toggle('hidden', !err);
  setSrc(loginSrc);
}

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target, btn = $('button[type=submit]', f);
  btn.disabled = true; btn.firstElementChild.textContent = loginSrc === 'm3u' ? 'Loading playlist…' : 'Connecting…';
  const input = loginSrc === 'xtream' ? { type: 'xtream', server: f.server.value, username: f.username.value, password: f.password.value }
    : loginSrc === 'm3u' ? { type: 'm3u', url: f.url.value, file: loginFile || undefined, epgUrl: f.epgUrl.value }
      : { type: 'stalker', portal: f.portal.value, mac: f.mac.value };
  input.name = f.acctName.value;
  try {
    const r = await orbyt.login(input);
    useAccount(r);
    f.reset(); loginFile = ''; $('#file-chip').classList.add('hidden');
    S.adding = false; S.view = 'home';
    await loadAll();
  } catch (err) {
    showLogin(err.message, S.adding);
  } finally { btn.disabled = false; btn.firstElementChild.textContent = 'Sign in'; }
});

