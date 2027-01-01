"use strict";
// The privacy notice in three languages.
if (window.top !== window.self) { document.documentElement.replaceChildren(); throw new Error("framed"); }

// FILL THESE IN before you invite anyone
const WHO = { name: "[YOUR NAME]", email: "[YOUR EMAIL]", mail: "[YOUR EMAIL SERVICE]" };
const UPDATED = "2027-01-01";

const TITLE = ["Privacy notice", "Privatlivspolitik", "Polityka prywatności"];
const BACK = ["Back to the front page", "Tilbage til forsiden", "Wróć na stronę główną"];
const CHANGED = ["Last updated {date}", "Senest opdateret {date}", "Ostatnia aktualizacja {date}"];
const NOTICE = [
  [["Who is responsible", "Hvem er ansvarlig", "Kto odpowiada"], [
    ["ZoiD is run by {name}. Write to {email} about anything to do with your personal data.", "ZoiD drives af {name}. Skriv til {email} om alt, der handler om dine personoplysninger.", "ZoiD prowadzi {name}. W sprawach danych osobowych napisz na {email}."]]],
  [["What we store", "Hvad vi gemmer", "Jakie dane przechowujemy"], [
    ["Your account: name, email, phone, address, postcode, city, country and, if you add it, an emergency phone.", "Din konto: navn, e-mail, telefon, adresse, postnummer, by, land og, hvis du tilføjer det, et nødnummer.", "Konto: imię i nazwisko, e-mail, telefon, adres, kod pocztowy, miasto, kraj oraz, jeśli podasz, telefon alarmowy."],
    ["Your animals: name, species, breed, sex, birth date, colour, chip number, picture and notes.", "Dine dyr: navn, art, race, køn, fødselsdato, farve, chipnummer, billede og noter.", "Zwierzęta: imię, gatunek, rasa, płeć, data urodzenia, umaszczenie, numer chipa, zdjęcie i uwagi."],
    ["Messages from finders: the message, their email or phone, and their location if they choose to send it.", "Beskeder fra findere: beskeden, deres e-mail eller telefon og deres placering, hvis de vælger at sende den.", "Wiadomości od znalazców: treść, e-mail lub telefon oraz lokalizacja, jeśli zdecydują się ją wysłać."],
    ["Tag scans and pets, problem reports and subscription requests.", "Scanninger af tags og klap, problemmeldinger og abonnementsanmodninger.", "Skany tagów i głaskania, zgłoszenia problemów i prośby o subskrypcję."],
    ["To stop misuse: a scrambled form of your network address for a short time, and a security check by hCaptcha.", "For at forhindre misbrug: en forvansket udgave af din netværksadresse i kort tid og et sikkerhedstjek fra hCaptcha.", "Przeciw nadużyciom: przez krótki czas zaszyfrowana postać adresu sieciowego oraz weryfikacja hCaptcha."]]],
  [["Why we use it", "Hvorfor vi bruger det", "Po co ich używamy"], [
    ["To run your account, your tags and your subscription, which is our agreement with you.", "For at drive din konto, dine tags og dit abonnement, som er vores aftale med dig.", "Aby obsługiwać konto, tagi i subskrypcję, czyli realizować umowę z Tobą."],
    ["To help lost animals get home and to keep the service safe, which is our legitimate interest.", "For at hjælpe bortløbne dyr hjem og holde tjenesten sikker, hvilket er vores legitime interesse.", "Aby pomagać zaginionym zwierzętom wrócić do domu i dbać o bezpieczeństwo usługi (nasz uzasadniony interes)."],
    ["A location is only sent with your consent.", "En placering sendes kun med dit samtykke.", "Lokalizacja jest wysyłana tylko za zgodą."]]],
  [["Who can see it", "Hvem kan se det", "Kto to widzi"], [
    ["Someone who scans a tag sees the animal's details, picture and notes, and your phone number and address only if you chose to show them. You can also hide an animal from scans, unless it is reported missing.", "Den, der scanner et tag, ser dyrets oplysninger, billede og noter, og kun dit telefonnummer og din adresse, hvis du har valgt at vise dem. Du kan også skjule et dyr ved scanning, medmindre det er meldt savnet.", "Osoba skanująca tag widzi dane zwierzęcia, zdjęcie i uwagi, a Twój numer telefonu i adres tylko, jeśli zdecydujesz się je pokazać. Możesz też ukryć zwierzę przy skanowaniu, o ile nie jest zgłoszone jako zaginione."],
    ["When you report an animal missing, its name, description, picture and your message are public on the internet, with your phone number if you choose.", "Når du melder et dyr savnet, bliver navn, beskrivelse, billede og din besked offentlige på internettet, med dit telefonnummer, hvis du vælger det.", "Po zgłoszeniu zaginięcia imię, opis, zdjęcie i Twoja wiadomość są publiczne w internecie, także numer telefonu, jeśli tak wybierzesz."],
    ["Anyone who has the link to a picture can open it.", "Alle, der har linket til et billede, kan åbne det.", "Każdy, kto ma link do zdjęcia, może je otworzyć."],
    ["The owner sees messages sent about their animal. ZoiD administrators see account and animal details to handle tags, subscriptions and support. We do not sell your data.", "Ejeren ser beskeder om sit dyr. ZoiD-administratorer ser konto- og dyreoplysninger for at håndtere tags, abonnementer og support. Vi sælger ikke dine data.", "Właściciel widzi wiadomości o swoim zwierzęciu. Administratorzy ZoiD widzą dane kont i zwierząt, aby obsługiwać tagi, subskrypcje i pomoc. Nie sprzedajemy danych."]]],
  [["Companies that help us", "Virksomheder, der hjælper os", "Firmy, które nam pomagają"], [
    ["Supabase (database, login and pictures), GitHub (hosts the website), hCaptcha (security check), jsDelivr (program files), OpenStreetMap (maps) and {mail} (account emails).", "Supabase (database, login og billeder), GitHub (hoster hjemmesiden), hCaptcha (sikkerhedstjek), jsDelivr (programfiler), OpenStreetMap (kort) og {mail} (e-mails om kontoen).", "Supabase (baza danych, logowanie i zdjęcia), GitHub (hosting strony), hCaptcha (weryfikacja), jsDelivr (pliki programu), OpenStreetMap (mapy) oraz {mail} (e-maile dotyczące konta)."],
    ["They receive what they need for their task, such as your network address. Some of them may process data outside the EU.", "De modtager det, de skal bruge til deres opgave, for eksempel din netværksadresse. Nogle af dem kan behandle data uden for EU.", "Otrzymują to, czego potrzebują do swojego zadania, np. adres sieciowy. Niektóre z nich mogą przetwarzać dane poza UE."]]],
  [["How long we keep it", "Hvor længe vi gemmer det", "Jak długo przechowujemy dane"], [
    ["Ordinary tag scans: 24 hours. Messages and missing-animal sightings: 30 days, or until the animal is marked as found. Solved problem reports: 90 days. A missing report: 30 days unless you extend it.", "Almindelige scanninger: 24 timer. Beskeder og observationer af savnede dyr: 30 dage, eller indtil dyret markeres som fundet. Løste problemmeldinger: 90 dage. En efterlysning: 30 dage, medmindre du forlænger den.", "Zwykłe skany: 24 godziny. Wiadomości i zgłoszenia o zaginionych: 30 dni lub do oznaczenia zwierzęcia jako odnalezionego. Rozwiązane zgłoszenia problemów: 90 dni. Zgłoszenie zaginięcia: 30 dni, chyba że je przedłużysz."],
    ["Your account and animals: until you delete them, or automatically if unused. An unconfirmed account is deleted after 3 days, a free account after 8 months without use, other accounts after 365 days without use. Accounts with paid time left are kept. You can delete your account and its pictures in Settings.", "Din konto og dine dyr: indtil du sletter dem, eller automatisk hvis de ikke bruges. En ubekræftet konto slettes efter 3 dage, en gratis konto efter 8 måneder uden brug og andre konti efter 365 dage uden brug. Konti med betalt tid tilbage beholdes. Du kan slette din konto og dens billeder under Indstillinger.", "Konto i zwierzęta: dopóki ich nie usuniesz albo automatycznie, gdy nie są używane. Niepotwierdzone konto usuwamy po 3 dniach, darmowe po 8 miesiącach bez użycia, pozostałe po 365 dniach bez użycia. Konta z opłaconym okresem zostają. Konto wraz ze zdjęciami usuniesz w Ustawieniach."]]],
  [["Stored in your browser", "Gemt i din browser", "Co zapisuje przeglądarka"], [
    ["Your login, your language choice and, while a code from an email is awaited, your email address for up to an hour. We use no advertising or tracking. The hCaptcha security check may set its own cookies.", "Dit login, dit sprogvalg og, mens der ventes på en kode fra en e-mail, din e-mailadresse i op til en time. Vi bruger ingen reklamer eller sporing. Sikkerhedstjekket fra hCaptcha kan sætte sine egne cookies.", "Dane logowania, wybór języka oraz, podczas oczekiwania na kod z e-maila, Twój adres e-mail przez maksymalnie godzinę. Nie używamy reklam ani śledzenia. Weryfikacja hCaptcha może zapisywać własne pliki cookie."]]],
  [["Your rights", "Dine rettigheder", "Twoje prawa"], [
    ["You can ask to see, correct, delete, limit or receive a copy of your data, object to our use of it, and withdraw a consent. Details that are locked in the app we correct for you.", "Du kan bede om at se, rette, slette, begrænse eller få en kopi af dine data, gøre indsigelse mod vores brug af dem og trække et samtykke tilbage. Oplysninger, der er låst i appen, retter vi for dig.", "Możesz żądać wglądu, poprawienia, usunięcia, ograniczenia lub kopii danych, sprzeciwić się ich użyciu i wycofać zgodę. Dane zablokowane w aplikacji poprawimy za Ciebie."],
    ["You can complain to the Danish Data Protection Agency (datatilsynet.dk) or the authority in your own country.", "Du kan klage til Datatilsynet (datatilsynet.dk) eller til myndigheden i dit eget land.", "Możesz złożyć skargę do duńskiego urzędu ochrony danych (datatilsynet.dk) lub do urzędu w swoim kraju (w Polsce: UODO)."]]]
];

const LANGS = ["en", "da", "pl"];
let lang = "";
try { lang = localStorage.getItem("zoidLang") || ""; } catch {}
if (!LANGS.includes(lang)) lang = ["da", "pl"].find(l => navigator.language.startsWith(l)) || "en";
const n = LANGS.indexOf(lang);

const $ = id => document.getElementById(id);
function add(tag, text, cls) {
  const node = document.createElement(tag);
  node.textContent = text.replace(/\{(\w+)\}/g, (all, key) => WHO[key] ?? all);
  if (cls) node.className = cls;
  $("privacy").append(node);
}
document.documentElement.lang = lang;
document.title = "ZoiD: " + TITLE[n];
add("h2", TITLE[n]);
add("p", CHANGED[n].replace("{date}", new Date(UPDATED).toLocaleDateString(lang)), "mut");
for (const [heading, paragraphs] of NOTICE) {
  add("h3", heading[n]);
  for (const p of paragraphs) add("p", p[n]);
}
$("back").textContent = BACK[n];
$("lang").value = lang;
$("lang").onchange = () => {
  try { localStorage.setItem("zoidLang", $("lang").value); } catch {}
  location.reload();
};
