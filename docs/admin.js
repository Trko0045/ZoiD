"use strict";
// Admin panel. Buttons here only ask; the database checks every request.
const STATES = {
  subscribed: ["Subscribed", "good"], grace: ["Ended, still working", "warn"], lookup: ["Look-up only", "warn"],
  expired: ["Expired", "warn"], unpaid: ["Not paid", ""]
};
const SEARCH = {
  requests: "Name, email, phone, animal, chip number or tag number",
  customers: "Name, email, phone, animal, chip number or tag number",
  sale: "Tag number",
  issues: "Name, email, phone, animal, chip number or words in the report"
};
let view = "customers";
const POST_FIELDS = ["postTitle", "postBody", "postLang", "postUrl", "postLinkText", "postEnds"];
const openRows = new Set();   // animals left open when the list is redrawn
let me = null, current = null;   // current = the tag on the programming page

// ---------- who may be here ----------
function gate(text, { confirm = false, login = false } = {}) {
  $("gateText").textContent = T(text);
  $("gateConfirm").hidden = !confirm;
  $("gateLogin").hidden = !login;
  show("gate");
}

async function allowed() {
  const { data } = await sb.auth.getSession();
  if (!data.session) { gate("Log in first.", { login: true }); return false; }
  me = data.session.user;
  if (!check(await sb.rpc("is_admin"))) { gate("This account is not an admin."); return false; }
  if (!await confirmedMinutes()) { gate("Confirm by email to open the admin panel. It stays open for 10 minutes.", { confirm: true }); return false; }
  return true;
}

// Every action goes through here, so an expired confirmation shows the right screen
const guarded = fn => act(async () => { if (await allowed()) await fn(); });

// ---------- overview ----------
const DRAW = { customers: drawCustomers, requests: drawSubRequests, sale: drawSaleTags, issues: drawReports, posts: drawPosts };

async function openView(name) {
  if (name !== view) $("find").value = "";
  view = name;
  show("admin");
  say("");
  for (const v in DRAW) $(v + "View").hidden = v !== name;
  for (const b of document.querySelectorAll("[data-view]")) b.setAttribute("aria-current", String(b.dataset.view === name));
  $("findForm").hidden = name === "posts";
  if (name !== "posts") $("findLabel").textContent = T(SEARCH[name]);
  await refresh();
}

async function refresh() {
  const s = check(await sb.rpc("admin_summary"));
  $("summary").textContent = T("Customers: {customers} · Subscribed: {subscribed} · Requests: {requests} · Ended: {ended} · Tags to write: {to_write} · Open reports: {open_issues}", s);
  await DRAW[view]();
}

// Calls one admin function, then redraws
const change = (fn, values, done = "Saved.") => guarded(async () => {
  check(await sb.rpc(fn, values));
  await refresh();
  say(T(done));
});

function fill(box, cards) {
  box.replaceChildren(...cards);
  if (!cards.length) box.append(el("p", T("Nothing found."), "mut"));
}

// +1 / -1 month and year. Removing time needs a second tap.
function timeButtons(fn, target) {
  const add = (text, months) => btn(T(text), () => change(fn, { ...target, p_months: months }));
  const less = (text, months) => twoTap(btn(T(text), null, "alt"), () => change(fn, { ...target, p_months: months }), "Tap again to remove time");
  return [add("+1 month", 1), add("+1 year", 12), less("-1 month", -1), less("-1 year", -12)];
}

// ---------- customers and their animals ----------
async function drawCustomers() {
  const list = check(await sb.rpc("admin_customers", { p_find: $("find").value.trim(), p_filter: $("filter").value }));
  const animals = list.flatMap(c => c.animals);
  if ($("find").value.trim() && animals.length === 1) openRows.add(animals[0].id);   // a lookup with one hit
  fill($("customerList"), list.map(customerCard));
}

function customerCard(c) {
  const card = el("div", "", "card");
  card.append(el("h3", c.full_name), el("p", [c.email, c.phone, c.city].join(" · "), "mut"));
  card.append(...c.animals.map(animalRow));
  if (!c.animals.length) card.append(el("p", T("No animals yet."), "mut"));
  const tags = el("div", "", "group");
  for (const t of c.tags) {
    tags.append(el("p", T("Tag #{n} is waiting on their account.", { n: t.serial })),
      twoTap(btn(T("Take back"), null, "alt"), () => change("admin_take_tag", { p_serial: t.serial }), "Tap again to take it back"));
  }
  tags.append(twoTap(btn(T("Add a tag to their account"), null, "wide"),
    () => change("admin_give_tag", { p_user: c.id }, "The tag is on their account."), "Tap again to add a tag"));
  card.append(tags);
  return card;
}

