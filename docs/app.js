"use strict";
// refuse to run inside someone else's frame (clickjacking)
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error("framed"); }
const $ = id => document.getElementById(id);
// read the address before supabase-js clears it (confirmation links return here)
const returned = new URLSearchParams(location.hash.slice(1));
const here = location.origin + location.pathname;
const confirmedPage = here + "?confirmed=1";   // email links come back to the app itself
const sb = supabase.createClient(ZIO_CONFIG.url, ZIO_CONFIG.key);
const FREE_LIMIT = 1;   // the database enforces this; here it is only for the text on screen
const POLL_MS = 20000;  // how often an open app looks for new requests
const query = new URLSearchParams(location.search);
const wantsConfirm = query.has("confirm");
const justConfirmed = query.has("confirmed");
// Remembered, so that closing the page doesn't skip the new-password step
const RESET = "zoidMustReset";
if (query.has("reset") || returned.get("type") === "recovery") localStorage.setItem(RESET, "1");
let map, markers, timer, tagCode = "", me = null, tab = "animals";
const openRows = new Set();
let seen = null;   // ids of requests already shown

// All user text goes through textContent, never HTML
function el(tag, text, cls) { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; }
function btn(text, fn, cls) { const b = el("button", text, cls); b.type = "button"; b.onclick = fn; return b; }
function show(id) { for (const s of document.querySelectorAll("section")) s.hidden = s.id !== id; }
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
  if (/ANIMAL_LIMIT/.test(m)) return T("The free plan allows 1 animal.");
  if (/CONFIRM_EMAIL_FIRST/.test(m)) return T("Confirm by email first.");
  if (/sending .*email/i.test(m)) return T("We could not send the email. Please try again later.");
  if (/WAIT/.test(m)) return T("Please wait a couple of minutes before sending again.");
  if (/Too many requests/.test(m)) return T("Too many requests, try again later");
  console.error(e);
  return T(ERRORS[e.code] || "Something went wrong. Please try again.");
}
const fail = e => say(errorText(e), "err");
function check({ data, error }) { if (error) throw error; return data; }
function fields(form) { const o = {}; new FormData(form).forEach((v, k) => { if (typeof v === "string") o[k] = v.trim(); }); return o; }
const photoUrl = path => sb.storage.from("photos").getPublicUrl(path).data.publicUrl;
function photo(a) { const i = el("img", "", "pet"); i.src = photoUrl(a.photo_path); i.alt = T("Picture of ") + a.name; return i; }
const describe = a => [T(a.species), a.breed, T(a.sex), a.colour].filter(Boolean).join(", ");

// The phone's position, or an empty object if refused or unavailable
function getPosition() {
  return new Promise(done => {
    if (!navigator.geolocation) return done({});
    navigator.geolocation.getCurrentPosition(
      p => done({ p_lat: p.coords.latitude, p_lng: p.coords.longitude, p_accuracy: p.coords.accuracy }),
      () => done({}), { enableHighAccuracy: true, timeout: 15000 });
  });
}

async function uploadPhoto(file, uid) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
  const c = el("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);   // re-encoding also removes photo GPS data
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.75));
  const path = uid + "/" + crypto.randomUUID() + ".jpg";
  check(await sb.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" }));
  return path;
}
const removePhoto = path => path && sb.storage.from("photos").remove([path]);

