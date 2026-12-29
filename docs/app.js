const $ = id => document.getElementById(id);
// read the address before supabase-js clears it (confirmation links return here)
const returned = new URLSearchParams(location.hash.slice(1));
const here = location.origin + location.pathname;
const confirmedPage = new URL("confirmed.html", here).href;
const sb = supabase.createClient(ZIO_CONFIG.url, ZIO_CONFIG.key);
let map, markers, timer, tagCode = "";

// All user text goes through textContent, never HTML
function el(tag, text, cls) { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; }
function btn(text, fn, cls) { const b = el("button", text, cls); b.type = "button"; b.onclick = fn; return b; }
function show(id) { for (const s of document.querySelectorAll("section")) s.hidden = s.id !== id; }
function say(t) {
  if (/email rate limit/i.test(t || "")) t = T("We cannot send more emails right now. Please try again later.");
  $("status").textContent = t || ""; if (t) scrollTo(0, 0); }
function check({ data, error }) { if (error) throw error; return data; }
function fields(form) { const o = {}; new FormData(form).forEach((v, k) => { if (typeof v === "string") o[k] = v.trim(); }); return o; }
const photoUrl = path => sb.storage.from("photos").getPublicUrl(path).data.publicUrl;
function photo(a) { const i = el("img", "", "pet"); i.src = photoUrl(a.photo_path); i.alt = T("Picture of ") + a.name; return i; }
const describe = a => [T(a.species), a.breed, T(a.sex), a.colour].filter(Boolean).join(", ");

function location_() {
  return new Promise(done => {
    if (!navigator.geolocation) return done({});
    navigator.geolocation.getCurrentPosition(
      p => done({ p_lat: p.coords.latitude, p_lng: p.coords.longitude, p_accuracy: p.coords.accuracy }),
      () => done({}), { enableHighAccuracy: true, timeout: 15000 });
  });
}

async function uploadPhoto(file, uid) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
  const c = el("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);   // re-encoding also removes photo GPS data
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.8));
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
  if (!a) return say(T("This tag is not registered."));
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
  if (!a.missing) return;

  const info = el("p", T("Allow location so the owner can see where {name} was scanned. An alert is sent to the owner either way.", { name: a.name }), "mut");
  box.prepend(el("p", T("REPORTED MISSING. ") + (a.missing_message || ""), "missing"), info);
  // one automatic alert per visit
  const key = "zioAlert" + code;
  if (sessionStorage.getItem(key)) { info.textContent = T("The owner has been alerted."); return; }
  // alert first, so the owner hears of the scan even if location is never answered
  check(await sb.rpc("send_request", { p_code: code, p_auto: true }));
  sessionStorage.setItem(key, "1");
  const where = await location_();
  if (where.p_lat == null) { info.textContent = T("The owner has been alerted, without your location."); return; }
  check(await sb.rpc("send_request", { p_code: code, p_auto: true, ...where }));
  info.textContent = T("The owner has been alerted with your location.");
}

$("contactForm").onsubmit = async e => {
  e.preventDefault();
  const form = e.target, button = form.querySelector("button"), f = fields(form);
  button.disabled = true;
  try {
    const where = form.elements.loc.checked ? await location_() : {};
    check(await sb.rpc("send_request", { p_code: tagCode, p_auto: false, p_message: f.message, p_contact: f.contact || null, ...where }));
    $("sent").textContent = T("Sent to the owner.") + (form.elements.loc.checked && where.p_lat == null ? T(" Your location could not be read.") : "");
  } catch (err) { $("sent").textContent = T("Not sent: ") + T(err.message); }
  button.disabled = false;
};

// ---------- owner panel ----------
async function showPanel() {
  const me = check(await sb.from("profiles").select("*").maybeSingle());
  if (!me) {
    // a remembered login for a deleted account, or an account older than the database setup
    await sb.auth.signOut({ scope: "local" });
    show("login");
    return say(T("This account has no profile. Please create it again."));
  }
  $("hello").textContent = T("Hi, ") + me.full_name;
  $("mine").textContent = [me.email, me.phone, me.address, me.postcode + " " + me.city, me.country].join(" · ");
  show("panel");
  await Promise.all([drawAnimals(), drawRequests(true)]);
  clearInterval(timer);
  timer = setInterval(() => drawRequests(false).catch(e => say(T(e.message))), 20000);
}

async function drawAnimals() {
  const list = check(await sb.from("animals").select("*").order("created_at"));
  $("animals").replaceChildren(...list.map(animalRow));
  if (!list.length) $("animals").append(el("p", T("No animals yet.")));
}

