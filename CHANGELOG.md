# Changelog

## 0.67.0 (2027-01-02)
- Admins: a code from the email now opens the admin panel and tag check for x minutes (was x).
  Customers keep x minutes
- Petting: one pet a day for each animal, no matter who or which device. The owner can't pet their own
  animal. Both get a random friendly message instead, in English, Danish and Polish
- Admin panel: a late tap or slow answer can no longer open the panel on top of the code screen, and
  Cancel after the time has run out goes straight to the confirm screen
## 0.65.0 (2027-01-01)
- "New tag to sell" asks "are you sure" first. Making 10 tags at once is removed, in the panel and in
  the database, and confirming a tag returns to the list
- Scanning a tag that an admin has not confirmed says it is not active yet (it offered to add it and
  then failed)
- COMMANDS.md no longer has the command that gave a customer a tag without an admin writing it
## 0.64.0 (2027-01-01)
- Every login now needs a code from the email as well as the password, also after scanning a new tag.
  The database refuses a login made with a password alone. Everyone has to log in again
- A tag can only be confirmed after its chip ID is saved, and an unconfirmed tag can't be added to an account
- Run setup.sql again
- Chip ID on iPhone: type the serial number shown by NFC Tools when writing a tag, and it is saved to
  that tag. Under Check a tag the number can be typed to compare. Android reads the chip as before
## 0.63.0 (2027-01-01)
- Check a tag (admin panel) scans the engraved QR code live with the camera. The camera starts when the
  tab is opened and stops after a result or on leaving. Uploading a picture still works
## 0.62.0 (2027-01-01)
- Emails now hold a code instead of a link: sign-up, new password, email change and all confirmations.
  The code is typed into the page that asked, so no new tabs open
- The site no longer accepts a login from a web address
- Needs the new email templates in Supabase (see SETUP.txt). Links in older emails no longer work
## 0.61.0 (2027-01-01)
- Fixed: an account with paid time saved on a tag could be deleted as unused
- Scanning a tag or returning to an open app while logged in now counts as activity
## 0.60.0 (2027-01-01)
- Accounts are deleted automatically: unconfirmed after 3 days, free after 8 months without use, others after 365 days.
  Admins and accounts with paid time left are kept
- Leftover pictures of deleted accounts are removed when an admin opens the panel
- The scheduler's log is trimmed daily
- Privacy notice and FAQ state the new storage times (3 languages)
## 0.59.0 (2027-01-01)
Security and translation review
- Home page FAQ now says a finder can also see the address if the owner chose that, and that an animal can be hidden (3 languages)
- Polish: three confirmation texts no longer use male-only wording. Danish: one awkward sentence fixed
- Removed an outdated sentence from the "Another animal?" box
- The tag check page loads the current stylesheet again
- No change to what the database does
## 0.58.0 (2027-01-01)
- New set-admins.sql: keep your admin list in the file and run it to make the list exact
- make-admin.sql and remove-admin.sql unchanged. No change to the site or to setup.sql

## 0.57.0 (2027-01-01)
- make-admin.sql adds one admin and leaves the others. New remove-admin.sql removes one; the last admin can't be removed
- No change to the site or to setup.sql

## 0.56.0 (2027-01-01)
- Each animal card: choose whether a scan shows the animal, and whether it shows your address. A missing animal is always shown
- Admins can still turn a tag link off and on (0.55.0 had removed this)
- Admin rights need a confirmed email. make-admin.sql now sets the whole admin list and removes everyone else
- Database upgrade required. Run setup.sql, then make-admin.sql

## 0.54.0 (2027-01-01)
- Each tag can be tied to its chip's factory ID: Read the tag (making it) or Check a tag > tap the tag
- Check a tag shows whether the chip in your hand is the one that was saved
- Needs Chrome on Android. Confirming a tag without it works as before
- Database upgrade required

## 0.53.0 (2027-01-01)
- Scanning a tag's engraved QR code with a phone now opens the front page
- Admin panel > Check a tag can read the QR code from a picture and shows whether the tag is genuine
- Download the tag drawings and code list again before engraving: the QR address changed
- Admin panel forgets shown links and chip passwords when you leave the screen
- No database change

## 0.52.0 (2027-01-01)
- Each tag has its own chip password. Admins see it when writing or checking a tag; the owner sees it with the link, for 20 minutes
- Tag writing steps include setting and removing the password in NFC Tools
- Customers no longer write blank tags: "Send new link" and "Add a tag to their account" are gone. A lost tag is replaced by buying a new one
- Database upgrade required