// ---------- finder page (opened by the NFC tag) ----------
async function showTag(code) {
  clearInterval(timer);
  show("");
  say(T("Loading..."));
  const a = check(await sb.rpc("get_tag", { p_code: code }))[0];
  if (!a) return say(T("This tag is not registered."), "err");
  say("");
  const box = $("profile");
  box.replaceChildren();
  if (a.photo_path) box.append(photo(a));
  box.append(el("h2", a.name), el("p", describe(a)));
  if (a.notes) box.append(el("p", T("Notes: ") + a.notes));
  if (a.phone) {
    const link = el("a", T("Call owner: ") + a.phone);
    link.href = "tel:" + a.phone.replace(/[^0-9+]/g, "");
    box.append(link);
  }
  show("found");
  const form = $("contactForm");
  form.hidden = true;
  $("sent").textContent = "";
  $("openContact").hidden = false;
  $("openContact").onclick = () => { form.hidden = false; $("openContact").hidden = true; form.scrollIntoView(); };

  if (!a.missing) {
    const count = el("p", "", "mut");
    const pet = btn("\u2764\uFE0F " + T("Pet {name}", { name: a.name }), () => act(async () => {
      pet.disabled = true;
      const { data: total, error } = await sb.rpc("pet", { p_code: code });
      if (error) { pet.disabled = false; throw error; }
      pet.textContent = "\u2764\uFE0F " + T("You petted {name}", { name: a.name });
      count.textContent = T("Pets so far: {n}", { n: total });
    }), "pet-button");
    box.append(pet, count);
    // tell the owner; the database ignores repeats for 15 minutes
    check(await sb.rpc("send_request", { p_code: code, p_auto: true }));
    return;
  }

  const info = el("p", T("Allow location so the owner can see where {name} was scanned. An alert is sent to the owner either way.", { name: a.name }), "mut");
  box.prepend(el("p", T("REPORTED MISSING. ") + (a.missing_message || ""), "missing"), info);
  // alert first, so the owner hears of the scan even if location is never answered
  check(await sb.rpc("send_request", { p_code: code, p_auto: true }));
  const where = await getPosition();
  if (where.p_lat == null) { info.textContent = T("The owner has been alerted, without your location."); return; }
  check(await sb.rpc("send_request", { p_code: code, p_auto: true, ...where }));
  info.textContent = T("The owner has been alerted with your location.");
}

$("contactForm").onsubmit = async e => {
  e.preventDefault();
  const form = e.target, button = form.querySelector("button"), f = fields(form);
  button.disabled = true;
  try {
    const where = form.elements.loc.checked ? await getPosition() : {};
    check(await sb.rpc("send_request", { p_code: tagCode, p_auto: false, p_message: f.message, p_contact: f.contact || null, ...where }));
    $("sent").textContent = T("Sent to the owner.") + (form.elements.loc.checked && where.p_lat == null ? T(" Your location could not be read.") : "");
  } catch (err) { $("sent").textContent = T("Not sent: ") + errorText(err); }
  button.disabled = false;
};

// ---------- email confirmation for major actions ----------
// The database checks this too. The check here only decides which buttons to offer.
async function confirmedMinutes() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return 0;
  const part = data.session.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const amr = JSON.parse(atob(part)).amr || [];
  const last = Math.max(0, ...amr.filter(e => e.method === "otp" || e.method === "magiclink").map(e => e.timestamp));
  return Math.max(0, Math.ceil((last + 600 - Date.now() / 1000) / 60));
}

async function sendConfirmLink(email) {
  check(await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: here + "?confirm=1" } }));
  say(T("Check your email and press the link on this phone, in this browser."));
}

// "Check your email" screen, so it can't be missed
function showMail(email, text) {
  say("");
  $("mailText").textContent = T(text);
  $("mailTo").textContent = email;
  show("checkmail");
}

async function needConfirm() {
  if (await confirmedMinutes()) return false;
  openTab("settings");
  $("security").open = true;
  say(T("Confirm by email first."), "err");
  return true;
}

async function drawSecurity() {
  const min = await confirmedMinutes();
  $("unlockState").textContent = min ? T("Confirmed. Unlocked for {m} more minutes.", { m: min }) : T("Locked. Confirm by email to make major changes.");
  $("unlock").hidden = !!min;
  $("locked").disabled = !min;
  $("deleteAccount").disabled = !min;
}

// Runs an action and shows its error, if any
async function act(fn) {
  try { await fn(); } catch (e) { fail(e); }
}

// Two taps for anything that can't be undone
function twoTap(button, fn) {
  const first = button.textContent;
  let armed = false;
  button.onclick = () => act(async () => {
    if (!armed) {
      armed = true; button.textContent = T("Tap again to delete for good");
      setTimeout(() => { armed = false; button.textContent = first; }, 5000);
      return;
    }
    armed = false; button.textContent = first;
    await fn();
  });
  return button;
}

// ---------- the app ----------
function openTab(name) {
  tab = name;
  say("");
  for (const v of document.querySelectorAll("[data-view]")) v.hidden = v.dataset.view !== name;
  for (const b of document.querySelectorAll("[data-tab]")) b.setAttribute("aria-current", String(b.dataset.tab === name));
  if (name === "settings") act(drawSecurity);
  if (name === "requests") act(() => drawRequests(true));
  scrollTo(0, 0);
}