function animalRow(a) {
  const row = el("details", "", "group");
  row.open = openRows.has(a.id);
  row.ontoggle = () => row.open ? openRows.add(a.id) : openRows.delete(a.id);
  const top = el("summary");
  const [label, tone] = a.tag ? STATES[a.state] : ["No tag linked", ""];
  top.append(el("strong", a.name), el("span", T(label), "badge " + tone));
  if (a.request) top.append(" ", el("span", T("Wants to subscribe"), "badge warn"));
  row.append(top, el("p", [T(a.species), a.breed, a.chip && T("Chip ") + a.chip, a.tag && T("Tag #{n}", { n: a.tag })]
    .filter(Boolean).join(" · "), "mut"));
  if (a.paid_until) row.append(el("p", T("Paid until {date}", { date: day(a.paid_until) })));
  if (!a.tag) {   // no payments or tag links before the card has a tag
    row.append(el("p", T("The customer adds a ZoiD tag to this card first."), "mut"));
    return row;
  }
  row.append(...timeButtons("admin_pay_animal", { p_animal: a.id }));
  const setup = (on, done) => change("admin_tag_setup", { p_animal: a.id, p_on: on }, done);
  if (a.tag_setup) {
    row.append(el("p", T("Tag setup sent. Waiting for the customer.")),
      btn(T("Withdraw"), () => setup(false, "Saved."), "alt"));
  } else if (a.state === "subscribed") {
    row.append(btn(T("Send tag setup"), () => setup(true, "Sent. It is now on their animal card."), "wide"));
    row.append(el("p", T("Their current tag stops working when they confirm the new one."), "mut"));
  } else {
    row.append(el("p", T("Add paid time to send tag setup."), "mut"));
  }
  return row;
}

// ---------- customers asking to subscribe ----------
async function drawSubRequests() {
  const list = check(await sb.rpc("admin_sub_requests", { p_find: $("find").value.trim() }));
  fill($("requestList"), list.map(requestCard));
}

function requestCard(r) {
  const card = el("div", "", "card");
  const year = r.period === "year";
  card.append(el("h3", r.animal), el("p", [r.owner_name, r.email, r.phone].join(" · ")),
    el("p", T(year ? "Wants 1 year" : "Wants 1 month") + " · " + new Date(r.created_at).toLocaleDateString(LANG)),
    el("p", [r.tag ? T("Tag #{n}", { n: r.tag }) : T("No tag linked"),
      r.paid_until && T("Paid until {date}", { date: day(r.paid_until) })].filter(Boolean).join(" · "), "mut"),
    twoTap(btn(T(year ? "Paid: add 1 year" : "Paid: add 1 month"), null),
      () => change("admin_pay_animal", { p_animal: r.animal_id, p_months: year ? 12 : 1 }), "Tap again to confirm payment"),
    twoTap(btn(T("Dismiss"), null, "alt"), () => change("admin_dismiss_request", { p_id: r.id }), "Tap again to dismiss"));
  return card;
}

// ---------- ready-made tags ----------
async function drawSaleTags() {
  const list = check(await sb.rpc("admin_sale_tags", { p_find: $("find").value.trim() }));
  fill($("saleList"), list.map(saleCard));
}

function saleCard(t) {
  const card = el("div", "", "card");
  card.append(el("h3", "#" + t.serial),
    el("span", T(t.written ? "Ready to sell" : "To be written"), "badge " + (t.written ? "good" : "warn")),
    el("p", T("Months paid with this tag: {n}", { n: t.credit_months }), "mut"),
    ...timeButtons("admin_add_time", { p_serial: t.serial }));
  const actions = el("div", "", "group");
  actions.append(btn(T("Write tag"), () => guarded(() => openProgram(t.serial))));
  if (!t.written) {
    actions.append(twoTap(btn(T("Discard"), null, "danger"), () => change("admin_discard_tag", { p_serial: t.serial })));
  }
  card.append(actions);
  return card;
}

const makeTags = count => guarded(async () => {
  const first = check(await sb.rpc("admin_create_tags", { p_count: count }));
  await openProgram(first);   // a new link is ready to be written
});