## 0.51.0 (2027-01-01)
- New tag check page (t.html) for admins: enter or scan an engraved code, see the tag and turn its link off or on
- The engraved QR code now opens that page. Anyone else only reads that they must hold their phone to the tag
- The laser list has a column with the QR address
- No database change since 0.50.0

## 0.50.0 (2027-01-01)
- Every tag has a random code to engrave on it (ZD-XXXX-XXXX); existing tags get one too
- Admin: "Check a tag" looks up a tag by its engraved code or number
- Admin: download the codes of unsold tags as a list for the laser
- Admin: the tag writing page explains the steps and draws the tag to engrave (code, QR code or both) as a file for the laser
- Admin: "New link, same tag" replaces a copied or misused link on the same physical tag
- Security: a turned-off tag can no longer be claimed by someone holding its link
- Database upgrade required

## 0.49.0 (2027-01-01)
- Admin: resend the current tag link to its owner, who gets the setup steps again for 20 minutes
- Admin: turn a tag link off and on again
- Admin: the tag link actions are gathered under "Tag link"; "Send tag setup" is now "Send new link"
- Database upgrade required

## 0.48.0 (2026-12-31)
- Pictures: stored in a folder with a random name, so picture links no longer contain the account ID. Existing pictures move when their owner next logs in
- New privacy notice (privacy.html) in English, Danish and Polish, linked from the front page, sign-up, contact form and Missing page
- Database upgrade required. Fill in your name, email and email service in docs/privacy.js

## 0.47.0 (2026-12-31)
- Security check: pages may only load the exact library versions they use
- A picture path may not contain ".."
- New private checklist: 2-database-private/SECURITY.md
- Database upgrade required

## 0.46.0 (2026-12-31)
- Home page posts: three to a page with Previous and Next buttons, instead of adding older posts underneath
- No database change

## 0.45.0 (2026-12-31)
- Posts: optional date after which a post is deleted automatically; its picture is removed the next time an admin opens "From ZoiD"
- Polish: missing-animal texts, the poster heading and the finder messages no longer assume a male animal or person
- Danish: "Subscribed" in the admin panel now reads "Med abonnement"
- Admin panel: the "link must start with https" message now shows as an error
- Database upgrade required

## 0.44.0 (2026-12-31)
- "From ZoiD": admins can write posts in the admin panel, with a picture, a link button and web addresses in the text
- Posts can be changed, hidden, shown again or deleted; a post can be for all languages or one
- Home page: the posts show in their own section, which stays hidden while there are none
- Database upgrade required (new posts table and picture bucket)

## 0.43.0 (2026-12-31)
- Home page: a box above the questions shows how many animals are missing, or that all are home; it opens the Missing page
- No database change

## 0.42.0 (2026-12-31)
- You can no longer send a message to yourself: not from the Missing page, and not from your own tag (checked by the database)
- Database upgrade required

## 0.41.0 (2026-12-31)
- Security: internal database functions (including the captcha check) can no longer be called by logged-in users
- Missing page: a clear message if the animal was found while you were writing
- Home page: news and a question about writing to owners without an account; setup notes brought up to date
- One account per phone number, checked by the database (one per email was already the case)
- Missing page: a logged-in sender shows the owner name and phone only; the email is shown only when typed by someone without an account
- Danish and Polish: wording fixes (several Polish missing-animal texts no longer assume a male animal or owner)
- Requests tab: the note now says messages are also removed when the animal is found
- Database upgrade required

## 0.39.0 (2026-12-31)
- Reporting missing goes back to the animal card; the poster only opens from the card's "Missing poster" button
- No database change

## 0.38.0 (2026-12-31)
- "Report missing" is one button on the animal card; it opens a form that first asks if you have looked everywhere
- No database change

## 0.37.0 (2026-12-31)
- Marking an animal as found deletes the messages and scans from that missing report (two taps)
- Database upgrade required

## 0.36.0 (2026-12-31)
- Missing page: logged-in users send with their account details, no typing (one message a minute per account)
- A missing animal's card only offers "Mark as found" and the poster
- "Still missing?" with "Extend missing report" now shows on the animal's card
- Database upgrade required

## 0.35.0 (2026-12-31)
- Missing page: a sad cat with a count while animals are missing
- Small code tidy-up in missing.js
- No database change

