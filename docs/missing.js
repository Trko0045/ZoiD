"use strict";
// The public Missing page. No login: it only reads the public list and sends "I have seen it".
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error("framed"); }

const $ = id => document.getElementById(id);
function el(tag, text, cls) { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; }
function say(text, kind = "ok") {
  const box = $("status");
  box.textContent = text || ""; box.className = kind; box.hidden = !text;
  if (text) scrollTo(0, 0);
}
async function rpc(name, values = {}) {
  const res = await fetch(ZIO_CONFIG.url + "/rest/v1/rpc/" + name, {
    method: "POST", headers: { apikey: ZIO_CONFIG.key, "Content-Type": "application/json" }, body: JSON.stringify(values)
  });
  const text = await res.text(), data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.message || res.status);
  return data;
}
function problem(e) {
  console.error(e);
  say(T(/WAIT/.test(e.message) ? "Please wait a couple of minutes before sending again."
    : /Too many requests/.test(e.message) ? "Too many requests, try again later"
      : "Something went wrong. Please try again."), "err");
}

function seenForm(a) {
  const box = el("details", "", "group"), form = el("form");
  const message = el("textarea"), contact = el("input"), send = el("button", T("Send to the owner"));
  message.required = true; message.maxLength = 500; contact.maxLength = 100;
  const label = (text, input) => { const l = el("label", T(text)); l.append(input); return l; };
  form.append(label("Where and when did you see it?", message), label("How can the owner reach you? (optional)", contact), send);
  form.onsubmit = async e => {
    e.preventDefault();
    send.disabled = true;
    try {
      await rpc("seen_missing", { p_animal: a.id, p_message: message.value.trim(), p_contact: contact.value.trim() || null });
      form.replaceWith(el("p", T("Thank you. The owner can see your message.")));
    } catch (err) { send.disabled = false; problem(err); }
  };
  box.append(el("summary", T("I have seen it")), form);
  return box;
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
  box.append(el("p", T("Missing since {date}", { date: new Date(a.since).toLocaleDateString(LANG) }), "mut"));
  if (a.phone) {
    const call = el("a", T("Call owner: ") + a.phone, "button");
    call.href = "tel:" + a.phone.replace(/[^0-9+]/g, "");
    box.append(call);
  }
  box.append(seenForm(a));
  return box;
}

// "All animals are home" only when the database answered with an empty list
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
rpc("missing_list").then(list => {
  list.sort((a, b) => (b.id === wanted) - (a.id === wanted));
  if (wanted && !list.some(a => a.id === wanted)) say(T("This animal is no longer reported missing."));
  $("allHome").hidden = !!list.length;
  showKinds(list);
}).catch(problem);