// ---------- programming page ----------
async function openProgram(serial) {
  const tag = check(await sb.rpc("admin_tag", { p_serial: serial }))[0];
  if (!tag) return openView("sale");
  current = tag;
  say("");
  $("programTitle").textContent = T("Write tag #{n}", { n: tag.serial });
  $("programWho").textContent = T("New tag, not sold yet. Write the number on the package.");
  $("programLink").textContent = linkFor(tag.code);
  $("write").hidden = $("checkGroup").hidden = !hasNfc;
  $("noNfc").hidden = hasNfc;
  $("readResult").textContent = "";
  $("sure").checked = false;
  $("confirmWritten").disabled = true;
  show("program");
  scrollTo(0, 0);
}

$("write").onclick = () => act(() => writeTag(linkFor(current.code)));
$("read").onclick = () => act(() => checkTag(linkFor(current.code), $("readResult")));
$("copy").onclick = () => act(() => copyLink(linkFor(current.code)));

$("sure").onchange = () => { $("confirmWritten").disabled = !$("sure").checked; };
$("confirmWritten").onclick = () => guarded(async () => {
  const done = current.serial;
  check(await sb.rpc("admin_confirm_written", { p_serial: done }));
  // go straight to the next tag of a batch, if there is one
  const next = check(await sb.rpc("admin_sale_tags"))
    .filter(t => !t.written && t.serial > done).pop();
  if (next) await openProgram(next.serial);
  else await openView("sale");
  say(T("Tag #{n} is ready.", { n: done }));
});
$("closeProgram").onclick = () => guarded(() => openView("sale"));

// ---------- problem reports ----------
async function drawReports() {
  const list = check(await sb.rpc("admin_issues", { p_open: $("openOnly").checked, p_find: $("find").value.trim() }));
  fill($("issueList"), list.map(reportCard));
}

function reportCard(i) {
  const card = el("div", "", "card");
  const reply = el("textarea");
  reply.maxLength = 1000; reply.value = i.reply || "";
  const label = el("label", T("Answer (the customer sees it)"));
  label.append(reply);
  const answer = resolve => change("admin_answer_issue", { p_id: i.id, p_reply: reply.value, p_resolve: resolve });
  card.append(el("h3", i.owner_name), el("p", [i.email, i.phone, i.animals].filter(Boolean).join(" · "), "mut"),
    el("p", new Date(i.created_at).toLocaleString(LANG) + " · " + T(i.status === "open" ? "Open" : "Solved"), "mut"),
    el("p", i.message), label,
    btn(T("Send and mark solved"), () => answer(true)), btn(T("Send and keep open"), () => answer(false), "alt"));
  return card;
}

// ---------- posts on the home page ----------
let editing = null;   // the post being changed, or null for a new one
const pictures = () => sb.storage.from("posts");
const dateValue = d => d ? new Date(d).toLocaleDateString("sv-SE") : "";   // YYYY-MM-DD for a date field

// What is typed is kept in this browser, so it survives the panel closing
function keepDraft() {
  try {
    localStorage.setItem("zoidDraft", JSON.stringify({ editing, values: POST_FIELDS.map(id => $(id).value) }));
  } catch {}
}
function fillPost(post, values) {
  editing = post;
  POST_FIELDS.forEach((id, i) => { $(id).value = values?.[i] || ""; });
  $("postPicture").value = "";
  $("postEnds").min = dateValue(Date.now());
  $("postDrop").checked = false;
  $("postDropRow").hidden = !post?.picture;
  $("postHeading").textContent = T(post ? "Change post" : "New post");
  $("postSave").textContent = T(post ? "Save changes" : "Publish");
  $("postCancel").hidden = !post;
}
function clearPost() {
  fillPost(null);
  try { localStorage.removeItem("zoidDraft"); } catch {}
}

async function drawPosts() {
  const list = check(await sb.rpc("admin_posts"));
  fill($("postList"), list.map(postCard));
  await tidyPictures(list);
}
// Posts that delete themselves leave their picture behind: remove pictures no post uses.
// New files are left alone, another admin may be saving that post right now.
async function tidyPictures(list) {
  const used = new Set(list.map(p => p.picture));
  const spare = check(await pictures().list("", { limit: 1000 }))
    .filter(f => !used.has(f.name) && Date.now() - new Date(f.created_at) > 36e5).map(f => f.name);
  if (spare.length) check(await pictures().remove(spare));
}