## 0.34.0 (2026-12-31)
- Missing page: a message needs the finder's email and phone number (no account is made; deleted with the message after 30 days)
- Missing page: security check (hCaptcha), verified by the database
- Database upgrade required, then save the hCaptcha secret in Supabase Vault (see SETUP.txt)

## 0.33.0 (2026-12-31)
- Missing page: visitors can write to the owner in the app, as on a scanned tag (message, phone or email, location), also when the number is shown
- Database upgrade required

## 0.32.0 (2026-12-31)
- Missing page: one "I have seen it" button; it shows the owner's number if they share it, otherwise a message through the app
- No database changes since 0.27.0

## 0.31.0 (2026-12-31)
- Missing page: one "Contact owner" button opens the owner's number (call or SMS, if they share it) and one message box
- No database changes since 0.27.0

## 0.30.0 (2026-12-31)
- Missing page: visitors can pick a category (dogs, cats, horses, other), each with a count
- No database changes since 0.27.0

## 0.29.0 (2026-12-31)
- Missing poster: a QR code with the paw replaces the written link, and the ZoiD logo is at the foot
- Scanning the code opens the Missing page with that animal first
- New file docs/qrcode.js (QR generator by Kazuhiko Arase, MIT licence)
- No database changes since 0.27.0

## 0.28.0 (2026-12-31)
- Reporting missing shows the saved picture that will be used, or asks for one if the card has none
- No database changes since 0.27.0

## 0.27.0 (2026-12-31)
- New public Missing animals page, linked at the top of the front page, with "I have seen it"
- A missing report lasts 30 days; the app asks after 25 days; the animal card is never deleted
- Printable missing poster from the animal card
- Two birds on the front page that fly while you scroll and sit on the boxes when you stop
- Database upgrade required

## 0.26.0 (2026-12-31)
- Admin panel: in the last 2 minutes a button lets you confirm by email again for 10 more minutes
- No database changes since 0.24.0

## 0.25.0 (2026-12-31)
- A login not used for 30 days is ended
- Admin panel: a countdown at the bottom shows when it closes, and it closes itself at zero
- No database changes since 0.24.0

## 0.24.0 (2026-12-31)
- Pictures: one per animal card (the database refuses more); unused leftovers are removed on the next upload
- Optional hCaptcha bot check on log in, sign up, forgot password and email confirmation
- Database upgrade required

## 0.23.0 (2026-12-30)
- A new tag goes to an animal without one first; new cards open once every animal has a tag
- Details left empty (breed, sex, birth date, colour, chip number) can be added once
- Roadmap: custom tags, and themed or animated animal cards for subscribers
- Database upgrade required

## 0.22.0 (2026-12-30)
- A shown tag link must be confirmed within 20 minutes, with a countdown on the setup screen
- An unconfirmed link is then deleted; a bought tag stays on the account with a new link
- Database upgrade required

## 0.21.0 (2026-12-30)
- Tag setup: the link and the write buttons appear only after accepting that it can be done once
- No database changes since 0.20.0

## 0.20.0 (2026-12-30)
- A card without a ZoiD tag now asks for one, and no longer says that a tag has expired
- Subscriptions, payments and new tag links only work on a card that has a tag (checked by the database)
- One-off script for customers who never got a physical tag (remove-unsent-tags.sql)
- Database upgrade required

## 0.19.0 (2026-12-30)
- Writing a tag with an iPhone: step-by-step instructions for the NFC Tools app, for customers and admins
- Home page matches the current tag, animal card and subscription flow, with a new FAQ and news entry
- Settings > Plan explains the free card and the prices
- README, setup guide and database commands brought up to date
- Small code and style clean-up
- No database changes since 0.18.0

## 0.18.0 (2026-12-30)
- The first animal is free; each further animal needs a new ZoiD tag
- Tags belong to accounts: scan a tag to add it, or an admin adds one to the account
- Subscribe button on each animal card sends a request to the admin panel
- Admin panel: subscription requests, and add or take back a customer's tag
- Removed the unlimited "paid" account setting
- Database upgrade required

## 0.17.0 (2026-12-30)
- Admin panel simplified: customers with their animals underneath, one search box on every tab
- Search by name, email, phone, animal, chip number or tag number
- A customer's tag is changed only by sending a tag setup to their animal card
- Admins can no longer see or rewrite customers' tag links
- Writing tags is only for blank tags to sell
- Database upgrade required