function animalRow(a) {
  const row = el("div", "", "row");
  if (a.photo_path) row.append(photo(a));
  row.append(el("h3", a.name), el("p", describe(a)),
    el("p", [a.born && T("Born ") + a.born, a.chip && T("Chip ") + a.chip].filter(Boolean).join(" · "), "mut"));
  if (a.missing) row.append(el("p", T("Reported missing"), "missing"));

  const notes = el("textarea"); notes.value = a.notes || ""; notes.maxLength = 300;
  const file = el("input"); file.type = "file"; file.accept = "image/*";
  const phone = el("input"); phone.type = "checkbox"; phone.checked = a.show_phone;
  const msg = el("input"); msg.value = a.missing_message || ""; msg.maxLength = 300; msg.placeholder = T("Last seen, what to do");
  const label = (text, input) => { const l = el("label", T(text)); l.append(input); return l; };
  const phoneLabel = el("label"); phoneLabel.append(phone, T("Show my phone number to finders"));

  const save = async changes => {
    try {
      check(await sb.from("animals").update(changes).eq("id", a.id));
      say(T("{name} updated.", { name: a.name })); await drawAnimals();
    } catch (e) { say(T(e.message)); }
  };

  const link = location.origin + location.pathname + "#t=" + a.tag_code;
  const box = el("input"); box.value = link; box.readOnly = true;

  let armed = false;
  const del = btn(T("Delete"), async () => {
    if (!armed) { armed = true; del.textContent = T("Tap again to delete for good"); return; }
    try {
      check(await sb.from("animals").delete().eq("id", a.id));
      await removePhoto(a.photo_path);
      await Promise.all([drawAnimals(), drawRequests(true)]);
    } catch (e) { say(T(e.message)); }
  }, "alt");

  row.append(
    label("Notes (shown to finders)", notes), label("New picture", file), phoneLabel,
    btn(T("Save changes"), async () => {
      try {
        const changes = { notes: notes.value.trim(), show_phone: phone.checked };
        if (file.files[0]) changes.photo_path = await uploadPhoto(file.files[0], a.owner);
        await save(changes);
        if (changes.photo_path) await removePhoto(a.photo_path);
      } catch (e) { say(T(e.message)); }
    }),
    label("Missing message", msg),
    btn(T(a.missing ? "Mark as found" : "Report missing"), () => save({ missing: !a.missing, missing_message: msg.value.trim() })),
    label("NFC tag link", box),
    btn(T("Copy tag link"), async () => {
      try { await navigator.clipboard.writeText(link); say(T("Link copied.")); }
      catch { box.select(); say(T("Copy the link from the box.")); }
    }, "alt"),
    del);
  return row;
}

async function drawRequests(fit) {
  const list = check(await sb.from("requests").select("*, animals(name)").order("created_at", { ascending: false }).limit(100));
  const out = $("reqs");
  out.replaceChildren();
  if (!list.length) out.append(el("p", T("None yet."), "mut"));
  const points = list.filter(r => r.lat != null && r.lng != null);
  $("map").hidden = !points.length;
  if (points.length) {
    if (!map) {
      map = L.map("map");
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
    const row = el("div", "", "row");
    row.append(el("h3", r.animals.name + T(r.auto ? ": scanned while missing" : ": contact request")),
      el("p", new Date(r.created_at).toLocaleString(LANG), "mut"));
    if (r.message) row.append(el("p", r.message));
    if (r.finder_contact) row.append(el("p", T("Finder: ") + r.finder_contact));
    if (r.lat != null) {
      row.append(el("p", T("Location accuracy about {m} m", { m: Math.round(r.accuracy || 0) }), "mut"));
      row.append(btn(T("Show on map"), () => { map.setView([r.lat, r.lng], 17); $("map").scrollIntoView(); }, "alt"));
    } else row.append(el("p", T("No location shared."), "mut"));
    row.append(btn(T("Delete"), async () => {
      try { check(await sb.from("requests").delete().eq("id", r.id)); await drawRequests(false); }
      catch (e) { say(T(e.message)); }
    }, "alt"));
    out.append(row);
  }
}

// ---------- login and sign-up ----------
async function submit(form, fn) {
  const button = form.querySelector("button");
  button.disabled = true; say("");
  try { await fn(fields(form)); form.reset(); }
  catch (e) { say(T(e.message)); }
  button.disabled = false;
}
$("loginForm").onsubmit = e => {
  e.preventDefault();
  submit(e.target, async f => { check(await sb.auth.signInWithPassword({ email: f.email, password: e.target.elements.password.value })); await showPanel(); });
};
$("signupForm").onsubmit = e => {
  e.preventDefault();
  submit(e.target, async () => {
    const { email, password, ...data } = fields(e.target);
    const res = check(await sb.auth.signUp({ email, password: e.target.elements.password.value, options: { data, emailRedirectTo: confirmedPage } }));
    if (!res.session) { e.target.reset(); show("login"); say(T("Check your email and press the confirmation link, then log in.")); return; }
    await showPanel();
  });
};
$("animalForm").onsubmit = e => {
  e.preventDefault();
  submit(e.target, async f => {
    const row = { name: f.name, species: f.species, breed: f.breed, sex: f.sex, born: f.born || null,
      colour: f.colour, chip: f.chip || null, notes: f.notes, show_phone: e.target.elements.show_phone.checked };
    const file = e.target.elements.photo.files[0];
    if (file) {
      const { data } = await sb.auth.getSession();
      row.photo_path = await uploadPhoto(file, data.session.user.id);
    }
    const res = await sb.from("animals").insert(row);
    if (res.error) { await removePhoto(row.photo_path); throw res.error; }
    say(T("{name} saved.", { name: f.name }));
    await drawAnimals();
  });
};
$("emailForm").onsubmit = e => {
  e.preventDefault();
  submit(e.target, async f => {
    check(await sb.auth.updateUser({ email: f.email }, { emailRedirectTo: confirmedPage }));
    say(T("Check both your old and new inbox and press the link in each."));
  });
};
$("logout").onclick = async () => { await sb.auth.signOut(); location.reload(); };
for (const b of document.querySelectorAll("[data-go]")) b.onclick = () => show(b.dataset.go);

async function start() {
  const m = location.hash.match(/^#t=([0-9a-f]{32})$/);
  if (m) { tagCode = m[1]; return showTag(tagCode); }
  const { data } = await sb.auth.getSession();
  if (data.session) return showPanel();
  show("login");
}
addEventListener("hashchange", () => { if (location.hash.startsWith("#t=")) location.reload(); });
start()
  .then(() => say(returned.get("error_description") || returned.get("message") || $("status").textContent))
  .catch(e => say(T("Something went wrong: ") + e.message));
