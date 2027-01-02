"use strict";
// Admin panel. Buttons here only ask; the database checks every request.
const STATES = {
  subscribed: ["Subscribed", "good"], grace: ["Ended, still working", "warn"], lookup: ["Look-up only", "warn"],
  expired: ["Expired", "warn"], unpaid: ["Not paid", ""]
};
const SEARCH = {
  requests: "Name, email, phone, animal, chip number or tag number",
  customers: "Name, email, phone, animal, chip number or tag number",
  sale: "Tag number or engraved code",
  verify: "Engraved code or tag number (#12)",
  issues: "Name, email, phone, animal, chip number or words in the report"
};
let view = "customers";
const POST_FIELDS = ["postTitle", "postBody", "postLang", "postUrl", "postLinkText", "postEnds"];
const openRows = new Set();   // animals left open when the list is redrawn
let me = null, current = null;   // current = the tag on the programming page

// ---------- who may be here ----------
// Links and chip passwords do not stay in the page once their screen is left
function forgetSecrets() {
  stopCamera();
  stopReading();   // a waiting read must not act on the next screen
  current = null;
  $("programLink").textContent = $("programPassword").textContent = "";
  $("checkList").replaceChildren();
}
function gate(text, { confirm = false, login = false } = {}) {
  forgetSecrets();
  $("gateText").textContent = T(text);
  $("gateConfirm").hidden = !confirm;
  $("gateLogin").hidden = !login;
  show("gate");
}

async function allowed() {
  // while a code is waited for, its screen stays: a late tap or answer must not open the panel over it
  if ($("code") && !$("code").hidden) return false;
  const { data } = await sb.auth.getSession();
  if (!data.session) { gate("Log in first.", { login: true }); return false; }
  me = data.session.user;
  if (!check(await sb.rpc("is_admin"))) { gate("This account is not an admin."); return false; }
  if (!await confirmedSeconds(ADMIN_SECONDS)) { gate("Confirm by email to open the admin panel. It stays open for 30 minutes.", { confirm: true }); return false; }
  return true;
}

// Every action goes through here, so an expired confirmation shows the right screen
const guarded = fn => act(async () => { if (await allowed()) await fn(); });

// ---------- overview ----------
const DRAW = { verify: drawCheck, customers: drawCustomers, requests: drawSubRequests, sale: drawSaleTags, issues: drawReports, posts: drawPosts };

