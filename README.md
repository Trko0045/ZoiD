<img width="2286" height="1280" alt="zoid-logo-tagline" src="https://github.com/user-attachments/assets/60d39903-140b-447b-93b8-30515bb5c305" />

# ZoiD

Universal animal ID: a concept demo.

- Tap an animal's NFC tag to open its profile
- Owner accounts with verified email, one per email and phone number
- Emails hold a code, not a link: it is typed into the page that asked for it
- Every login needs the password and a code from the email
- ZoiD tags that go on the buyer's account and are linked to an animal
- One free animal card; each further one needs a tag, once every existing card has one
- Details left empty can be added later; saved details stay locked
- Subscribe button that sends a request to the admin panel, once the card has a tag
- Report an animal missing and see where its tag was scanned
- The home page shows how many animals are missing right now
- A public Missing animals page with a counter, messages to owners with or without an account (deleted when the animal is found), categories by type of animal (30 days per report, renewable) and a printable poster with a QR code
- Admins can resend, replace or turn off a tag link
- Owners choose what a scan shows: the animal, phone number, address
- Tag chips are password-protected against rewriting
- Tags can be tied to the chip's factory ID (read on Android, typed on iPhone), to tell copies apart
- Each tag has an engraved code; its QR code opens the front page, and the admin panel can scan it live or from a picture to check the tag
- A privacy notice in three languages (fill in your details in docs/privacy.js)
- Problem reports from customers, answered in an admin panel
- Unused accounts are deleted automatically (unconfirmed 3 days, free 8 months, others 365 days)
- "From ZoiD" posts on the home page, written, hidden or deleted in the admin panel, with an optional automatic delete date
- Admin panel for customers, subscription requests and ready-made tags
- One-time tag setup, so customers can write their own NFC tag; the link is shown after they accept the one-time rule and lasts 20 minutes until confirmed
- English, Danish and Polish

## Which phones work
- **Scanning a tag:** iPhone XS or newer, and Android phones with NFC switched on. No app needed.
- **Writing a tag:** Chrome on Android writes from the page. On an iPhone, copy the link into the free NFC Tools app; web browsers on iPhone can't write NFC.

**Live demo:** https://trko0045.github.io/ZoiD/

This is a test version. Please use made-up personal details.

Accounts are free with 1 animal. Each further animal needs its own ZoiD tag (50 kr). Subscriptions (120 kr a year) are requested in the app and switched on by hand for now.
After a subscription ends a tag works as normal for 1 month, is look-up only for 2 more, then expires.
Major account changes are confirmed by email.

`docs/qrcode.js` is the QR generator by Kazuhiko Arase, under the MIT licence in its header.
`docs/jsqr.js` is the QR reader jsQR, under the Apache License 2.0 (`docs/jsqr-LICENSE.txt`).

© 2026. All rights reserved. See [LICENSE](LICENSE) and [CHANGELOG](CHANGELOG.md).

Planned work: see [ROADMAP.md](ROADMAP.md).

Home page news: edit the NEWS list in [docs/home-text.js](docs/home-text.js).