async function showPanel() {
  me = check(await sb.from("profiles").select("*").maybeSingle());
  if (!me) {
    // a remembered login for a deleted account, or an account older than the database setup
    await sb.auth.signOut({ scope: "local" });
    show("login");
    return say(T("This account has no profile. Please create it again."), "err");
  }
  $("hello").textContent = T("Hi, ") + me.full_name;
  const lines = [["Full name", me.full_name], ["Email", me.email], ["Phone", me.phone],
    ["Address", me.address + ", " + me.postcode + " " + me.city + ", " + me.country],
    ["Emergency phone (optional)", me.backup_phone]].filter(l => l[1]);
  $("myData").replaceChildren(...lines.flatMap(([k, v]) => [el("dt", T(k)), el("dd", v)]));
  $("langSlot").append($("lang"));
  show("panel");
  openTab(tab);
  await Promise.all([drawAnimals(), drawRequests(false)]);
  clearInterval(timer);
  timer = setInterval(refresh, POLL_MS);
}

// Looks for new requests. Skipped while the app is in the background, to save data.
function refresh() {
  if (document.hidden || $("panel").hidden) return;
  act(() => drawRequests(false));
  if (tab === "settings") act(drawSecurity);
}

async function drawAnimals() {
  const list = check(await sb.from("animals").select("*").order("created_at"));
  $("animals").replaceChildren(...list.map(animalCard));
  if (!list.length) $("animals").append(el("p", T("No animals yet."), "mut"));
  const free = me.plan !== "paid", full = free && list.length >= FREE_LIMIT;
  const count = free ? T("Free plan: {n} of {max} animal", { n: list.length, max: FREE_LIMIT }) : T("Paid plan");
  $("count").textContent = count;
  $("planText").textContent = count;
  $("addBox").hidden = full;
  $("full").hidden = !full;
}

const labelled = (text, input) => { const l = el("label", T(text)); l.append(input); return l; };
function group(title, ...children) {
  const g = el("div", "", "group");
  g.append(el("h4", T(title)), ...children);
  return g;
}

function animalCard(a) {
  const card = el("details", "", "card");
  card.open = openRows.has(a.id);
  card.ontoggle = () => card.open ? openRows.add(a.id) : openRows.delete(a.id);
  const top = el("summary");
  const thumb = a.photo_path ? photo(a) : el("span", "\u{1F43E}");
  thumb.className = "thumb";
  const title = el("span");
  title.append(el("strong", a.name), el("span", describe(a), "mut"));
  if (a.missing) title.append(el("span", T("Reported missing"), "missing"));
  title.append(el("span", "\u2764\uFE0F " + (a.pets || 0), "pets"));
  top.append(thumb, title);
  card.append(top);
  if (a.photo_path) card.append(photo(a));
  card.append(el("p", [a.born && T("Born ") + a.born, a.chip && T("Chip ") + a.chip].filter(Boolean).join(" · "), "mut"));

  const notes = el("textarea"); notes.value = a.notes || ""; notes.maxLength = 300;
  const file = el("input"); file.type = "file"; file.accept = "image/*";
  const phone = el("input"); phone.type = "checkbox"; phone.checked = a.show_phone;
  const phoneLabel = el("label"); phoneLabel.append(phone, T("Show my phone number to finders"));
  const msg = el("input"); msg.value = a.missing_message || ""; msg.maxLength = 300; msg.placeholder = T("Last seen, what to do");

  const update = async changes => {
    check(await sb.from("animals").update(changes).eq("id", a.id));
    await drawAnimals();
    say(T("{name} updated.", { name: a.name }));
  };

  const link = here + "#t=" + a.tag_code;
  const box = el("input"); box.value = link; box.readOnly = true;

  const del = twoTap(btn(T("Delete animal"), null, "danger"), async () => {
    if (await needConfirm()) return;
    const gone = check(await sb.from("animals").delete().eq("id", a.id).select("id"));
    if (!gone.length) throw new Error("CONFIRM_EMAIL_FIRST");
    await removePhoto(a.photo_path);
    openRows.delete(a.id);
    await Promise.all([drawAnimals(), drawRequests(false)]);
  });

  card.append(
    group("Details", labelled("Notes (shown to finders)", notes), labelled("New picture", file), phoneLabel,
      btn(T("Save changes"), () => act(async () => {
        const changes = { notes: notes.value.trim(), show_phone: phone.checked };
        if (file.files[0]) changes.photo_path = await uploadPhoto(file.files[0], a.owner);
        await update(changes);
        if (changes.photo_path) await removePhoto(a.photo_path);
      }))),
    group("Missing", labelled("Missing message", msg),
      btn(T(a.missing ? "Mark as found" : "Report missing"), () => act(() => update({ missing: !a.missing, missing_message: msg.value.trim() })))),
    group("NFC tag", labelled("NFC tag link", box),
      btn(T("Copy tag link"), async () => {
        try { await navigator.clipboard.writeText(link); say(T("Link copied.")); }
        catch { box.select(); say(T("Copy the link from the box.")); }
      }, "alt")),
    group("Remove", el("p", T("Needs email confirmation."), "mut"), del));
  return card;
}