function postCard(p) {
  const card = el("div", "", "card");
  card.append(el("h3", p.title),
    el("span", T(p.hidden ? "Hidden" : "Shown"), "badge " + (p.hidden ? "warn" : "good")),
    el("p", day(p.created_at) + (p.lang ? " · " + p.lang.toUpperCase() : ""), "mut"));
  if (p.expires_at) card.append(el("p", T("Deleted automatically after {date}", { date: day(p.expires_at) }), "mut"));
  if (p.picture) {
    const img = el("img", "", "lost-picture");
    img.src = pictures().getPublicUrl(p.picture).data.publicUrl; img.alt = "";
    card.append(img);
  }
  const actions = el("div", "", "group");
  actions.append(
    btn(T("Change"), () => {
      fillPost({ id: p.id, picture: p.picture }, [p.title, p.body, p.lang, p.link_url, p.link_text, dateValue(p.expires_at)]);
      keepDraft();
      $("postForm").scrollIntoView();
    }),
    btn(T(p.hidden ? "Show again" : "Hide"), () => change("admin_hide_post", { p_id: p.id, p_hidden: !p.hidden }), "alt"),
    twoTap(btn(T("Delete"), null, "danger"), () => guarded(async () => {
      check(await sb.rpc("admin_delete_post", { p_id: p.id }));
      if (p.picture) await pictures().remove([p.picture]);
      if (editing?.id === p.id) clearPost();
      await refresh();
      say(T("Deleted."));
    })));
  card.append(actions);
  return card;
}

$("postForm").oninput = keepDraft;
$("postCancel").onclick = clearPost;
$("postForm").onsubmit = e => {
  e.preventDefault();
  guarded(async () => {
    const url = $("postUrl").value.trim(), file = $("postPicture").files[0], old = editing?.picture || null;
    if (url && !url.startsWith("https://")) return say(T("The link must start with https://"), "err");
    let picture = $("postDrop").checked ? null : old;
    const ends = $("postEnds").value;
    if (ends && ends < dateValue(Date.now())) return say(T("Choose today or a later date."), "err");
    $("postSave").disabled = true;
    try {
      if (file) {
        picture = crypto.randomUUID() + ".jpg";
        check(await pictures().upload(picture, await shrink(file, 1200), { contentType: "image/jpeg" }));
      }
      const saved = await sb.rpc("admin_save_post", {
        p_id: editing?.id || null, p_title: $("postTitle").value, p_body: $("postBody").value, p_lang: $("postLang").value,
        p_link_url: url, p_link_text: $("postLinkText").value, p_picture: picture,
        p_expires: ends ? new Date(ends + "T23:59:59").toISOString() : null
      });
      if (saved.error && file) await pictures().remove([picture]);   // don't keep a picture without a post
      check(saved);
      if (old && old !== picture) await pictures().remove([old]);
      clearPost();
      await refresh();
      say(T("Saved."));
    } finally {
      $("postSave").disabled = false;
    }
  });
};
try {
  const draft = JSON.parse(localStorage.getItem("zoidDraft"));
  fillPost(draft?.editing || null, draft?.values);
} catch { fillPost(null); }

// ---------- start ----------
for (const b of document.querySelectorAll("[data-view]")) {
  b.onclick = () => guarded(() => openView(b.dataset.view));
}
$("findForm").onsubmit = e => { e.preventDefault(); guarded(refresh); };
for (const id of ["filter", "openOnly"]) $(id).onchange = () => guarded(refresh);
$("newTag").onclick = () => makeTags(1);
$("newTags").onclick = () => makeTags(10);
$("gateConfirm").onclick = () => act(async () => {
  await sendConfirmLink(me.email, "admin");
  say(T("Check your email and press the link on this phone, in this browser."));
});

// Shows how long the panel stays open, and closes it when the time is up
async function tickAdmin() {
  const open = !$("admin").hidden || !$("program").hidden;
  const left = open ? await confirmedSeconds() : 0;
  $("adminTimer").hidden = !left;
  const time = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
  $("adminLeft").textContent = T("Admin panel closes in {time}", { time });
  $("extend").hidden = left > 120;   // offered for the last two minutes
  if (open && !left) await allowed();   // shows the confirm screen
}
setInterval(() => act(tickAdmin), 1000);
// A new email confirmation starts a new 10 minutes, in this tab too
$("extend").onclick = () => act(() => sendConfirmLink(me.email, "admin"));

act(async () => { await endIdleLogin(); await guarded(() => openView("customers")); });
