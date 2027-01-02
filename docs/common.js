"use strict";
// Shared by the app (index.html), the admin panel (admin.html) and the tag check (t.html)

// refuse to run inside someone else's frame (clickjacking)
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error("framed"); }

const $ = id => document.getElementById(id);
const appUrl = new URL("./", location.href).href;   // the address NFC tags point to
// A login is never taken from the address, so a link can't put someone into another account
const sb = supabase.createClient(ZIO_CONFIG.url, ZIO_CONFIG.key, { auth: { detectSessionInUrl: false } });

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
  email_not_confirmed: "Your email is not confirmed yet.",
  otp_expired: "That code is wrong or has expired.",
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
  if (/CHIP_FIRST/.test(m)) return T("Save the chip ID before confirming the tag.");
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
const CODE_METHODS = ["otp", "magiclink"];
// how and when this login was proven
function amr(session) {
  const part = session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(atob(part)).amr || [];
}
// how long a code keeps major actions open; the database has the same two limits
const USER_SECONDS = 600, ADMIN_SECONDS = 1800;
async function confirmedSeconds(lasts = USER_SECONDS) {
  const { data } = await sb.auth.getSession();
  if (!data.session) return 0;
  const last = Math.max(0, ...amr(data.session).filter(e => CODE_METHODS.includes(e.method)).map(e => e.timestamp));
  return Math.max(0, Math.ceil(last + lasts - Date.now() / 1000));
}
const confirmedMinutes = async () => Math.ceil(await confirmedSeconds() / 60);

// ---------- automatic log out ----------
// A login left unused this long is ended on the next visit
const IDLE_DAYS = 30, SEEN = "zoid_seen";
const markSeen = () => localStorage.setItem(SEEN, Date.now());
// A login made with a password alone (before codes were required) is ended
async function endPasswordLogin() {
  const { data } = await sb.auth.getSession();
  if (!data.session || amr(data.session).some(e => CODE_METHODS.includes(e.method))) return;
  await sb.auth.signOut({ scope: "local" });
}
async function endIdleLogin() {
  await endPasswordLogin();
  const last = Number(localStorage.getItem(SEEN));
  const { data } = await sb.auth.getSession();
  // a fresh email code is a new login, however long ago the last visit was
  const idle = data.session && last && Date.now() - last > IDLE_DAYS * 864e5 && !await confirmedSeconds();
  if (idle) await sb.auth.signOut({ scope: "local" });
  markSeen();
  return idle;
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) markSeen();
  else act(async () => { if (await endIdleLogin()) location.reload(); });
});

// ---------- codes from emails ----------
// Every confirmation is a code typed into the page that asked for it; emails hold no links.
// What is waited for is remembered for an hour, as phones may reload the page while the email is read.
const CODE = "zoidCode", DONE = "zoidDone", RESET = "zoidMustReset";
let codeBack = "";   // the screen to return to, when it is still there
let onConfirmed = () => {};   // set by a page that needs to redraw after a confirmation
let onCodeClosed = () => {};   // set by a page that needs to check itself after Cancel

// what was just confirmed, if the page reloaded because of it
const justDone = sessionStorage.getItem(DONE);
sessionStorage.removeItem(DONE);

function pendingCode() {
  try {
    const p = JSON.parse(localStorage.getItem(CODE));
    if (p && Date.now() - p.at < 36e5) return p;
  } catch {}
  localStorage.removeItem(CODE);
  return null;
}

// kind: signup, login, reset, confirm or email. emails: one code is asked for each, in order.
function waitForCode(kind, emails) {
  localStorage.setItem(CODE, JSON.stringify({ kind, emails, at: Date.now() }));
  codeBack = document.querySelector("body > section:not([hidden])")?.id || "";
  showCode();
}

// True if a code is waited for and its screen is now shown. Call when a page opens.
async function resumeCode() {
  const p = pendingCode();
  if (!p) return false;
  const { data } = await sb.auth.getSession();
  const loggedIn = !!data.session, needsLogin = p.kind === "confirm" || p.kind === "email";
  if (loggedIn !== needsLogin) { localStorage.removeItem(CODE); return false; }
  showCode();
  return true;
}

function showCode(accepted = false) {
  const p = pendingCode();
  if (!p) return;
  say("");
  $("code")?.remove();
  const section = el("section"), form = el("form", "", "card center"), input = el("input");
  section.id = "code";
  input.inputMode = "numeric";
  input.autocomplete = "one-time-code";
  input.required = true;
  input.maxLength = 12;
  const label = el("label", T("Code from the email"));
  label.append(input);
  const sent = p.kind === "reset" ? "If this email has an account, we sent a code to {email}." : "We sent a code to {email}.";
  form.append(el("h2", T("Check your email")));
  if (accepted) form.append(el("p", T("First code accepted. Now the code sent to your other address.")));
  form.append(el("p", T(sent, { email: p.emails[0] })), label,
    el("p", T("It can take a few minutes. Also look in your spam folder."), "mut"),
    el("button", T("Confirm")), btn(T("Cancel"), closeCode, "alt"));
  form.onsubmit = e => { e.preventDefault(); act(() => useCode(input.value.replace(/\s/g, ""))); };
  section.append(form);
  $("status").after(section);
  show("code");
  input.focus();
}

// Back to where the user was
function closeCode() {
  localStorage.removeItem(CODE);
  say("");
  if (!codeBack) return location.reload();
  $("code")?.remove();
  show(codeBack);
  onCodeClosed();
}

async function useCode(token) {
  const p = pendingCode();
  if (!p) return closeCode();
  if (!/^[0-9]{6,10}$/.test(token)) return say(T("That code is wrong or has expired."), "err");
  const type = p.kind === "reset" ? "recovery" : p.kind === "email" ? "email_change" : "email";
  check(await sb.auth.verifyOtp({ email: p.emails[0], token, type }));
  p.emails.shift();
  if (p.emails.length) {
    localStorage.setItem(CODE, JSON.stringify(p));
    return showCode(true);
  }
  localStorage.removeItem(CODE);
  // a confirmation on a screen that is still there needs no reload
  if (p.kind === "confirm" && codeBack) {
    $("code").remove();
    show(codeBack);
    return onConfirmed();
  }
  if (p.kind === "reset") localStorage.setItem(RESET, "1");   // closing the page doesn't skip the new password
  if (p.kind === "email") await sb.auth.refreshSession();
  sessionStorage.setItem(DONE, p.kind);
  location.reload();
}

// A code to log in with, or ("confirm") to unlock major actions for 10 minutes
async function sendConfirmCode(email, kind = "confirm") {
  const sent = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, captchaToken: await captchaToken() } });
  if (sent.error && sent.error.code !== "over_email_send_rate_limit") throw sent.error;
  waitForCode(kind, [email]);   // an earlier code still works if a new one can't be sent yet
  check(sent);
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