const kind = r => !r.auto ? ": contact request" : r.sighting ? ": scanned while missing" : ": tag scanned";

async function drawRequests(fit) {
  const list = check(await sb.from("requests").select("*, animals(name)").order("created_at", { ascending: false }).limit(100));
  $("badge").textContent = list.length || "";
  // tell the owner about anything new while the app is open
  const fresh = seen && list.find(r => !seen.has(r.id));
  if (fresh) say(fresh.animals.name + T(kind(fresh)));
  seen = new Set(list.map(r => r.id));
  const out = $("reqs");
  out.replaceChildren();
  if (!list.length) out.append(el("p", T("None yet."), "mut"));
  const points = list.filter(r => r.lat != null && r.lng != null);
  $("map").hidden = !points.length;
  // a map can only be measured while its tab is visible
  if (points.length && tab === "requests") {
    if (!map) {
      map = L.map("map", { zoomControl: false });
      L.control.zoom({ zoomInTitle: T("Zoom in"), zoomOutTitle: T("Zoom out") }).addTo(map);
      map.on("popupopen", e => e.popup.getElement().querySelector(".leaflet-popup-close-button")?.setAttribute("aria-label", T("Close popup")));
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
      markers = L.layerGroup().addTo(map);
      fit = true;
    }
    map.invalidateSize();
    markers.clearLayers();
    for (const r of points) {
      const text = el("span", r.animals.name + ", " + new Date(r.created_at).toLocaleString(LANG));
      L.circleMarker([r.lat, r.lng], { radius: 9 }).bindPopup(text).addTo(markers);
    }
    if (fit) map.fitBounds(points.map(r => [r.lat, r.lng]), { maxZoom: 16, padding: [30, 30] });
  }
  for (const r of list) {
    const row = el("div", "", "card");
    row.append(el("h3", r.animals.name + T(kind(r))),
      el("p", new Date(r.created_at).toLocaleString(LANG), "mut"));
    if (r.message) row.append(el("p", r.message));
    if (r.finder_contact) row.append(el("p", T("Finder: ") + r.finder_contact));
    if (r.lat != null) {
      row.append(el("p", T("Location accuracy about {m} m", { m: Math.round(r.accuracy || 0) }), "mut"));
      row.append(btn(T("Show on map"), () => { if (map) map.setView([r.lat, r.lng], 17); $("map").scrollIntoView(); }, "alt"));
    } else if (!r.auto || r.sighting) row.append(el("p", T("No location shared."), "mut"));
    row.append(btn(T("Delete"), () => act(async () => {
      check(await sb.from("requests").delete().eq("id", r.id));
      await drawRequests(false);
    }), "alt"));
    out.append(row);
  }
}

// ---------- forms ----------
async function submit(form, fn) {
  const button = form.querySelector("button");
  button.disabled = true; say("");
  try { await fn(fields(form)); if ($("status").className !== "err") form.reset(); }
  catch (e) { fail(e); }
  button.disabled = false;
}
const onSubmit = (id, fn) => { $(id).onsubmit = e => { e.preventDefault(); submit(e.target, f => fn(f, e.target.elements)); }; };

