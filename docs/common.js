"use strict";
// Shared by the app (index.html), the admin panel (admin.html) and the tag check (t.html)

// refuse to run inside someone else's frame (clickjacking)
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error("framed"); }

const $ = id => document.getElementById(id);
const appUrl = new URL("./", location.href).href;   // the address NFC tags point to
const sb = supabase.createClient(ZIO_CONFIG.url, ZIO_CONFIG.key);

// All user text goes through textContent, never HTML
function el(tag, text, cls) { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; }
function btn(text, fn, cls) { const b = el("button", text, cls); b.type = "button"; b.onclick = fn; return b; }
function show(id) { for (const s of document.querySelectorAll("body > section")) s.hidden = s.id !== id; }
// The message box at the top of the page
function say(text, kind = "ok") {
  const box = $("status");
  box.textContent = text || "";
  box.className = kind;
  box.hidden = !text;
  if (text) scrollTo(0, 0);
}
// Server errors are in English: show our own translated text instead
const ERRORS = {
  invalid_credentials: "Wrong email or password.",
  email_not_confirmed: "Your email is not confirmed yet. Open the email we sent you and press the link.",
  over_email_send_rate_limit: "Please wait a minute before asking for another email.",
  over_request_rate_limit: "Too many attempts. Wait a few minutes and try again.",
  user_already_exists: "This email already has an account. Log in or use Forgot password.",
  weak_password: "Choose a stronger password with at least 8 characters.",
  same_password: "The new password must be different from the old one.",
  email_exists: "This email is already used by another account.",
  email_address_invalid: "This email address is not valid.",
  23505: "This chip number is already registered.",
  23514: "One of the fields is not valid. Check it and try again."
};
function errorText(e) {
  const m = e.message || "";
  if (/captcha/i.test(m) || e.code === "captcha_failed") return T("The security check did not pass. Try again.");
  // a sign-up stopped by the database (phone already used) only says "Database error"
  if (/PHONE_TAKEN|Database error saving new user/i.test(m)) return T("This phone number may already have an account. Log in or use Forgot password.");
  if (/OWN_ANIMAL/.test(m)) return T("This is your own animal.");
  if (/ANIMAL_LIMIT/.test(m)) return T("You need a new ZoiD tag to add another animal.");
  if (/CONFIRM_EMAIL_FIRST/.test(m)) return T("Confirm by email first.");
  if (/sending .*email/i.test(m)) return T("We could not send the email. Please try again later.");
  if (/BAD_CHIP/.test(m)) return T("This phone gave no usable chip ID.");
  if (/WRONG_LINK/.test(m)) return T("Wrong tag: it has a different link.");
  if (/CHIP_SET/.test(m)) return T("This tag is already tied to another chip.");
  if (/CHIP_USED/.test(m)) return T("This chip is already tied to another tag.");
  if (/TAG_TAKEN/.test(m)) return T("This tag has already been activated.");
  if (/TAG_NOT_ACTIVE/.test(m)) return T("This tag is not active.");
  if (/LINK_EXPIRED/.test(m)) return T("Time ran out. The link is deleted and anything written with it does not work.");
  if (/NO_SETUP/.test(m)) return T("Tag setup is not open for this animal.");
  if (/TAGLESS_FIRST/.test(m)) return T("Every animal needs a tag before you can add a new one.");
  if (/NO_TAG/.test(m)) return T("Add a ZoiD tag to this card first.");
  if (/NOT_PAID/.test(m)) return T("Add paid time first.");
  if (/ISSUE_LIMIT/.test(m)) return T("You already have 3 open reports.");
  if (/NOT_ADMIN|BAD_VALUE|NOT_YOUR_ANIMAL/.test(m)) return T("That is not allowed.");
  if (/WAIT/.test(m)) return T("Please wait a couple of minutes before sending again.");
  if (/Too many requests/.test(m)) return T("Too many requests, try again later");
  console.error(e);
  return T(ERRORS[e.code] || "Something went wrong. Please try again.");
}
const fail = e => say(errorText(e), "err");
function check({ data, error }) { if (error) throw error; return data; }
const day = d => new Date(d).toLocaleDateString(LANG);
// ---------- email confirmation for major actions ----------
// The database checks this too. The check here only decides which buttons to offer.
async function confirmedSeconds() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return 0;
  const part = data.session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const amr = JSON.parse(atob(part)).amr || [];
  const last = Math.max(0, ...amr.filter(e => e.method === "otp" || e.method === "magiclink").map(e => e.timestamp));
  return Math.max(0, Math.ceil(last + 600 - Date.now() / 1000));
}
const confirmedMinutes = async () => Math.ceil(await confirmedSeconds() / 60);

