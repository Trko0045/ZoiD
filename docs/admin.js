"use strict";
// Admin panel. Buttons here only ask; the database checks every request.
const STATES = {
  subscribed: ["Subscribed", "good"], grace: ["Ended, still working", "warn"], lookup: ["Look-up only", "warn"],
  expired: ["Expired", "warn"], waiting: ["Waiting for payment", "warn"], unsold: ["Not sold", ""],
  replacement: ["Replacement to be written", "warn"], retired: ["Replaced", ""]
};
let me = null, current = null;   // current = the tag on the programming page

const linkFor = code => appUrl + "#t=" + code;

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
function openView(name) {
  show("admin");
  say("");
  $("tagsView").hidden = name !== "tags";
  $("issuesView").hidden = name !== "issues";
  for (const b of document.querySelectorAll("[data-view]")) b.setAttribute("aria-current", String(b.dataset.view === name));
  return name === "tags" ? drawTags() : drawReports();
}

async function drawSummary() {
  const s = check(await sb.rpc("admin_summary"));
  $("summary").textContent = T("Customers: {customers} · Subscribed: {subscribed} · Ended: {ended} · Tags to write: {to_write} · Open reports: {open_issues}", s);
}

// ---------- tags and subscriptions ----------
async function drawTags() {
  await drawSummary();
  const list = check(await sb.rpc("admin_tags", { p_filter: $("filter").value, p_find: $("find").value.trim() }));
  $("tagList").replaceChildren(...list.map(tagCard));
  if (!list.length) $("tagList").append(el("p", T("None yet."), "mut"));
}

function tagCard(t) {
  const card = el("div", "", "card");
  const [label, tone] = STATES[t.state];
  card.append(el("h3", "#" + t.serial), el("span", T(label), "badge " + tone));
  if (t.animal) card.append(el("p", [t.animal, t.owner_name, t.email, t.phone].join(" · ")));
  if (t.paid_until) card.append(el("p", T("Paid until {date}", { date: day(t.paid_until) }), "mut"));
  if (t.credit_months) card.append(el("p", T("Prepaid months: {n}", { n: t.credit_months }), "mut"));
  if (t.state === "retired") return card;
  if (t.state !== "replacement") {
    const add = (text, months, cls) => btn(T(text), () => addTime(t.serial, months), cls);
    const less = (text, months) => twoTap(btn(T(text), null, "alt"), () => addTime(t.serial, months), "Tap again to remove time");
    card.append(add("+1 month", 1), add("+1 year", 12), less("-1 month", -1), less("-1 year", -12));
  }
  const actions = el("div", "", "group");
  actions.append(btn(T(t.written ? "Write this link again" : "Write tag"), () => guarded(() => openProgram(t.serial))));
  if (t.written) actions.append(btn(T("New link"), () => replaceTag(t.serial), "alt"));
  if (!t.written && !t.animal) actions.append(twoTap(btn(T("Discard"), null, "danger"), () => discardTag(t.serial)));
  card.append(actions);
  return card;
}

const addTime = (serial, months) => guarded(async () => {
  check(await sb.rpc("admin_add_time", { p_serial: serial, p_months: months }));
  await drawTags();
  say(T("Tag #{n} updated.", { n: serial }));
});
const replaceTag = serial => guarded(async () => {
  const next = check(await sb.rpc("admin_replace_tag", { p_serial: serial }));
  await openProgram(next);
});
const discardTag = async serial => {
  if (!await allowed()) return;
  check(await sb.rpc("admin_discard_tag", { p_serial: serial }));
  await drawTags();
};
const makeTags = count => guarded(async () => {
  const first = check(await sb.rpc("admin_create_tags", { p_count: count }));
  await openProgram(first);   // a new link is ready to be written
});

