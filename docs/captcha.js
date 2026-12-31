// ---------- bot check (hCaptcha) ----------
// Off until config.js has a captchaKey. There is no checkbox; on the free hCaptcha plan most people get a puzzle.
let captchaScript;
function loadCaptcha() {
  captchaScript ||= new Promise((done, failed) => {
    window.zoidCaptcha = done;
    const s = el("script");
    s.src = "https://js.hcaptcha.com/1/api.js?render=explicit&onload=zoidCaptcha&hl=" + LANG;
    s.onerror = () => { captchaScript = null; s.remove(); failed(new Error("CAPTCHA_FAILED")); };
    document.head.append(s);
  });
  return captchaScript;
}
// A one-time token to send with a sign-in request
async function captchaToken() {
  if (!ZIO_CONFIG.captchaKey) return undefined;
  await loadCaptcha();
  const box = el("div");
  document.body.append(box);
  const id = hcaptcha.render(box, { sitekey: ZIO_CONFIG.captchaKey, size: "invisible" });
  try { return (await hcaptcha.execute(id, { async: true })).response; }
  catch { throw new Error("CAPTCHA_FAILED"); }
  finally { hcaptcha.remove(id); box.remove(); }
}
for (const note of document.querySelectorAll(".captcha-note")) note.hidden = !ZIO_CONFIG.captchaKey;
