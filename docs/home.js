"use strict";
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error("framed"); }
// Old tag or email links that land here are passed on to the app
if (/^#(t=|access_token|error)/.test(location.hash)) location.replace("./" + location.search + location.hash);

const $ = id => document.getElementById(id);
const LANGS = ["en", "da", "pl"];
let lang = "", loggedIn = false;
try {
  lang = localStorage.getItem("zoidLang") || "";
  // only decides the button text; the app itself checks the login
  loggedIn = Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k));
} catch {}
if (!LANGS.includes(lang)) lang = ["da", "pl"].find(l => navigator.language.startsWith(l)) || "en";
const n = LANGS.indexOf(lang);

document.documentElement.lang = lang;
for (const e of document.querySelectorAll("[data-t]")) e.textContent = HOME[e.dataset.t][n];
for (const item of NEWS) {
  const card = document.createElement("article"), h = document.createElement("h3"), p = document.createElement("p");
  card.className = "card"; h.textContent = item.title[n]; p.textContent = item.text[n];
  card.append(h, p); $("news").append(card);
}
$("account").textContent = HOME[loggedIn ? "profile" : "login"][n];
$("signup").hidden = loggedIn;
$("lang").value = lang;
$("lang").setAttribute("aria-label", HOME.language[n]);
$("lang").onchange = () => {
  try { localStorage.setItem("zoidLang", $("lang").value); } catch {}
  location.reload();
};

// ---------- how many animals are missing; the box opens the Missing page ----------
async function ask(name) {   // public lists from the database
  const res = await fetch(ZIO_CONFIG.url + "/rest/v1/rpc/" + name, {
    method: "POST", headers: { apikey: ZIO_CONFIG.key, "Content-Type": "application/json" }, body: "{}"
  });
  if (!res.ok) throw new Error(res.status);
  return res.json();
}
async function showMissing() {
  const count = (await ask("missing_list")).length;
  $("lostHome").hidden = count > 0;
  $("lostSome").hidden = !count;
  $("lostCount").textContent = HOME.missingNow[n].replace("{n}", count);
  $("lost").hidden = false;
}
showMissing().catch(console.error);   // no answer: the box stays hidden

// ---------- "From ZoiD" posts written in the admin panel; hidden while there are none ----------
// Text is only ever added as text; web addresses in it become links.
function paragraph(text) {
  const p = document.createElement("p");
  text.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)])/).forEach((part, i) => p.append(i % 2 ? link(part, part) : part));
  return p;
}
function link(url, text, cls) {
  const a = document.createElement("a");
  a.href = url; a.textContent = text; a.target = "_blank"; a.rel = "noopener noreferrer";
  if (cls) a.className = cls;
  return a;
}
function postCard(post) {
  const card = document.createElement("article"), title = document.createElement("h3"), date = document.createElement("p");
  card.className = "card post";
  if (post.picture) {
    const img = document.createElement("img");
    img.src = ZIO_CONFIG.url + "/storage/v1/object/public/posts/" + encodeURIComponent(post.picture);
    img.alt = ""; img.loading = "lazy";
    card.append(img);
  }
  title.textContent = post.title;
  date.className = "mut"; date.textContent = new Date(post.created_at).toLocaleDateString(lang);
  card.append(title, date, ...post.body.split(/\n\s*\n/).filter(Boolean).map(paragraph));
  if (post.link_url?.startsWith("https://")) card.append(link(post.link_url, post.link_text || HOME.readMore[n], "button"));
  return card;
}
async function showPosts() {
  const posts = (await ask("post_list")).filter(p => !p.lang || p.lang === lang);
  if (!posts.length) return;
  // three posts to a page; a page replaces the one before it
  const pages = Math.ceil(posts.length / 3);
  let page = 0;
  const draw = () => {
    $("posts").replaceChildren(...posts.slice(page * 3, page * 3 + 3).map(postCard));
    $("pageNo").textContent = page + 1 + " / " + pages;
    $("prev").disabled = !page;
    $("next").disabled = page === pages - 1;
  };
  const turn = step => { page += step; draw(); $("from").scrollIntoView(); };
  $("prev").onclick = () => turn(-1);
  $("next").onclick = () => turn(1);
  $("pager").hidden = pages < 2;
  draw();
  $("from").hidden = $("fromLink").hidden = false;
}
showPosts().catch(console.error);