// ---------- automatic log out ----------
// A login left unused this long is ended on the next visit
const IDLE_DAYS = 30, SEEN = "zoid_seen";
const markSeen = () => localStorage.setItem(SEEN, Date.now());
async function endIdleLogin() {
  const last = Number(localStorage.getItem(SEEN));
  const { data } = await sb.auth.getSession();
  // a fresh email link is a new login, however long ago the last visit was
  const idle = data.session && last && Date.now() - last > IDLE_DAYS * 864e5 && !await confirmedSeconds();
  if (idle) await sb.auth.signOut({ scope: "local" });
  markSeen();
  return idle;
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) markSeen();
  else act(async () => { if (await endIdleLogin()) location.reload(); });
});

// target: which page to come back to ("1" = settings, "admin" = admin panel, "check" = tag check)
async function sendConfirmLink(email, target = "1") {
  check(await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: appUrl + "?confirm=" + target, captchaToken: await captchaToken() } }));
  say(T("Check your email and press the link on this phone, in this browser."));
}

// Runs an action and shows its error, if any
async function act(fn) {
  try { await fn(); } catch (e) { fail(e); }
}

// A smaller JPEG copy of a chosen picture. Re-encoding also removes photo GPS data.
async function shrink(file, max) {
  const bmp = await createImageBitmap(file), k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = el("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, "image/jpeg", 0.75));
}

// Two taps for anything that can't be undone
function twoTap(button, fn, again = "Tap again to delete for good") {
  const first = button.textContent;
  let armed = false;
  button.onclick = () => act(async () => {
    if (!armed) {
      armed = true; button.textContent = T(again);
      setTimeout(() => { armed = false; button.textContent = first; }, 5000);
      return;
    }
    armed = false; button.textContent = first;
    await fn();
  });
  return button;
}


// ---------- NFC (writing and reading only exist in Chrome on Android) ----------
const hasNfc = "NDEFReader" in window;
const linkFor = code => appUrl + "#t=" + code;

async function writeTag(link) {
  say(T("Hold the tag against the back of the phone."));
  await new NDEFReader().write({ records: [{ recordType: "url", data: link }] });
  say(T("Tag written."));
}

// Shown instead of the write buttons on browsers that can't write tags, such as every iPhone browser
function fillNoNfcHelp(box) {
  const steps = el("ol");
  steps.append(...[
    T("Press Copy tag link above."),
    T("Open the free app NFC Tools and choose Write, then Add a record, then URL."),
    T("Paste the whole link and press OK."),
    T("Press Write and hold the top of the iPhone against the tag."),
    T("To check it, choose Read in NFC Tools and hold the tag again. It must show the same link.")
  ].map(text => el("li", text)));
  const app = el("a", T("Get NFC Tools for iPhone"));
  app.href = "https://apps.apple.com/app/id1252962749";
  app.target = "_blank";
  app.rel = "noopener noreferrer";
  box.append(el("p", T("This browser can't write tags. On an iPhone, use the NFC Tools app:")), steps, app,
    el("p", T("On Android, open this page in Chrome to write here.")));
}
for (const box of document.querySelectorAll(".no-nfc")) fillNoNfcHelp(box);

// Reads the next tag held to the phone. Only one read waits at a time.
let reading = null;
const stopReading = () => { reading?.abort(); reading = null; };
async function readTag(result, done) {
  stopReading();
  const reader = new NDEFReader(), stop = reading = new AbortController();
  result.textContent = T("Hold the tag against the back of the phone.");
  await reader.scan({ signal: stop.signal });
  reader.onreading = ({ serialNumber, message }) => {
    stop.abort();
    const links = message.records.filter(r => r.recordType === "url").map(r => new TextDecoder().decode(r.data));
    done(serialNumber.toLowerCase(), links);
  };
}
// Shows in "result" whether the tag holds the right link
const checkTag = (link, result) => readTag(result, (uid, links) => {
  result.textContent = T(links.includes(link) ? "Correct tag." : "Wrong tag: it has a different link.");
});

async function copyText(text, done, failed = "Select the text and copy it.") {
  try { await navigator.clipboard.writeText(text); say(T(done)); }
  catch { say(T(failed)); }
}
const copyLink = link => copyText(link, "Link copied.", "Copy the link shown below the button.");