// ---------- programming page ----------
async function openProgram(serial) {
  const tag = check(await sb.rpc("admin_tag", { p_serial: serial }))[0];
  if (!tag) return openView("tags");
  current = tag;
  say("");
  $("programTitle").textContent = T("Write tag #{n}", { n: tag.serial });
  $("programWho").textContent = tag.animal ? [tag.animal, tag.email].join(" · ") : T("New tag, not sold yet. Write the number on the package.");
  $("programReplace").hidden = !(tag.replaces && !tag.written);
  $("programLink").textContent = linkFor(tag.code);
  // writing and reading from the browser only exist in Chrome on Android
  const nfc = "NDEFReader" in window;
  $("write").hidden = $("checkGroup").hidden = !nfc;
  $("noNfc").hidden = nfc;
  $("readResult").textContent = "";
  $("sure").checked = false;
  $("confirmWritten").disabled = true;
  show("program");
  scrollTo(0, 0);
}

$("write").onclick = () => act(async () => {
  say(T("Hold the tag against the back of the phone."));
  await new NDEFReader().write({ records: [{ recordType: "url", data: linkFor(current.code) }] });
  say(T("Tag written."));
});

$("read").onclick = () => act(async () => {
  const reader = new NDEFReader(), stop = new AbortController(), link = linkFor(current.code);
  $("readResult").textContent = T("Hold the tag against the back of the phone.");
  await reader.scan({ signal: stop.signal });
  reader.onreading = ({ message }) => {
    stop.abort();
    const found = message.records.some(r => r.recordType === "url" && new TextDecoder().decode(r.data) === link);
    $("readResult").textContent = T(found ? "Correct tag." : "Wrong tag: it has a different link.");
  };
});

$("copy").onclick = () => act(async () => {
  try { await navigator.clipboard.writeText(linkFor(current.code)); say(T("Link copied.")); }
  catch { say(T("Copy the link shown below the button.")); }
});

$("sure").onchange = () => { $("confirmWritten").disabled = !$("sure").checked; };
$("confirmWritten").onclick = () => guarded(async () => {
  const done = current.serial;
  check(await sb.rpc("admin_confirm_written", { p_serial: done }));
  // go straight to the next tag of a batch, if there is one
  const next = check(await sb.rpc("admin_tags", { p_filter: "towrite", p_find: "" }))
    .filter(t => t.serial > done).pop();
  if (next) await openProgram(next.serial);
  else await openView("tags");
  say(T("Tag #{n} is ready.", { n: done }));
});
$("closeProgram").onclick = () => guarded(() => openView("tags"));

// ---------- problem reports ----------
async function drawReports() {
  await drawSummary();
  const list = check(await sb.rpc("admin_issues", { p_open: $("openOnly").checked }));
  $("issueList").replaceChildren(...list.map(reportCard));
  if (!list.length) $("issueList").append(el("p", T("None yet."), "mut"));
}

function reportCard(i) {
  const card = el("div", "", "card");
  const reply = el("textarea");
  reply.maxLength = 1000; reply.value = i.reply || "";
  const label = el("label", T("Answer (the customer sees it)"));
  label.append(reply);
  const answer = resolve => guarded(async () => {
    check(await sb.rpc("admin_answer_issue", { p_id: i.id, p_reply: reply.value, p_resolve: resolve }));
    await drawReports();
    say(T("Saved."));
  });
  card.append(el("h3", i.owner_name), el("p", [i.email, i.phone, i.tags].filter(Boolean).join(" · "), "mut"),
    el("p", new Date(i.created_at).toLocaleString(LANG) + " · " + T(i.status === "open" ? "Open" : "Solved"), "mut"),
    el("p", i.message), label,
    btn(T("Send and mark solved"), () => answer(true)), btn(T("Send and keep open"), () => answer(false), "alt"));
  return card;
}

// ---------- start ----------
for (const b of document.querySelectorAll("[data-view]")) {
  b.onclick = () => guarded(() => openView(b.dataset.view));
}
$("findForm").onsubmit = e => { e.preventDefault(); guarded(drawTags); };
$("filter").onchange = () => guarded(drawTags);
$("openOnly").onchange = () => guarded(drawReports);
$("newTag").onclick = () => makeTags(1);
$("newTags").onclick = () => makeTags(10);
$("gateConfirm").onclick = () => act(async () => {
  await sendConfirmLink(me.email, "admin");
  say(T("Check your email and press the link on this phone, in this browser."));
});

guarded(() => openView("tags"));
