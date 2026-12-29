# Changelog

All dates are 2026-12-29.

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
