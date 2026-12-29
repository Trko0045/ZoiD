"use strict";
const TEXT = {
  en: { ok: "Email confirmed", okText: "Thank you. You can now log in.", half: "One link confirmed", halfText: "Now press the link sent to your other email address.", bad: "The link did not work", badText: "It may have expired or already been used. Try logging in, or ask for a new link.", go: "Go to ZoiD" },
  da: { ok: "E-mail bekræftet", okText: "Tak. Du kan nu logge ind.", half: "Et link er bekræftet", halfText: "Tryk nu på linket, der er sendt til din anden e-mail.", bad: "Linket virkede ikke", badText: "Det kan være udløbet eller allerede brugt. Prøv at logge ind, eller bed om et nyt link.", go: "Gå til ZoiD" },
  pl: { ok: "E-mail potwierdzony", okText: "Dziękujemy. Możesz się teraz zalogować.", half: "Potwierdzono jeden link", halfText: "Teraz kliknij link wysłany na drugi adres e-mail.", bad: "Link nie zadziałał", badText: "Mógł wygasnąć lub został już użyty. Spróbuj się zalogować albo poproś o nowy link.", go: "Przejdź do ZoiD" }
};
let lang = "";
try { lang = localStorage.getItem("zoidLang"); } catch (e) {}
if (!TEXT[lang]) lang = ["da", "pl"].find(l => navigator.language.startsWith(l)) || "en";
const got = new URLSearchParams(location.hash.slice(1) || location.search);
const state = got.get("error") || got.get("error_description") ? "bad"
  : got.get("message") ? "half" : "ok";
document.documentElement.lang = lang;
document.getElementById("title").textContent = TEXT[lang][state];
document.getElementById("text").textContent = TEXT[lang][state + "Text"];
document.getElementById("go").textContent = TEXT[lang].go;
// remove the login tokens from the address bar and history
history.replaceState(null, "", location.pathname);
