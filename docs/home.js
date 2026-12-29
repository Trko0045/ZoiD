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
  place("bird", (room * done * 2.3) % Math.max(1, room), 58 + Math.sin(step * 2) * 9, facing);
}

addEventListener("scroll", () => { if (!waiting) { waiting = true; requestAnimationFrame(play); } }, { passive: true });
addEventListener("resize", play);
play();
wiggle();
