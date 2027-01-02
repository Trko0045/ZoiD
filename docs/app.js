"use strict";
// The customer app and the page a finder sees
// The bare site address shows the home page. Tag links and #app open the app.
if (!location.hash && !location.search) location.replace("home.html");
const wantsSignup = location.hash === "#signup";
const here = location.origin + location.pathname;
const POLL_MS = 20000;  // how often an open app looks for new requests
const PENDING = "zoidActivate";   // code of a scanned tag that is waiting to be activated
let map, markers, timer, tagCode = "", me = null, tab = "animals";
const openRows = new Set();
let seen = null;   // ids of requests already shown

// same calendar rule as the database: 31 January + 1 month is the last day of February
function addMonths(date, n) {
  const d = new Date(date), day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d;
}
function subscriptionText(a) {
  if (!a.paid_until) return T("Not subscribed.");
  const now = new Date(), paid = new Date(a.paid_until), normal = addMonths(paid, 1), end = addMonths(paid, 3);
  if (now < paid) return T("Subscription paid until {date}.", { date: day(paid) });
  if (now < normal) return T("Subscription ended. The tag works as normal until {date}.", { date: day(normal) });
  if (now < end) return T("Look-up only until {date}. Renew to get pets and alerts back.", { date: day(end) });
  return T("Expired. Renew to use the tag again.");
}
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

// Pictures are in a folder with a random name. Accounts from before that also have one named after them.
const photoFolders = () => [me.photo_folder, me.id];
// Removes pictures no card uses (a failed save can leave one), so they don't take up the limit
async function tidyPhotos() {
  const store = sb.storage.from("photos");
  const used = new Set(check(await sb.from("animals").select("photo_path")).map(a => a.photo_path?.split("/").pop()));
  for (const folder of photoFolders()) {
    const files = check(await store.list(folder, { limit: 100 }));
    const spare = files.filter(f => !used.has(f.name)).map(f => folder + "/" + f.name);
    if (spare.length) check(await store.remove(spare));
  }
}
// Moves older pictures out of the folder named after the account, so their links no longer show it
async function movePhotos() {
  if (!me.photo_folder) return;   // the database has not been upgraded yet
  const store = sb.storage.from("photos");
  const old = check(await sb.from("animals").select("id, photo_path"))
    .filter(a => a.photo_path?.startsWith(me.id + "/"));
  for (const a of old) {
    const name = a.photo_path.slice(me.id.length + 1), path = me.photo_folder + "/" + name;
    const moved = await store.move(a.photo_path, path);
    // stopped half way last time: the file is already there and only the card needs the new path
    if (moved.error && !check(await store.list(me.photo_folder, { limit: 100 })).some(f => f.name === name)) continue;
    check(await sb.from("animals").update({ photo_path: path }).eq("id", a.id));
  }
}

async function uploadPhoto(file) {
  await tidyPhotos();
  const blob = await shrink(file, 800);
  const path = me.photo_folder + "/" + crypto.randomUUID() + ".jpg";
  check(await sb.storage.from("photos").upload(path, blob, { contentType: "image/jpeg" }));
  return path;
}
const removePhoto = path => path && sb.storage.from("photos").remove([path]);

const ENOUGH = "You already petted {name} enough, haven't you?";
const OWNER_PET = [ENOUGH,
  "{name} says: you can do that for real, you know.",
  "Nice try. Petting your own screen doesn't count.",
  "Your pets are best delivered in person. Go find {name}."];
const ALREADY_PET = [ENOUGH,
  "{name} has had today's pet. Come back tomorrow.",
  "Easy there! {name}'s fur needs a rest until tomorrow.",
  "{name} is all petted out for today.",
  "One pet a day. {name} has a very strict schedule."];