// passwords are read directly, so spaces in them are kept
onSubmit("loginForm", async (f, inputs) => {
  check(await sb.auth.signInWithPassword({ email: f.email, password: inputs.password.value }));
  await showPanel();
});
$("forgot").onclick = () => act(async () => {
  const input = $("loginForm").elements.email;
  if (!input.value || !input.checkValidity()) return say(T("Type your email first."), "err");
  const email = input.value.trim();
  check(await sb.auth.resetPasswordForEmail(email, { redirectTo: here + "?reset=1" }));
  showMail(email, "If this email has an account, we sent a link to choose a new password.");
});
onSubmit("signupForm", async (f, inputs) => {
  const { email, password, ...data } = f;
  const res = check(await sb.auth.signUp({ email, password: inputs.password.value, options: { data, emailRedirectTo: confirmedPage } }));
  if (!res.session) return showMail(email, "We sent you a confirmation link. Press it to finish creating your account.");
  await showPanel();
});
onSubmit("animalForm", async (f, inputs) => {
  const row = { name: f.name, species: f.species, breed: f.breed, sex: f.sex, born: f.born || null,
    colour: f.colour, chip: f.chip || null, notes: f.notes, show_phone: inputs.show_phone.checked };
  const file = inputs.photo.files[0];
  if (file) row.photo_path = await uploadPhoto(file, me.id);
  const res = await sb.from("animals").insert(row);
  if (res.error) { await removePhoto(row.photo_path); throw res.error; }
  $("addBox").open = false;
  await drawAnimals();
  say(T("{name} saved.", { name: f.name }));
});
onSubmit("resetForm", async (f, inputs) => {
  if (inputs.password.value !== inputs.again.value) return say(T("The two passwords are not the same."), "err");
  check(await sb.auth.updateUser({ password: inputs.password.value }));
  localStorage.removeItem(RESET);
  await sb.auth.signOut({ scope: "others" });   // log out every other device
  await showPanel();
  say(T("Your password is changed."));
});
onSubmit("emailForm", async f => {
  if (await needConfirm()) return;
  check(await sb.auth.updateUser({ email: f.email }, { emailRedirectTo: confirmedPage }));
  say(T("Check both your old and new inbox and press the link in each."));
});
onSubmit("passwordForm", async (f, inputs) => {
  if (await needConfirm()) return;
  check(await sb.auth.updateUser({ password: inputs.password.value }));
  say(T("Password changed."));
});
$("unlock").onclick = () => act(() => sendConfirmLink(me.email));

twoTap($("deleteAccount"), async () => {
  if (await needConfirm()) return;
  // pictures first: once the account is gone, nothing may touch them
  const store = sb.storage.from("photos");
  for (;;) {
    const files = check(await store.list(me.id, { limit: 100 }));
    if (!files.length) break;
    const removed = check(await store.remove(files.map(x => me.id + "/" + x.name)));
    if (!removed.length) break;
  }
  check(await sb.rpc("delete_account"));
  clearInterval(timer);
  await sb.auth.signOut({ scope: "local" });
  seen = null;
  $("topLang").append($("lang"));
  show("login");
  say(T("Your account and data are deleted."));
});

async function logOut() { localStorage.removeItem(RESET); await sb.auth.signOut(); location.replace(here); }
$("logout").onclick = logOut;
$("cancelReset").onclick = logOut;
for (const b of document.querySelectorAll("[data-go]")) b.onclick = () => { say(""); show(b.dataset.go); };
for (const b of document.querySelectorAll("[data-tab]")) b.onclick = () => openTab(b.dataset.tab);

async function start() {
  const m = location.hash.match(/^#t=([0-9a-f]{32})$/);
  if (m) { tagCode = m[1]; return showTag(tagCode); }
  const { data } = await sb.auth.getSession();
  if (location.search) history.replaceState(null, "", here);
  if (returned.has("error") || returned.has("error_description")) {
    localStorage.removeItem(RESET);
    say(T("The link has expired or was already used. Try logging in, or ask for a new link."), "err");
  } else if (returned.has("message")) {
    say(T("One link confirmed. Now press the link sent to your other email address."));
  }
  if (!data.session) {
    localStorage.removeItem(RESET);
    if (justConfirmed && $("status").hidden) say(T("Email confirmed. You can now log in."));
    return show("login");
  }
  if (localStorage.getItem(RESET)) return show("reset");
  if (wantsConfirm) tab = "settings";
  await showPanel();
  if (wantsConfirm) { $("security").open = true; await drawSecurity(); }
  if (justConfirmed && !returned.has("error") && !returned.has("message")) say(T("Email confirmed. Welcome!"));
}
document.addEventListener("visibilitychange", refresh);   // catch up on return
addEventListener("hashchange", () => { if (location.hash.startsWith("#t=")) location.reload(); });
start().catch(fail);
