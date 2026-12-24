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