## 0.16.0 (2026-12-30)
- Admin panel: new "Customer animals" view to record payments on an animal and send it a tag setup
- Customers with a paid animal can write their own tag from the animal card, once; old tags can be reused
- Clearer instructions on the animal card for linking a bought tag
- Database upgrade required

## 0.15.0 (2026-12-30)
- New admin panel: customers' subscriptions, search and filters, record payments, answer problem reports
- Tag programming page opens by itself when a new link is ready; a tag must be checked and confirmed
- Replace a lost or broken tag: write the same link again, or make a new link (the old one stops on confirm)
- Customers can report a problem from Settings and read the answer there
- Activating a tag now asks "are you sure" and shows the tag number
- Clean-up: shared code and one stylesheet; unused files, styles and translations removed
- Database: one setup.sql for new and existing projects, plus COMMANDS.md
- Database upgrade required
- Delete docs/confirmed.html and docs/confirmed.js from the repo (no longer used)

Versions below are dated 2026-12-29.

## 0.14.1
- Code check: small clean-ups, no change in how the app works
- Corrected the text about locked animal details (tags are reactivated, not replaced)
- Added set-paid.sql to record a payment by hand
- Updated the removal script for all current database parts
- Tag sticker: text moved clear of the edge
- No database upgrade needed

## 0.14.0
- ZoiD tags with a subscription: scan a new tag to activate it for an animal
- After a subscription ends: 1 month as normal, 2 months look-up only (missing animals still alert), then the tag expires
- Shop admin in Settings: create and write tags, record payments by hand
- Owners can no longer copy their own tag link
- Tags written before this version keep working for 1 month, then end like any subscription
- Database upgrade required

## 0.13.0
- New home page: news, how it works, animal care tips, roadmap and FAQ, in English, Danish and Polish
- Animals play along as you scroll; the paw in the logo wiggles
- The site address and the logo now open the home page, with Log in or My profile
- Tag links and email links still open the app directly
- No database changes

## 0.12.2
- Full project package: public repo, database files, brand kit and an updated setup guide
- No changes to the app or database

## 0.12.1
- Added ROADMAP.md; subscriptions are postponed
- No changes to the app or database

## 0.12.0
- Translated the last English texts in Danish and Polish: default country, language menu label, map buttons
- An app left in the background no longer checks for requests; it checks again on return (saves data)
- The pet button can be tried again if sending fails
- Small code tidy-up
- No database changes

## 0.11.0
- Finders can pet an animal; owners see the count
- "Contact the owner" is now a button that opens the form
- Every tag scan alerts the owner in the app
- Cooldowns per device against spam
- Scans are removed after 24 hours, messages and sightings after 30 days
- Smaller pictures to save storage
- Database upgrade required

## 0.10.0
- Email links now return to the app itself (fixes "page not found")
- Forgot password asks for a new password before anything else
- Clear "Check your email" screen and message boxes
- Error messages translated to Danish and Polish
- Free plan is now 1 animal (database upgrade required)
- Email texts in English, Danish and Polish

## 0.9.0
- App-style layout with Animals, Requests and Settings tabs
- Delete your own account and data, after confirming by email
- Deleting an animal, changing email or password also need email confirmation
- Free plan limited to 2 animals
- "Forgot password?" sends a login link
- Security hardening: content security policy, pinned and verified libraries, no text from links shown on screen, frame blocking
- Database upgrade required

## 0.8.1
- Phones now load the newest version of the site files instead of an old saved copy
- Clearer message when the email sending limit is reached

## 0.8.0
- The site logo now matches the ZoiD brand files and looks the same on every device

## 0.7.0
- New logo with a paw print dotting the i
- Paw print browser tab icon

## 0.6.2
- Tapping the ZoiD logo goes to your profile, or to the login page if you are not logged in

## 0.6.1
- Fixed "Cannot coerce the result to a single JSON object" for accounts without a profile: the site now logs them out and explains

## 0.6.0
- Repository layout: website in `docs/`, README, license and changelog outside it
- Database reset script (kept outside the public repo)

## 0.5.0
- "Email confirmed" page in English, Danish and Polish

## 0.4.0
- Languages: English, Danish and Polish

## 0.3.0
- Email verification support and a "Change email" option

## 0.2.0
- Renamed from ZIO to ZoiD

## 0.1.0
- Owner accounts and animal profiles with pictures
- Identity details locked after creation
- NFC tag links that open a profile
- Missing-animal alerts, contact requests and map
- Vet database placeholder (locked)
