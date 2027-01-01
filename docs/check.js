"use strict";
// Where an engraved QR code leads. Visitors see only the text on the page; the database
// answers a lookup for confirmed admins only.
const CHECK = "zoidCheck";   // the code waiting while an admin confirms by email
const STATES = {
  stock: ["Not sold yet", ""], account: ["On an account, not linked", "warn"],
  linked: ["Linked to an animal", "good"], replaced: ["Replaced, no longer works", "warn"]
};
let closer;

// Only letters, numbers, # and - are taken from the address
const clean = text => text.replace(/[^A-Za-z0-9#-]/g, "").slice(0, 20);
const scanned = () => clean(location.hash.startsWith("#access_token") ? "" : location.hash.slice(1));

async function start() {
  clearTimeout(closer);
  $("result").replaceChildren();
  show("public");
  const { data } = await sb.auth.getSession();
  if (!data.session || !check(await sb.rpc("is_admin"))) return;
  const seconds = await confirmedSeconds();
  if (!seconds) return show("gate");
  closer = setTimeout(() => act(start), seconds * 1000);   // nothing stays on screen afterwards
  show("lookup");
  const waiting = scanned() || clean(localStorage.getItem(CHECK) || "");
  localStorage.removeItem(CHECK);
  if (waiting) { $("find").value = waiting; await lookUp(); }
}

async function lookUp() {
  say("");
  if (!await confirmedSeconds()) return start();
  const t = check(await sb.rpc("admin_check_tag", { p_code: $("find").value }));
  if (!t) return $("result").replaceChildren(el("p", T("Not one of our tags."), "warning"));
  const card = el("div", "", "card");
  const [label, tone] = STATES[t.state];
  card.append(el("h3", "#" + t.serial + " \u00b7 " + t.engraving), el("span", T(label), "badge " + tone));
  card.append(el("p", T("Chip password: {password}", { password: t.password })));
  if (t.animal) card.append(el("p", t.animal));
  if (t.owner_name) card.append(el("p", [t.owner_name, t.email, t.phone].join(" \u00b7 "), "mut"));
  if (t.state === "linked") {
    const set = on => act(async () => {
      check(await sb.rpc("admin_block_tag", { p_animal: t.animal_id, p_on: on }));
      await lookUp();
    });
    card.append(el("p", T(!t.covered ? "No subscription: a scan shows nothing."
      : t.visible ? "Subscription: a scan shows the animal." : "The owner has hidden this tag.")));
    if (t.blocked) card.append(el("p", T("The link is off. Scanning the tag shows nothing."), "warning"),
      btn(T("Turn link on"), () => set(false), "alt"));
    else card.append(twoTap(btn(T("Turn link off"), null, "danger"), () => set(true), "Tap again to turn it off"));
  }
  $("result").replaceChildren(card);
}

$("findForm").onsubmit = e => { e.preventDefault(); act(lookUp); };
$("gateConfirm").onclick = () => act(async () => {
  const { data } = await sb.auth.getSession();
  if (scanned()) localStorage.setItem(CHECK, scanned());
  await sendConfirmLink(data.session.user.email, "check");
});
addEventListener("hashchange", () => act(start));
addEventListener("DOMContentLoaded", () => act(async () => { await endIdleLogin(); await start(); }));
