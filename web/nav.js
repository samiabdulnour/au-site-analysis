/* The session's way in and out on the pages besides the tool (How it works,
   plans, terms): SIGN IN opens the tool's account form, ACCOUNT takes its
   place for a signed-in account (SIGN OUT is a button on that page), and a
   signed-in visitor's band turns yellow as it does on the tool. All are in
   the page from the start, hidden but one, so the nav never gains a word
   after it is drawn; the server's answer only says which. */

(async () => {
  const band = document.querySelector('.band');
  const signIn = document.getElementById('signIn');
  const signOut = document.getElementById('signOut');
  const profile = document.getElementById('profileLink');
  if (!signIn || !signOut) return;
  const show = (authed, required, account) => {
    if (band) band.classList.toggle('hi', authed);
    signIn.hidden = authed;
    // An account's own page, where it also signs out.
    if (profile) profile.hidden = !(authed && account);
    // A session given by the office's code has no account page, so it signs
    // out here; one the server does not require has nothing to sign out of.
    signOut.hidden = !(authed && required) || Boolean(account && profile);
  };
  // Yellow, with ACCOUNT or SIGN OUT, from the start when the last page knew of a
  // session, rather than once the server answers; the answer puts it right
  // either way, and is remembered for the next page.
  try { if (localStorage.getItem('sa:authed')) show(true, true, localStorage.getItem('sa:account')); } catch { /* private mode */ }
  signOut.addEventListener('click', async () => {
    signOut.disabled = true;
    // The server clears the HttpOnly cookie, so the page only asks it to.
    try { await fetch('/api/logout', { method: 'POST' }); } catch { /* ask anyway */ }
    location.reload();
  });
  let me = null;
  try {
    const r = await fetch('/api/me');
    me = r.ok ? await r.json() : null;
  } catch { /* offline: leave it as it stands */ }
  if (!me) return;
  show(Boolean(me.authed), Boolean(me.required), Boolean(me.account));
  try {
    localStorage.setItem('sa:authed', me.authed ? '1' : '');
    localStorage.setItem('sa:account', me.account ? '1' : '');
  } catch { /* private mode */ }
})();