// ---------- animals that play as you scroll, and the wiggling paw ----------
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const paw = $("paw");
let lastY = scrollY, away = false, facing = 1, waiting = false;

function wiggle() {
  if (calm) return;
  paw.classList.remove("wiggle");
  paw.getBoundingClientRect();   // restarts the animation
  paw.classList.add("wiggle");
}

function place(id, x, y, flip, turn = 0) {
  $(id).style.transform = `translate(${x}px, ${-y}px) scaleX(${flip}) rotate(${turn}deg)`;
}

function play() {
  waiting = false;
  const y = scrollY;
  if (y > 200) away = true;
  else if (away && y < 10) { away = false; wiggle(); }
  if (y !== lastY) facing = y > lastY ? 1 : -1;
  lastY = y;
  const done = calm ? 0.3 : Math.min(1, y / Math.max(1, document.documentElement.scrollHeight - innerHeight));
  const step = calm ? 0 : y / 45;
  const room = innerWidth - 90;
  const hop = (speed, height) => Math.abs(Math.sin(step * speed)) * height;
  const dog = room * (0.12 + done * 0.66);
  place("dog", dog, hop(1, 14), facing);
  place("ball", Math.max(0, Math.min(innerWidth - 26, dog + (facing > 0 ? 92 : -30))), hop(1.3, 34), 1, y % 360);
  place("cat", Math.max(0, dog - 95), hop(0.8, 24), 1);
  place("rabbit", room * (1 - done), hop(1.6, 30), -facing);
}

// ---------- two birds: they fly while the page moves and sit on the boxes when it stops ----------
const birds = [$("bird1"), $("bird2")].map((node, i) => ({ node, i, x: innerWidth * (0.2 + i * 0.5), y: 160 + i * 60, face: 1 }));
let scrolling = false, stillTimer = 0, flying = false;

// The boxes that are on screen right now, clear of the menu and the meadow
function perches() {
  const top = document.querySelector("header").offsetHeight + 40, bottom = innerHeight - 130;
  return [...document.querySelectorAll(".card")].map(c => c.getBoundingClientRect())
    .filter(r => r.width && r.top > top && r.top < bottom);
}
function choosePerches() {
  const boxes = perches();
  for (const b of birds) {
    const r = boxes[b.i % Math.max(1, boxes.length)];
    // no box in view: sit on the grass
    b.tx = r ? r.left + r.width * (b.i ? 0.72 : 0.18) : innerWidth * (b.i ? 0.65 : 0.25);
    b.ty = r ? r.top - 30 : innerHeight - 52;
  }
}
function fly(time) {
  let busy = false;
  for (const b of birds) {
    if (scrolling) {   // loop around the screen
      const t = time / 700 + b.i * 3;
      b.tx = (innerWidth - 40) * (0.5 + 0.44 * Math.sin(t * 0.8));
      b.ty = innerHeight * (0.42 + 0.22 * Math.sin(t * 1.7 + b.i));
    }
    const dx = b.tx - b.x, dy = b.ty - b.y, away = Math.hypot(dx, dy);
    const sitting = !scrolling && away < 1.5;
    if (sitting) { b.x = b.tx; b.y = b.ty; b.face = b.i ? -1 : 1; }   // they face each other
    else {
      b.x += dx * 0.07; b.y += dy * 0.07;
      if (Math.abs(dx) > 2) b.face = dx > 0 ? 1 : -1;
      busy = true;
    }
    b.node.classList.toggle("sit", sitting);
    b.node.style.transform = `translate(${b.x}px, ${b.y}px) scaleX(${b.face})`;
  }
  flying = busy;
  if (busy) requestAnimationFrame(fly);   // nothing runs while they sit
}
function takeOff() { if (!flying) { flying = true; requestAnimationFrame(fly); } }
function settle() {
  scrolling = false;
  choosePerches();
  if (calm) for (const b of birds) { b.x = b.tx; b.y = b.ty; }   // no flying if motion is turned down
  takeOff();
}
function moved() {
  clearTimeout(stillTimer);
  stillTimer = setTimeout(settle, 450);
  if (calm) return;
  scrolling = true;
  takeOff();
}
addEventListener("scroll", moved, { passive: true });
addEventListener("resize", settle);
document.addEventListener("toggle", settle, true);   // an opened answer moves the boxes
settle();

addEventListener("scroll", () => { if (!waiting) { waiting = true; requestAnimationFrame(play); } }, { passive: true });
addEventListener("resize", play);
play();
wiggle();