async function openView(name) {
  forgetSecrets();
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
  removeOrphanPhotos().catch(() => {});   // housekeeping must never stop the panel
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

// The link on an animal's tag. It is only ever shown to the owner.
function linkControls(a) {
  const box = el("div", "", "group");
  box.append(el("h4", T("Tag link")));
  const call = (fn, on, done = "Saved.") => change(fn, { p_animal: a.id, p_on: on }, done);
  const sent = "Sent. It is now on their animal card.";
  const off = () => box.append(twoTap(btn(T("Turn link off"), null, "danger"),
    () => call("admin_block_tag", true), "Tap again to turn it off"));
  if (a.blocked) {
    box.append(el("p", T("The link is off. Scanning the tag shows nothing."), "warning"),
      btn(T("Turn link on"), () => call("admin_block_tag", false), "alt"));
  }
  if (a.tag_setup) {
    box.append(el("p", T("New link sent. Waiting for the customer.")),
      btn(T("Withdraw"), () => call("admin_tag_setup", false), "alt"));
  } else if (a.resend) {
    box.append(el("p", T("Current link sent again. Waiting for the customer.")),
      btn(T("Withdraw"), () => call("admin_resend_link", false), "alt"));
  } else {
    // wrong link on the tag: the same link. copied: a new one on the same tag. lost tag: they buy a new one.
    if (!a.blocked && a.state !== "unpaid" && a.state !== "expired") {
      box.append(btn(T("Resend current link"), () => call("admin_resend_link", true, sent), "wide"),
        el("p", T("The tag needs writing again. The link stays the same."), "mut"));
    }
    if (a.state === "subscribed") {
      box.append(twoTap(btn(T("New link, same tag"), null, "wide"),
          () => guarded(async () => {
            check(await sb.rpc("admin_renew_link", { p_animal: a.id }));
            await refresh();
            say(T(sent));
          }), "Tap again: the old link stops now"),
        el("p", T("Copied or misused link. They write the new one to the same tag."), "mut"));
    } else {
      box.append(el("p", T("Add paid time to send a new link."), "mut"));
    }
  }
  if (!a.blocked) off();
  box.append(el("p", T("Lost tag: sell them a new one. They scan it to add it."), "mut"));
  return box;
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
  row.append(top, el("p", [T(a.species), a.breed, a.chip && T("Chip ") + a.chip, a.tag && T("Tag #{n}", { n: a.tag }), a.engraving]
    .filter(Boolean).join(" · "), "mut"));
  if (a.paid_until) row.append(el("p", T("Paid until {date}", { date: day(a.paid_until) })));
  if (!a.tag) {   // no payments or tag links before the card has a tag
    row.append(el("p", T("The customer adds a ZoiD tag to this card first."), "mut"));
    return row;
  }
  row.append(...timeButtons("admin_pay_animal", { p_animal: a.id }));
  row.append(linkControls(a));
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

// ---------- is this one of our tags ----------
const TAG_STATES = {
  stock: ["Not sold yet", ""], account: ["On an account, not linked", "warn"],
  linked: ["Linked to an animal", "good"], replaced: ["Replaced, no longer works", "warn"]
};
async function drawCheck() {
  const find = $("find").value.trim();
  if (!find) return $("checkList").replaceChildren();
  const t = check(await sb.rpc("admin_check_tag", { p_code: find }));
  if (!t) return $("checkList").replaceChildren(el("p", T("Not genuine: no tag of ours has this code."), "warning"));
  const card = el("div", "", "card");
  const [label, tone] = TAG_STATES[t.state];
  card.append(el("p", T("Genuine: one of our tags."), "genuine"),
    el("h3", "#" + t.serial + " · " + t.engraving), el("span", T(label), "badge " + tone));
  card.append(el("p", T("Chip password: {password}", { password: t.password })));
  if (t.owner_name) card.append(el("p", [t.owner_name, t.email, t.phone].join(" · "), "mut"));
  if (t.animal) card.append(el("p", t.animal));
  if (t.state !== "replaced") card.append(chipControls(t));
  if (t.state === "linked") {
    card.append(linkControls({ id: t.animal_id, blocked: t.blocked, resend: t.resend, tag_setup: t.tag_setup,
      state: t.paid ? "subscribed" : t.covered ? "grace" : "expired" }));
  }
  $("checkList").replaceChildren(card);
}

// ---------- scanning the engraved QR code, live or from a picture ----------
// The code in a QR of ours, or null. Older tags point to t.html.
function ourCode(text) {
  const [page, code] = text.split("#");
  const ours = ["home.html", "t.html"].some(name => page === new URL(name, appUrl).href);
  return ours && /^[A-Z0-9]{8}$/.test(code) ? code : null;
}
const drawing = document.createElement("canvas");
const brush = drawing.getContext("2d", { willReadFrequently: true });
// The text of a QR code in a picture or video frame, or null
function findQr(source, width, height, size) {
  const scale = Math.min(1, size / Math.max(width, height));
  drawing.width = Math.round(width * scale);
  drawing.height = Math.round(height * scale);
  brush.drawImage(source, 0, 0, drawing.width, drawing.height);
  return jsQR(brush.getImageData(0, 0, drawing.width, drawing.height).data, drawing.width, drawing.height)?.data ?? null;
}

// Pictures and video are read here on the phone and never uploaded. Small marks on large photos are
// easier to find at some sizes than others, so a few are tried.
async function readQr(file) {
  const picture = await createImageBitmap(file);
  let text = null;
  for (const size of [1000, 1600, 600]) {
    text = findQr(picture, picture.width, picture.height, size);
    if (text !== null) break;
  }
  picture.close();   // free the photo's memory
  return text;
}
// What a scanned text says about the tag
async function showScan(text) {
  const code = ourCode(text);
  if (!code) return $("checkList").replaceChildren(el("p", T("Not genuine: this QR code is not one of ours."), "warning"));
  $("find").value = code.slice(0, 4) + "-" + code.slice(4);
  await drawCheck();
}
const clearScan = () => { say(""); $("find").value = ""; $("checkList").replaceChildren(); };
async function scanPicture(file) {
  stopCamera();
  clearScan();
  const text = await readQr(file).catch(() => null);
  if (text === null) return say(T("No QR code found. Take a closer, sharp picture, or type the code."), "err");
  await showScan(text);
}
$("scanPicture").onchange = () => {
  const file = $("scanPicture").files[0];
  $("scanPicture").value = "";   // the same picture can be chosen again
  if (file) guarded(() => scanPicture(file));
};

// ---------- live camera ----------
let camera = null, cameraRun = 0;   // a new run number cancels whatever was started before

function stopCamera() {
  cameraRun++;
  camera?.getTracks().forEach(t => t.stop());
  camera = null;
  $("live").srcObject = null;
  $("liveBox").hidden = true;
  $("liveStart").hidden = false;
}
// the check screen is still the one being looked at
const checking = () => !document.hidden && !$("admin").hidden && !$("verifyView").hidden;

async function startCamera() {
  stopCamera();
  clearScan();
  const run = cameraRun, video = $("live");
  try {
    const stream = await navigator.mediaDevices.getUserMedia(
      { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false });
    // the screen may have been left while the phone asked for permission
    if (run !== cameraRun || !checking()) return stream.getTracks().forEach(t => t.stop());
    camera = video.srcObject = stream;
    $("liveBox").hidden = false;
    $("liveStart").hidden = true;
    await video.play();
  } catch (e) {
    if (run !== cameraRun) return;   // stopped on purpose meanwhile
    console.warn(e);
    stopCamera();
    return say(T("The camera is not available. Allow camera access, or upload a picture."), "err");
  }
  const look = () => {
    if (run !== cameraRun) return;
    if (!checking()) return stopCamera();
    const text = video.videoWidth ? findQr(video, video.videoWidth, video.videoHeight, 1000) : null;
    if (!text) return setTimeout(look, 200);
    stopCamera();
    guarded(() => showScan(text));
  };
  look();
}
$("liveStart").onclick = () => guarded(startCamera);
$("liveStop").onclick = stopCamera;
document.addEventListener("visibilitychange", () => { if (document.hidden) stopCamera(); });

// ---------- the chip's factory ID ----------
const saveChip = (serial, uid, code) => sb.rpc("admin_save_chip", { p_serial: serial, p_uid: uid, p_code: code });

// A serial number typed from an NFC app, as the database stores it, or null. Our tags have 7 bytes.
function typedChip(text) {
  const hex = text.replace(/[\s:.-]/g, "").toLowerCase();
  return /^[0-9a-f]{14}$/.test(hex) ? hex.match(/../g).join(":") : null;
}
const NOT_SERIAL = "That is not a chip serial number. It has 7 pairs, like 04:A1:B2:C3:D4:E5:F6.";
// Puts the outcome of a chip check or save next to the button that was pressed
function chipResult(box, text, cls = "") {
  box.className = cls;
  box.textContent = T(text);
}
const sameChip = (box, same) => chipResult(box,
  same ? "Same chip: this is the tag we made." : "Different chip: this is not the tag we made.", same ? "genuine" : "warning");

// For browsers that can't read a chip: type the number to compare it
function typedCompare(t, group) {
  const form = el("form"), input = el("input"), label = el("label", T("Chip serial number")), result = el("p");
  input.autocomplete = "off";
  input.maxLength = 30;
  label.append(input);
  form.append(el("p", T("In NFC Tools press Read, hold the tag, and type the Serial number here."), "mut"),
    label, el("button", T("Compare"), "alt"), result);
  input.oninput = () => chipResult(result, "");
  form.onsubmit = e => {
    e.preventDefault();
    const uid = typedChip(input.value);
    if (uid) sameChip(result, uid === t.chip_uid);
    else chipResult(result, NOT_SERIAL, "warning");
  };
  group.append(form);
}

// On a checked tag: compare the chip in the hand with the saved one, or save it the first time
function chipControls(t) {
  const group = el("div", "", "group"), result = el("p");
  group.append(el("p", T(t.chip_uid ? "Chip ID saved." : "No chip ID saved yet."), "mut"));
  if (!hasNfc) {
    if (t.chip_uid) typedCompare(t, group);
    else group.append(el("p", T(t.state === "stock" ? "To save it, press Write tag under Tags to sell."
      : "Use Chrome on Android to read a chip ID."), "mut"));
    return group;
  }
  const done = (uid, links) => act(async () => {
    if (t.chip_uid) {
      sameChip(result, uid === t.chip_uid);
      return;
    }
    const prefix = linkFor("");
    const link = links.find(l => l.startsWith(prefix)) || "";
    check(await saveChip(t.serial, uid, link.slice(prefix.length)));
    await drawCheck();
    say(T("Chip ID saved."));
  });
  group.append(btn(T(t.chip_uid ? "Tap the tag to compare the chip" : "Tap the tag to save its chip ID"),
    () => act(() => readTag(result, done)), "alt"), result);
  return group;
}

// Saves text made here as a file
function download(name, type, text) {
  const link = el("a");
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
// A list for the laser: tag number and the code to engrave, as text or as a QR code
async function downloadCodes() {
  const list = check(await sb.rpc("admin_sale_tags")).reverse();
  download("zoid-codes.csv", "text/csv", "number,code,qr\n"
    + list.map(t => [t.serial, t.engraving, checkLink(t.engraving)].join(",")).join("\n") + "\n");
}
$("codeList").onclick = () => guarded(downloadCodes);

function saleCard(t) {
  const card = el("div", "", "card");
  card.append(el("h3", "#" + t.serial),
    el("span", T(t.written ? "Ready to sell" : "To be written"), "badge " + (t.written ? "good" : "warn")),
    el("p", T("Engraved code: {code}", { code: t.engraving })),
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

const makeTag = () => guarded(async () => {
  await openProgram(check(await sb.rpc("admin_create_tag")));   // a new link is ready to be written
});

// ---------- the drawing to engrave: a 30 mm round tag ----------
// A normal scan of the QR code opens the front page. The code after # is only for the scanner
// here in the admin panel. Kept short, so the squares stay big enough to engrave.
const checkLink = code => new URL("home.html", appUrl).href + "#" + code.slice(3).replace("-", "");
function tagDrawing(code, style) {
  const svg = (tag, attrs, text) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in attrs) node.setAttribute(k, attrs[k]);
    if (text) node.textContent = text;
    return node;
  };
  const words = (text, y, size) => svg("text", { x: 15, y, "font-size": size, "font-family": "Arial, sans-serif",
    "font-weight": "bold", "text-anchor": "middle" }, text);
  const drawing = svg("svg", { viewBox: "0 0 30 30", width: "30mm", height: "30mm" });
  const edge = { fill: "none", stroke: "#f00", "stroke-width": 0.1 };
  drawing.append(svg("circle", { cx: 15, cy: 15, r: 14.9, ...edge }), svg("circle", { cx: 15, cy: 3.2, r: 1.5, ...edge }));
  if (style === "text") {
    drawing.append(words("ZoiD", 11, 5), words(code.slice(0, 2), 17, 3.4), words(code.slice(3), 22, 3.4));
    return drawing;
  }
  const qr = qrcode(0, "M");
  qr.addData(checkLink(code));
  qr.make();
  const n = qr.getModuleCount(), size = style === "qr" ? 15.6 : 14.6, cell = size / n;
  let squares = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) if (qr.isDark(y, x)) squares += `M${x} ${y}h1v1h-1z`;
  }
  drawing.append(words("ZoiD", 8.4, 2.8),
    svg("path", { d: squares, transform: `translate(${15 - size / 2} 9.6) scale(${cell})` }));
  if (style === "both") drawing.append(words(code, 27, 2));
  return drawing;
}

function drawMark() {
  const preview = tagDrawing(current.engraving, $("markStyle").value);
  preview.setAttribute("width", "220");
  preview.setAttribute("height", "220");
  preview.setAttribute("role", "img");
  preview.setAttribute("aria-label", current.engraving);
  $("markPreview").replaceChildren(preview);
}
$("markStyle").onchange = drawMark;
$("markDownload").onclick = () => act(() => download(current.engraving + ".svg", "image/svg+xml",
  new XMLSerializer().serializeToString(tagDrawing(current.engraving, $("markStyle").value))));

// ---------- programming page ----------
async function openProgram(serial) {
  const tag = check(await sb.rpc("admin_tag", { p_serial: serial }))[0];
  if (!tag) return openView("sale");
  current = tag;
  say("");
  $("programTitle").textContent = T("Write tag #{n}", { n: tag.serial });
  $("programWho").textContent = T("New tag, not sold yet. Engrave {code} on it and write the number on the package.", { code: tag.engraving });
  $("programLink").textContent = linkFor(tag.code);
  $("programPassword").textContent = tag.password;
  drawMark();
  $("write").hidden = $("checkGroup").hidden = !hasNfc;
  $("noNfc").hidden = hasNfc;
  $("readResult").textContent = tag.chip_uid ? T("Chip ID saved.") : "";
  $("chipForm").hidden = hasNfc;   // Android reads the chip itself
  $("chipTyped").value = "";
  chipResult($("typedResult"), tag.chip_uid ? "Chip ID saved." : "");
  $("sure").checked = false;
  $("confirmWritten").disabled = true;
  show("program");
  scrollTo(0, 0);
}

$("write").onclick = () => act(() => writeTag(linkFor(current.code)));
// Reading a tag back also ties it to its chip
$("read").onclick = () => act(() => {
  const tag = current;
  return readTag($("readResult"), (uid, links) => act(async () => {
    if (!links.includes(linkFor(tag.code))) {
      $("readResult").textContent = T("Wrong tag: it has a different link.");
      return;
    }
    $("readResult").textContent = T("Correct tag.");
    check(await saveChip(tag.serial, uid, tag.code));
    tag.chip_uid = uid;
    readyToConfirm();
    $("readResult").textContent = T("Correct tag. Chip ID saved.");
  }));
});
$("chipTyped").oninput = () => chipResult($("typedResult"), "");
$("chipForm").onsubmit = e => {
  e.preventDefault();
  guarded(async () => {
    const tag = current, box = $("typedResult"), uid = typedChip($("chipTyped").value);
    if (!tag) return;
    if (!uid) return chipResult(box, NOT_SERIAL, "warning");
    check(await saveChip(tag.serial, uid, tag.code));
    tag.chip_uid = uid;
    chipResult(box, "Chip ID saved.", "genuine");
    readyToConfirm();
  });
};
$("copy").onclick = () => act(() => copyLink(linkFor(current.code)));
$("copyPassword").onclick = () => act(() => copyText(current.password, "Password copied."));

// a tag is confirmed only with its chip ID saved (the database checks this too)
const readyToConfirm = () => { $("confirmWritten").disabled = !$("sure").checked || !current?.chip_uid; };
$("sure").onchange = readyToConfirm;
$("confirmWritten").onclick = () => guarded(async () => {
  const done = current.serial;
  check(await sb.rpc("admin_confirm_written", { p_serial: done }));
  await openView("sale");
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
// Deleted accounts leave their animal pictures behind: remove them when the panel opens
async function removeOrphanPhotos() {
  const names = check(await sb.rpc("admin_orphan_photos"));
  if (names.length) check(await sb.storage.from("photos").remove(names));
}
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
  b.onclick = () => guarded(async () => {
    await openView(b.dataset.view);
    if (b.dataset.view === "verify") await startCamera();   // live scanning is the default way to check
  });
}
$("findForm").onsubmit = e => { e.preventDefault(); stopCamera(); guarded(refresh); };
for (const id of ["filter", "openOnly"]) $(id).onchange = () => guarded(refresh);
// asked first, so a tag is never made by a slip of the finger
$("newTag").onclick = () => { if (confirm(T("Are you sure you want to make a new tag?"))) makeTag(); };
$("gateConfirm").onclick = () => act(async () => {
  await sendConfirmCode(me.email);
});

// Shows how long the panel stays open, and closes it when the time is up
async function tickAdmin() {
  const open = !$("admin").hidden || !$("program").hidden;
  const left = open ? await confirmedSeconds(ADMIN_SECONDS) : 0;
  $("adminTimer").hidden = !left;
  const time = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
  $("adminLeft").textContent = T("Admin panel closes in {time}", { time });
  $("extend").hidden = left > 120;   // offered for the last two minutes
  if (open && !left) await allowed();   // shows the confirm screen
}
setInterval(() => act(tickAdmin), 1000);
// A new email confirmation starts a new 30 minutes, in this tab too
$("extend").onclick = () => act(() => sendConfirmCode(me.email));
// Cancel on the code screen: if the time ran out meanwhile, show the confirm screen at once
onCodeClosed = () => act(tickAdmin);
// after a code: open the panel if it was closed; otherwise stay on the same screen
onConfirmed = () => { if (!$("gate").hidden) return guarded(() => openView(view)); };

act(async () => { await endIdleLogin(); if (!await resumeCode()) await guarded(() => openView("customers")); });
