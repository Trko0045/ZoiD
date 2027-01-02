"use strict";
// The public Missing page. No login needed. Someone logged in to the app sends with their account details.
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error("framed"); }

const $ = id => document.getElementById(id);
function el(tag, text, cls) { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; }
function say(text, kind = "ok") {
  const box = $("status");
  box.textContent = text || ""; box.className = kind; box.hidden = !text;
  if (text) scrollTo(0, 0);
}
// Logged in: the same login the app keeps. One left unused for 30 days does not count (see common.js).
const sb = supabase.createClient(ZIO_CONFIG.url, ZIO_CONFIG.key, { auth: { detectSessionInUrl: false } });
let account = null;   // { name, phone } when logged in
let mine = new Set();   // ids of the logged-in user's own animals
async function session() {
  const last = Number(localStorage.getItem("zoid_seen"));
  if (last && Date.now() - last > 30 * 864e5) return null;
  const s = (await sb.auth.getSession()).data.session;
  if (!s) return null;
  // a password alone is not a login (see common.js)
  const part = s.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  if ((JSON.parse(atob(part)).amr || []).some(e => e.method === "otp" || e.method === "magiclink")) return s;
  await sb.auth.signOut({ scope: "local" });
  return null;
}
async function loadAccount() {
  const s = await session();
  if (!s) return;
  const own = await sb.from("animals").select("id");   // the database only returns your own
  mine = new Set((own.data || []).map(a => a.id));
  const { data } = await sb.from("profiles").select("full_name, phone").eq("id", s.user.id).maybeSingle();
  if (data) account = { name: data.full_name, phone: data.phone };
}
async function rpc(name, values = {}, token) {
  const headers = { apikey: ZIO_CONFIG.key, "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(ZIO_CONFIG.url + "/rest/v1/rpc/" + name, {
    method: "POST", headers, body: JSON.stringify(values)
  });
  const text = await res.text(), data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.message || res.status);
  return data;
}
function problem(e) {
  console.error(e);
  say(T(/WAIT/.test(e.message) ? "Please wait a couple of minutes before sending again."
    : /Too many requests/.test(e.message) ? "Too many requests, try again later"
      : /CAPTCHA/.test(e.message) ? "The security check did not pass. Try again."
        : /BAD_CONTACT/.test(e.message) ? "Check your email address and phone number."
          : /NOT_MISSING/.test(e.message) ? "This animal is no longer reported missing."
            : /OWN_ANIMAL/.test(e.message) ? "This is your own animal."
          : "Something went wrong. Please try again."), "err");
}

// One button. It opens a message to the owner, like on a scanned tag, plus their number if they share it
function seenIt(a) {
  const box = el("details", "", "group contact");
  box.append(el("summary", T("I have seen it"), "button"), ...(a.phone ? phoneLinks(a.phone) : []), messageForm(a));
  return box;
}
function phoneLinks(phone) {
  const number = phone.replace(/[^0-9+]/g, "");
  const call = el("a", T("Call owner: ") + phone, "button"), text = el("a", T("Send SMS"), "button");
  call.href = "tel:" + number;
  text.href = "sms:" + number;
  return [call, text];
}
// The phone's position, or an empty object if refused or unavailable
function getPosition() {
  return new Promise(done => {
    if (!navigator.geolocation) return done({});
    navigator.geolocation.getCurrentPosition(
      p => done({ p_lat: p.coords.latitude, p_lng: p.coords.longitude, p_accuracy: p.coords.accuracy }),
      () => done({}), { enableHighAccuracy: true, timeout: 15000 });
  });
}
function messageForm(a) {
  const form = el("form"), message = el("textarea"), email = el("input"), phone = el("input");
  const sendPlace = el("input"), send = el("button", T("Send"));
  message.required = true; message.maxLength = 500;
  message.value = T("I have seen {name}.", { name: a.name });
  email.type = "email"; email.required = true; email.maxLength = 60; email.autocomplete = "email";
  phone.type = "tel"; phone.required = true; phone.maxLength = 30; phone.autocomplete = "tel";
  phone.pattern = "[0-9+\\(\\) \\-]{6,30}";
  sendPlace.type = "checkbox";
  const label = (text, input) => { const l = el("label", T(text)); l.append(input); return l; };
  const share = el("label"); share.append(sendPlace, T("Send my current location to the owner"));
  // logged in: the owner gets the account's name and phone, so there is nothing to type
  const who = account
    ? [el("p", T("The owner will see: {info}", { info: account.name + ", " + account.phone }), "mut")]
    : [label("Your email", email), label("Your phone number", phone),
      el("p", T("Your email and phone go only to this owner. They are deleted when the animal is found, at the latest after 30 days."), "mut")];
  form.append(label("Message", message), ...who, share, send);
  form.onsubmit = async e => {
    e.preventDefault();
    send.disabled = true;
    try {
      const where = sendPlace.checked ? await getPosition() : {};
      const p_captcha = await captchaToken();
      const signedIn = account && await session();
      await rpc("seen_missing", { p_animal: a.id, p_message: message.value.trim(), p_captcha, ...where,
        p_email: account ? null : email.value.trim(), p_phone: account ? null : phone.value.trim() }, signedIn?.access_token);
      form.replaceWith(el("p", T("Thank you. The owner can see your message.")));
    } catch (err) { send.disabled = false; problem(err); }
  };
  return form;
}

function card(a) {
  const box = el("article", "", "card");
  box.append(el("h3", a.name), el("p", [T(a.species), a.breed, a.sex && T(a.sex), a.colour].filter(Boolean).join(", ")));
  if (a.photo_path) {
    const img = el("img", "", "pet");
    img.src = ZIO_CONFIG.url + "/storage/v1/object/public/photos/" + a.photo_path;
    img.alt = T("Picture of ") + a.name; img.loading = "lazy";
    box.prepend(img);
  }
  if (a.message) box.append(el("p", a.message));
  box.append(el("p", T("Missing since {date}", { date: new Date(a.since).toLocaleDateString(LANG) }), "mut"),
    mine.has(a.id) ? el("p", T("This is your own report."), "mut") : seenIt(a));
  return box;
}

// ---------- categories: pick a kind of animal ----------
const KINDS = ["Dog", "Cat", "Horse", "Other"];   // the choices in the "Add an animal" form
const kindOf = a => KINDS.includes(a.species) ? a.species : "Other";
function showKinds(list) {
  const buttons = ["All", ...KINDS].map(kind => {
    const found = kind === "All" ? list : list.filter(a => kindOf(a) === kind);
    const b = el("button", T(kind) + " (" + found.length + ")", "alt");
    b.type = "button";
    b.onclick = () => {
      for (const other of buttons) other.setAttribute("aria-pressed", String(other === b));
      $("list").replaceChildren(...found.map(card));
      $("noneOfKind").hidden = !!found.length || !list.length;   // nobody missing: "all home" says it
    };
    return b;
  });
  $("kinds").replaceChildren(...buttons);
  $("kinds").hidden = !list.length;
  buttons[0].onclick();
}

// A poster's code names one animal: it goes first
const wanted = location.hash.slice(1);
// a login that can't be read just means sending as a visitor
Promise.all([rpc("missing_list"), loadAccount().catch(console.error)]).then(([list]) => {
  list.sort((a, b) => (b.id === wanted) - (a.id === wanted));
  if (wanted && !list.some(a => a.id === wanted)) say(T("This animal is no longer reported missing."));
  $("allHome").hidden = !!list.length;
  $("someMissing").hidden = !list.length;
  $("missingCount").textContent = T("Missing right now: {n}", { n: list.length });
  showKinds(list);
}).catch(problem);