// ---------- finder page (opened by the NFC tag) ----------
// Is the scanned tag on one of the logged-in user's animals? Only your own rows are readable.
async function isMyTag(code) {
  if (!(await sb.auth.getSession()).data.session) return false;
  const serial = check(await sb.rpc("tag_number", { p_code: code }));
  const tag = check(await sb.from("tags").select("animal_id").eq("serial", serial).maybeSingle());
  if (!tag?.animal_id) return false;
  return check(await sb.from("animals").select("id").eq("id", tag.animal_id)).length > 0;
}
async function showTag(code) {
  clearInterval(timer);
  show("");
  say(T("Loading..."));
  const status = check(await sb.rpc("tag_status", { p_code: code }));
  if (status === "unclaimed") return startActivation(code);
  if (status === "reserved") return say(T("This tag belongs to another account."), "err");
  if (status === "waiting") return say(T("This tag is not active yet."), "err");
  if (status === "off") return say(T("This tag is turned off."), "err");
  if (status === "hidden") return say(T("The owner has hidden this tag."), "err");
  if (status === "expired") return say(T("This tag has expired. If it is yours, renew the subscription to use it again."), "err");
  const a = check(await sb.rpc("get_tag", { p_code: code }))[0];
  if (!a) return say(T("This tag is not registered."), "err");
  // after a subscription ends: look-up only, unless the animal is missing
  const lookupOnly = status === "lookup";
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
  if (a.address) box.append(el("p", T("Owner's address: ") + a.address));
  show("found");
  const form = $("contactForm");
  form.hidden = true;
  $("sent").textContent = "";
  const own = await isMyTag(code);   // you can't send a message to yourself
  $("openContact").hidden = own || (lookupOnly && !a.missing);
  if (own) box.append(el("p", T("This is your own animal."), "mut"));
  $("openContact").onclick = () => { form.hidden = false; $("openContact").hidden = true; form.scrollIntoView(); };

  if (lookupOnly && !a.missing) return box.append(el("p", T("This tag can only look up the animal."), "mut"));

  if (!a.missing) {
    // said instead of a pet: to the owner, and to anyone after the day's one pet
    const joke = list => { count.textContent = T(list[Math.floor(Math.random() * list.length)], { name: a.name }); };
    const count = el("p", "", "mut");
    const pet = btn("\u2764\uFE0F " + T("Pet {name}", { name: a.name }), () => act(async () => {
      if (own) return joke(OWNER_PET);
      pet.disabled = true;
      const { data: total, error } = await sb.rpc("pet", { p_code: code });
      if (error) {
        pet.disabled = false;
        if (/OWN_ANIMAL/.test(error.message)) return joke(OWNER_PET);
        if (/ALREADY_PETTED/.test(error.message)) return joke(ALREADY_PET);
        throw error;
      }
      pet.textContent = "\u2764\uFE0F " + T("You petted {name}", { name: a.name });
      count.textContent = T("Pets so far: {n}", { n: total });
      pet.disabled = false;   // another press gets one of the messages above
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

// ---------- a new tag: log in, add it to the account, then choose the animal ----------
async function startActivation(code) {
  localStorage.setItem(PENDING, code);
  say("");
  const { data } = await sb.auth.getSession();
  if (!data.session) return await resumeCode() || show("activate");
  history.replaceState(null, "", here + "#app");
  await showPanel();
}

function forgetPending() {
  localStorage.removeItem(PENDING);
  $("pending").hidden = true;
  $("panel").classList.remove("adding");
}

// a little party when a tag lands on the account (not shown to people who turned motion off)
function confetti() {
  const box = el("div", "", "confetti");
  const colours = ["#e5484d", "#f5a524", "#f7d33d", "#30a46c", "#3b82f6", "#a855f7", "#ec4899"];
  for (let i = 0; i < 140; i++) {
    const piece = el("i");
    piece.style.left = Math.random() * 100 + "%";
    piece.style.background = colours[i % colours.length];
    piece.style.animationDelay = Math.random() * 0.8 + "s";
    piece.style.animationDuration = 2 + Math.random() * 2 + "s";
    piece.style.setProperty("--drift", Math.random() * 160 - 80 + "px");
    box.append(piece);
  }
  box.setAttribute("aria-hidden", "true");
  document.body.append(box);
  setTimeout(() => box.remove(), 5000);
}

// a tag that was scanned but isn't on the account yet
async function drawPending() {
  const code = localStorage.getItem(PENDING);
  if (!code) return forgetPending();
  const status = check(await sb.rpc("tag_status", { p_code: code }));
  if (status !== "unclaimed") {
    if (status === "reserved") say(T("This tag belongs to another account."), "err");
    return forgetPending();
  }
  $("pendingText").textContent = T("You scanned tag #{n}. Add it to your account?", { n: check(await sb.rpc("tag_number", { p_code: code })) });
  $("pending").hidden = false;
  $("panel").classList.add("adding");   // no choosing of animals before the tag is on the account
}
$("claimYes").onclick = () => act(async () => {
  if (!confirm(T("This can't be undone. Add the tag to your account?"))) return;
  $("claimYes").disabled = true;
  try {
    check(await sb.rpc("claim_tag", { p_code: localStorage.getItem(PENDING) }));
    forgetPending();
    history.replaceState(null, "", here + "#app");
    await drawAnimals();
    say(T("Hurray, your tag was added successfully! Now choose the animal."));
    confetti();
  } finally { $("claimYes").disabled = false; }
});
$("pendingSkip").onclick = forgetPending;

// after linking: a link without a sticker goes straight on to writing it
async function linked(animalId, needsWriting) {
  openRows.add(animalId);
  await drawAnimals();
  if (needsWriting) openSetup(check(await sb.from("animals").select("id, name").eq("id", animalId).single()));
  else say(T("Tag linked. Test it by holding your phone to it."));
}

// tags on the account that aren't linked to an animal yet
// Animals without a tag come first: then only they can be chosen, and no new card can be opened
function newTagCard(tag, animals, tagless) {
  const card = el("div", "", "card warning");
  card.append(el("h3", T("You have a new tag: #{n}", { n: tag.serial })));
  if (animals.length) {
    const pick = el("select");
    pick.append(...(tagless.length ? tagless : animals).map(a => { const o = el("option", a.name); o.value = a.id; return o; }));
    const link = twoTap(btn(T("Link to this animal"), null), async () => {
      const needsWriting = check(await sb.rpc("link_tag", { p_serial: tag.serial, p_animal: pick.value }));
      await linked(pick.value, needsWriting);
    }, "Tap again. This can't be undone.");
    card.append(labelled("Which animal is the tag for?", pick),
      el("p", T(tagless.length ? "Every animal needs a tag before you can add a new one." : "An earlier tag of that animal stops working."), "mut"), link);
    if (!tagless.length) card.append(el("p", T("Or add a new animal for this tag below."), "mut"));
  } else {
    card.append(el("p", T("Add your animal below and choose this tag.")));
  }
  return card;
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

// ---------- the app ----------
function openTab(name) {
  tab = name;
  say("");
  for (const v of document.querySelectorAll("[data-view]")) v.hidden = v.dataset.view !== name;
  for (const b of document.querySelectorAll("[data-tab]")) b.setAttribute("aria-current", String(b.dataset.tab === name));
  if (name === "settings") { act(drawSecurity); act(drawIssues); }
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
  // hidden from the first moment when a scanned tag is waiting; drawPending shows them again if it isn't
  $("panel").classList.toggle("adding", !!localStorage.getItem(PENDING));
  show("panel");
  openTab(tab);
  await movePhotos().catch(console.error);   // a failure here must not stop the app
  await Promise.all([drawAnimals(), drawRequests(false), drawIssues(), drawAdminLink()]);
  await drawPending();
  clearInterval(timer);
  timer = setInterval(refresh, POLL_MS);
}

// Looks for new requests. Skipped while the app is in the background, to save data.
// Keeps an account in use from being deleted as unused. A failure here must not stop the app.
const stillUsed = () => sb.rpc("i_am_here").then(() => {}, () => {});

function refresh() {
  if (document.hidden || $("panel").hidden) return;
  stillUsed();
  act(() => drawRequests(false));
  if (tab === "settings") act(drawSecurity);
}

async function drawAnimals() {
  check(await sb.rpc("expire_missing"));
  const list = check(await sb.from("animals").select("*").order("created_at"));
  check(await sb.rpc("expire_links"));
  const tags = check(await sb.from("tags").select("serial, animal_id, for_animal, resend, blocked, renewed"));
  const waiting = check(await sb.from("sub_requests").select("id, animal_id, period"));
  const unused = tags.filter(t => !t.animal_id && !t.for_animal);
  $("animals").replaceChildren(...list.map(a => animalCard(a, tags.find(t => t.animal_id === a.id),
    waiting.find(r => r.animal_id === a.id))));
  if (!list.length) $("animals").append(el("p", T("No animals yet."), "mut"));
  const tagless = list.filter(a => !a.tag_setup && !tags.some(t => t.animal_id === a.id));
  $("newTags").replaceChildren(...unused.map(t => newTagCard(t, list, tagless)));

  const count = T("Animals: {n}", { n: list.length });
  $("count").textContent = count;
  $("planText").textContent = count;

  // the first animal is free; every further one is created with one of the unused tags
  const pick = $("animalTag"), chosen = pick.value;
  const options = unused.map(t => { const o = el("option", "#" + t.serial); o.value = t.serial; return o; });
  if (!list.length) { const none = el("option", T("No tag")); none.value = ""; options.unshift(none); }
  pick.replaceChildren(...options);
  if (options.some(o => o.value === chosen)) pick.value = chosen;
  $("tagChoice").hidden = !unused.length;
  const canAdd = !list.length || (unused.length > 0 && !tagless.length);
  $("addBox").hidden = !canAdd;
  $("full").hidden = canAdd;
  $("fullText").textContent = T(tagless.length
    ? "First give every animal a ZoiD tag. Then a new tag lets you add another animal."
    : "Each extra animal needs its own ZoiD tag. Buy one and hold your phone to it.");
}

const labelled = (text, input) => { const l = el("label", T(text)); l.append(input); return l; };
function group(title, ...children) {
  const g = el("div", "", "group");
  g.append(el("h4", T(title)), ...children);
  return g;
}

// ---------- one-time tag setup ----------
let setup = null;   // the animal and link being written
let countdown;

const TIME_OUT = {
  new: "Time ran out. The link is deleted and anything written with it does not work.",
  again: "Time ran out. The link is hidden again. Your tag still works.",
  renewed: "Time ran out. The link is hidden again. Send us a report and we will send it once more.",
};
// Counts down the time left to confirm; the database enforces the same limit
function startCountdown(seconds) {
  const end = Date.now() + seconds * 1000;
  const tick = () => act(async () => {
    const left = Math.ceil((end - Date.now()) / 1000);
    if (!setup || $("setup").hidden) return clearInterval(countdown);
    if (left > 0) {
      $("setupTime").textContent = T("Time left to confirm: {t}", { t: Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0") });
      return;
    }
    clearInterval(countdown);
    const { mode } = setup;
    setup = null;
    check(await sb.rpc("expire_links"));
    show("panel");
    await drawAnimals();
    say(T(TIME_OUT[mode]), "err");
  });
  clearInterval(countdown);
  countdown = setInterval(tick, 1000);
  tick();
}

// A new tag, the link the tag already has (again), or a new link for the same tag (renewed)
const SETUP_TEXT = {
  new: {
    setupRule: "You can only do this once. After you confirm, the link is hidden. An earlier tag for this animal stops working.",
    setupLimit: "You have 20 minutes to write and confirm. After that the link is deleted.",
    setupAcceptText: "I understand that this can only be done once.",
    setupSureText: "I have written the correct tag and set its password. This can't be undone.",
  },
  again: {
    setupRule: "This is the link your tag already has, so a tag that works keeps working. After you confirm, it is hidden again.",
    setupLimit: "You have 20 minutes to write and confirm. After that the link is hidden again.",
    setupAcceptText: "I will only write this link to a tag for my own animal.",
    setupSureText: "I have written my tag and set its password.",
  },
  renewed: {
    setupRule: "Your tag has a new link and the old one no longer works. Write the new link to the same tag.",
    setupLimit: "You have 20 minutes to write and confirm. After that the link is hidden again.",
    setupAcceptText: "I will only write this link to a tag for my own animal.",
    setupSureText: "I have written my tag and set its password.",
  },
};
// The chip is password-protected: a protected one is opened first, and closed again afterwards
const PW_STEPS = {
  new: ["Write the link to the tag first.", "In the free app NFC Tools choose Other, then Set password.",
    "Type the password above and hold the phone to the tag."],
  protected: ["In the free app NFC Tools choose Other, then Remove password, type the password above and hold the tag. Skip this if the tag has none.",
    "Choose Write, Add a record, URL. Paste the link and write it to the tag.",
    "Choose Other, then Set password, type the same password and hold the tag again."],
};
// The link is not even fetched until the rule is accepted
function openSetup(a, mode = "new") {
  clearInterval(countdown);
  setup = { id: a.id, link: "", mode };
  for (const [id, text] of Object.entries(SETUP_TEXT[mode])) $(id).textContent = T(text);
  say("");
  $("setupTitle").textContent = T("Set up the tag for {name}", { name: a.name });
  $("setupTerms").hidden = false;
  $("setupSteps").hidden = true;
  $("setupAccept").checked = $("setupSure").checked = false;
  $("setupShow").disabled = $("setupConfirm").disabled = true;
  $("setupLink").textContent = $("setupPassword").textContent = $("setupResult").textContent = "";
  show("setup");
  scrollTo(0, 0);
}
$("setupAccept").onchange = () => { $("setupShow").disabled = !$("setupAccept").checked; };
$("setupShow").onclick = () => act(async () => {
  const tag = check(await sb.rpc("my_tag_link", { p_animal: setup.id }))[0];
  setup.link = linkFor(tag.code);
  $("setupLink").textContent = setup.link;
  const fresh = setup.mode === "new";   // only a blank chip can be written from here
  $("setupWrite").hidden = !hasNfc || !fresh;
  $("setupCheck").hidden = !hasNfc;
  $("setupNoNfc").hidden = hasNfc || !fresh;
  setup.password = tag.password;
  $("setupPassword").textContent = tag.password;
  $("setupPwSteps").replaceChildren(...PW_STEPS[fresh ? "new" : "protected"].map(text => el("li", T(text))));
  $("setupTerms").hidden = true;
  $("setupSteps").hidden = false;
  startCountdown(tag.seconds_left);
});
$("setupWrite").onclick = () => act(() => writeTag(setup.link));
$("setupCopy").onclick = () => act(() => copyLink(setup.link));
$("setupCopyPassword").onclick = () => act(() => copyText(setup.password, "Password copied."));
$("setupRead").onclick = () => act(() => checkTag(setup.link, $("setupResult")));
$("setupSure").onchange = () => { $("setupConfirm").disabled = !$("setupSure").checked; };
$("setupClose").onclick = () => { setup = null; show("panel"); };
$("setupConfirm").onclick = () => act(async () => {
  $("setupConfirm").disabled = true;
  check(await sb.rpc("confirm_my_tag", { p_animal: setup.id }));
  setup = null;
  show("panel");
  await drawAnimals();
  say(T("Your tag is ready. Hold your phone to it to test it."));
});

function subscriptionGroup(a, tag, request) {
  // without a tag there is nothing to renew; time already paid is still shown
  if (!tag) {
    const paid = new Date(a.paid_until) > new Date();   // no date counts as not paid
    return group("Subscription", el("p", paid ? subscriptionText(a) : T("Add a ZoiD tag to this card first. Then you can subscribe.")));
  }
  const box = group("Subscription", el("p", subscriptionText(a)));
  if (request) {
    box.append(el("p", T(request.period === "year" ? "Request sent for 1 year. We will contact you about payment." : "Request sent for 1 month. We will contact you about payment.")),
      btn(T("Cancel request"), () => act(async () => {
        check(await sb.from("sub_requests").delete().eq("id", request.id));
        await drawAnimals();
      }), "alt"));
    return box;
  }
  const period = el("select");
  for (const [value, text] of [["year", "1 year, 120 kr"], ["month", "1 month (price coming)"]]) {
    const o = el("option", T(text)); o.value = value; period.append(o);
  }
  box.append(labelled("Period", period), btn(T("Subscribe"), () => act(async () => {
    check(await sb.from("sub_requests").insert({ animal_id: a.id, period: period.value }));
    await drawAnimals();
    say(T("Request sent. We will contact you about payment."));
  })));
  return box;
}

function animalCard(a, tag, request) {
  const card = el("details", "", "card");
  card.open = openRows.has(a.id) || reportEnding(a);
  card.ontoggle = () => card.open ? openRows.add(a.id) : openRows.delete(a.id);
  const top = el("summary");
  const thumb = a.photo_path ? photo(a) : el("span", "\u{1F43E}");
  thumb.className = "thumb";
  const title = el("span");
  title.append(el("strong", a.name), el("span", describe(a), "mut"));
  if (!tag) title.append(el("span", T("No tag yet"), "mut"));
  if (a.missing) title.append(el("span", T("Reported missing"), "missing"));
  if (reportEnding(a)) title.append(el("span", T("Still missing?"), "missing"));
  title.append(el("span", "\u2764\uFE0F " + (a.pets || 0), "pets"));
  top.append(thumb, title);
  card.append(top);
  if (a.photo_path) card.append(photo(a));
  if (!a.missing && !tag && !a.tag_setup) card.append(el("p", T("No ZoiD tag on this card yet. Hold your phone to your new tag, then choose this animal. No tag? Buy one from us."), "warning"));
  card.append(el("p", [a.born && T("Born ") + a.born, a.chip && T("Chip ") + a.chip].filter(Boolean).join(" · "), "mut"));
  // while missing, the card only offers what finding the animal needs
  if (a.missing) { card.append(missingGroup(a)); return card; }

  const extra = missingDetails(a);
  if (extra) card.append(extra);

  const notes = el("textarea"); notes.value = a.notes || ""; notes.maxLength = 300;
  const file = el("input"); file.type = "file"; file.accept = "image/*";
  const phone = el("input"); phone.type = "checkbox"; phone.checked = a.show_phone;
  const option = (box, text) => { const label = el("label"); label.append(box, T(text)); return label; };
  const address = el("input"); address.type = "checkbox"; address.checked = a.show_address;
  const visible = el("input"); visible.type = "checkbox"; visible.checked = a.show_scan;
  const del = twoTap(btn(T("Delete animal"), null, "danger"), async () => {
    if (await needConfirm()) return;
    const gone = check(await sb.from("animals").delete().eq("id", a.id).select("id"));
    if (!gone.length) throw new Error("CONFIRM_EMAIL_FIRST");
    await removePhoto(a.photo_path);
    openRows.delete(a.id);
    await Promise.all([drawAnimals(), drawRequests(false)]);
  });

  card.append(
    group("Details", labelled("Notes (shown to finders)", notes), labelled("New picture", file),
      option(visible, "Show this animal when the tag is scanned"), option(phone, "Show my phone number to finders"),
      option(address, "Show my address to finders"),
      el("p", T("A missing animal is always shown on a scan."), "mut"),
      btn(T("Save changes"), () => act(async () => {
        const changes = { notes: notes.value.trim(), show_phone: phone.checked,
          show_address: address.checked, show_scan: visible.checked };
        if (file.files[0]) changes.photo_path = await uploadPhoto(file.files[0]);
        await updateAnimal(a, changes);
        if (changes.photo_path) await removePhoto(a.photo_path);
      }))),
    group("Missing", btn(T("Report missing"), () => openReport(a))),
    group("NFC tag",
      el("p", tag ? T("Tag #{n}", { n: tag.serial }) : T(a.tag_setup ? "Your tag setup is ready." : "No tag yet")),
      ...(tag?.blocked ? [el("p", T("This tag link is turned off. Send us a report if you did not expect this."), "warning")] : []),
      ...(a.tag_setup || (tag?.resend && !tag.blocked) ? [btn(T("Set up your tag"), () => openSetup(a, a.tag_setup ? "new" : tag.renewed ? "renewed" : "again"))] : [])),
    subscriptionGroup(a, tag, request),
    group("Remove", el("p", T("Needs email confirmation."), "mut"), del));
  return card;
}

// ---------- reporting an animal missing: first "have you looked?", then the details ----------
let reporting = null, lostFile = null;
function openReport(a) {
  reporting = a;
  say("");
  $("reportTitle").textContent = T("Is {name} really missing?", { name: a.name });
  $("reportSure").checked = $("reportSend").disabled = false;
  $("reportFields").hidden = true;
  $("reportMessage").value = a.missing_message || "";
  $("reportPhone").checked = a.missing_phone;
  // the Missing page and poster use the saved picture; without one, ask for it here
  lostFile = el("input"); lostFile.type = "file"; lostFile.accept = "image/*";
  if (a.photo_path) {
    const small = photo(a); small.className = "lost-picture";
    $("reportPicture").replaceChildren(small, el("p", T("This picture is used on the Missing page and poster."), "mut"));
  } else $("reportPicture").replaceChildren(labelled("Add a picture for the Missing page and poster", lostFile));
  show("report");
  scrollTo(0, 0);
}
$("reportSure").onchange = () => { $("reportFields").hidden = !$("reportSure").checked; };
$("reportClose").onclick = () => show("panel");
$("reportSend").onclick = () => act(async () => {
  const a = reporting;
  const changes = { missing: true, missing_message: $("reportMessage").value.trim(), missing_phone: $("reportPhone").checked };
  $("reportSend").disabled = true;
  try {
    if (lostFile.files[0]) changes.photo_path = await uploadPhoto(lostFile.files[0]);
    await updateAnimal(a, changes);
  } finally { $("reportSend").disabled = false; }
  show("panel");   // back to the card; the poster is a button there
});

// ---------- missing animals: the card, the 30-day question and the poster ----------
const ASK_AFTER = 25, LISTED_DAYS = 30;
const daysMissing = a => a.missing_since ? (Date.now() - new Date(a.missing_since)) / 864e5 : null;
// Time to ask: the last days of a report, or one that was never confirmed
const reportEnding = a => a.missing && (daysMissing(a) === null || daysMissing(a) >= ASK_AFTER);
async function updateAnimal(a, changes) {
  check(await sb.from("animals").update(changes).eq("id", a.id));
  await drawAnimals();
  say(T("{name} updated.", { name: a.name }));
}
function missingGroup(a) {
  const box = group("Missing");
  if (a.missing_message) box.append(el("p", a.missing_message));
  if (a.missing_since) box.append(el("p", T("Missing since {date}", { date: day(a.missing_since) }), "mut"));
  if (reportEnding(a)) box.append(stillMissing(a));
  // two taps: finding the animal also deletes the report's messages
  const found = twoTap(btn(T("Mark as found"), null), async () => {
    await updateAnimal(a, { missing: false });
    await drawRequests(false);
  }, "Tap again: found, delete the messages");
  box.append(found,
    btn(T("Missing poster"), () => openPoster(a), "alt"),
    el("p", T("Mark as found to change this card again. Messages about this report are then deleted."), "mut"));
  return box;
}
function stillMissing(a) {
  const days = daysMissing(a), box = el("div", "", "warning");
  box.append(el("h3", T("Is {name} still missing?", { name: a.name })),
    el("p", days === null ? T("Confirm to put {name} on the public Missing page.", { name: a.name })
      : T("Without an answer the report is removed in {n} days.", { n: Math.max(1, Math.ceil(LISTED_DAYS - days)) })),
    btn(T("Extend missing report"), () => act(async () => {
      check(await sb.rpc("still_missing", { p_animal: a.id }));
      await drawAnimals();
      say(T("{name} updated.", { name: a.name }));
    })));
  return box;
}

// A QR code with the paw in the middle. Level H still scans with the middle covered.
function qrWithPaw(text) {
  const code = qrcode(0, "H");
  code.addData(text);
  code.make();
  const n = code.getModuleCount(), quiet = 4, size = n + quiet * 2;
  const draw = (tag, attrs) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  };
  let squares = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (code.isDark(y, x)) squares += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  }
  const svg = draw("svg", { viewBox: `0 0 ${size} ${size}`, class: "qr", role: "img", "aria-label": T("QR code") });
  const paw = draw("g", { fill: "#e8873a", transform: `translate(${size / 2} ${size / 2}) scale(${n * 0.2 / 22}) translate(-13.5 -12.5)` });
  for (const [cx, cy, rx, ry, turn] of [[4.6, 11, 3, 3.8, -25], [9.8, 5, 3, 4, 0], [17.2, 5, 3, 4, 0], [22.4, 11, 3, 3.8, 25]]) {
    paw.append(draw("ellipse", { cx, cy, rx, ry, transform: `rotate(${turn} ${cx} ${cy})` }));
  }
  paw.append(draw("path", { d: "M13.5 11.5c4 0 8 5.2 8 9 0 2.6-2.2 3.2-4 2.7-1.4-.4-2.6-.8-4-.8s-2.6.4-4 .8c-1.8.5-4-.1-4-2.7 0-3.8 4-9 8-9z" }));
  svg.append(draw("rect", { width: size, height: size, fill: "#fff" }), draw("path", { d: squares, fill: "#000" }),
    draw("circle", { cx: size / 2, cy: size / 2, r: n * 0.135, fill: "#fff" }), paw);
  return svg;
}

// A page made for printing. The phone number is on it only if the owner chose that.
function openPoster(a) {
  const page = $("posterPage");
  page.replaceChildren(el("h1", T("MISSING")), el("h2", a.name));
  if (a.photo_path) page.append(photo(a));
  page.append(el("p", describe(a), "facts"));
  if (a.missing_message) page.append(el("p", a.missing_message, "message"));
  if (a.missing_since) page.append(el("p", T("Missing since {date}", { date: day(a.missing_since) })));
  if (a.missing_phone && me.phone) page.append(el("p", T("Call: ") + me.phone, "call"));
  const foot = el("footer");
  foot.append(document.querySelector(".logo svg").cloneNode(true));
  page.append(qrWithPaw(new URL("missing.html#" + a.id, appUrl).href),
    el("p", T("Seen {name}? Scan the code to tell the owner.", { name: a.name }), "scan"), foot);
  say("");
  show("poster");
  scrollTo(0, 0);
}
$("print").onclick = () => print();
$("closePoster").onclick = () => show("panel");

// Details left empty can be added once. Saved details only change by deleting the animal.
function missingDetails(a) {
  const inputs = {};
  const input = (key, label, type, max) => {
    const i = el("input"); i.type = type;
    if (max) i.maxLength = max;
    inputs[key] = i;
    return labelled(label, i);
  };
  const rows = [];
  if (!a.breed) rows.push(input("breed", "Breed", "text", 60));
  if (!a.sex || a.sex === "Unknown") {
    const pick = el("select");
    pick.append(...["", "Female", "Male"].map(v => { const o = el("option", T(v || "Unknown")); o.value = v; return o; }));
    inputs.sex = pick;
    rows.push(labelled("Sex", pick));
  }
  if (!a.born) {
    rows.push(input("born", "Date of birth", "date"));
    inputs.born.max = new Date().toISOString().slice(0, 10);
  }
  if (!a.colour) rows.push(input("colour", "Colour and markings", "text", 100));
  if (!a.chip) {
    rows.push(input("chip", "Chip number (optional, 15 digits)", "text", 20));
    inputs.chip.inputMode = "numeric";
  }
  if (!rows.length) return null;
  const save = twoTap(btn(T("Add details"), null), async () => {
    const info = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]));
    if (!Object.values(info).some(Boolean)) return say(T("Fill in at least one field."), "err");
    check(await sb.rpc("add_missing", { p_animal: a.id, p_info: info }));
    await drawAnimals();
    say(T("{name} updated.", { name: a.name }));
  }, "Tap again. This can't be changed later.");
  return group("Missing details", el("p", T("You can add these once. After saving they are locked."), "mut"), ...rows, save);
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

// ---------- problem reports ----------
async function drawIssues() {
  const list = check(await sb.from("issues").select("*").order("created_at", { ascending: false }).limit(20));
  $("issues").replaceChildren(...list.map(i => {
    const row = el("div", "", "group");
    row.append(el("p", new Date(i.created_at).toLocaleDateString(LANG) + " · " + T(i.status === "open" ? "Open" : "Solved"), "mut"),
      el("p", i.message));
    if (i.reply) row.append(el("p", T("Answer from ZoiD: ") + i.reply, "reply"));
    row.append(btn(T("Delete"), () => act(async () => {
      check(await sb.from("issues").delete().eq("id", i.id));
      await drawIssues();
    }), "alt"));
    return row;
  }));
}

async function drawAdminLink() {
  $("adminLink").hidden = !check(await sb.rpc("is_admin"));
}

// ---------- forms ----------
function fields(form) { const o = {}; new FormData(form).forEach((v, k) => { if (typeof v === "string") o[k] = v.trim(); }); return o; }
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
  const res = await sb.auth.signInWithPassword({ email: f.email, password: inputs.password.value, options: { captchaToken: await captchaToken() } });
  if (res.error?.code === "email_not_confirmed") {   // send a new code and let them finish
    const again = await sb.auth.resend({ type: "signup", email: f.email, options: { captchaToken: await captchaToken() } });
    waitForCode("signup", [f.email]);   // an earlier code still works if a new one can't be sent yet
    return check(again);
  }
  check(res);
  // the password was right; it is not enough, so this login is dropped and a code is sent
  await sb.auth.signOut({ scope: "local" });
  await sendConfirmCode(f.email, "login");
});
$("forgot").onclick = () => act(async () => {
  const input = $("loginForm").elements.email;
  if (!input.value || !input.checkValidity()) return say(T("Type your email first."), "err");
  const email = input.value.trim();
  check(await sb.auth.resetPasswordForEmail(email, { captchaToken: await captchaToken() }));
  waitForCode("reset", [email]);
});
onSubmit("signupForm", async (f, inputs) => {
  const data = { ...f }, { email } = f;   // the rest becomes the profile
  delete data.email; delete data.password;
  const res = check(await sb.auth.signUp({ email, password: inputs.password.value, options: { data, captchaToken: await captchaToken() } }));
  if (!res.session) return waitForCode("signup", [email]);
  await showPanel();
});
onSubmit("animalForm", async (f, inputs) => {
  const animal = { name: f.name, species: f.species, breed: f.breed, sex: f.sex, born: f.born || null,
    colour: f.colour, chip: f.chip || null, notes: f.notes, show_phone: inputs.show_phone.checked,
    show_address: inputs.show_address.checked };
  const file = inputs.photo.files[0];
  if (file) animal.photo_path = await uploadPhoto(file);
  const res = await sb.rpc("add_animal", { p_animal: animal, p_tag: f.tag ? Number(f.tag) : null });
  if (res.error) { await removePhoto(animal.photo_path); throw res.error; }
  $("addBox").open = false;
  openRows.add(res.data.id);   // show what comes next on the new card
  if (f.tag) await linked(res.data.id, res.data.write);
  else {
    await drawAnimals();
    say(T("{name} saved.", { name: f.name }));
  }
});
onSubmit("issueForm", async f => {
  check(await sb.from("issues").insert({ message: f.message }));
  await drawIssues();
  say(T("Report sent. You will see the answer here."));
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
  const next = f.email.trim().toLowerCase();
  check(await sb.auth.updateUser({ email: next }));
  waitForCode("email", [me.email, next]);   // one code to the old address, one to the new
});
onSubmit("passwordForm", async (f, inputs) => {
  if (await needConfirm()) return;
  check(await sb.auth.updateUser({ password: inputs.password.value }));
  say(T("Password changed."));
});
$("unlock").onclick = () => act(() => sendConfirmCode(me.email));
onConfirmed = drawSecurity;

twoTap($("deleteAccount"), async () => {
  if (await needConfirm()) return;
  // pictures first: once the account is gone, nothing may touch them
  const store = sb.storage.from("photos");
  for (const folder of photoFolders()) {
    for (;;) {
      const files = check(await store.list(folder, { limit: 100 }));
      if (!files.length) break;
      const removed = check(await store.remove(files.map(x => folder + "/" + x.name)));
      if (!removed.length) break;
    }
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
  if (m) {
    tagCode = m[1];
    await endPasswordLogin();
    sb.auth.getSession().then(r => r.data.session && stillUsed());
    return showTag(tagCode);
  }
  await endIdleLogin();
  const { data } = await sb.auth.getSession();
  if (location.hash !== "#app") history.replaceState(null, "", here + "#app");   // a reload stays in the app
  if (await resumeCode()) return;
  if (!data.session) {
    localStorage.removeItem(RESET);
    return show(wantsSignup ? "signup" : "login");
  }
  await stillUsed();
  if (localStorage.getItem(RESET)) return show("reset");
  const unlocked = justDone === "confirm" || justDone === "email";
  if (unlocked) tab = "settings";
  await showPanel();
  if (unlocked) { $("security").open = true; await drawSecurity(); }
  if (justDone === "signup") say(T("Email confirmed. Welcome!"));
  if (justDone === "email") say(T("Your email is changed."));
}
document.addEventListener("visibilitychange", refresh);   // catch up on return
addEventListener("hashchange", () => { if (location.hash.startsWith("#t=")) location.reload(); });
// wait until every script has loaded
addEventListener("DOMContentLoaded", () => start().catch(fail));
