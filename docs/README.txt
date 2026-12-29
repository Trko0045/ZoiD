ZoiD test site: setup (Supabase + Netlify, both free)

1. DATABASE
   a. supabase.com > New project (a NEW one, not your other project). Pick an EU region.
   b. SQL Editor > New query > paste all of schema.sql > Run (once).
   c. Authentication > Sign In / Providers > Email > turn OFF "Confirm email".
      (The built-in mail sender only reaches your own team. For test only.)

2. CONNECT
   Open config.js and paste your Project URL and PUBLISHABLE key.
   Never paste the secret / service_role key.

3. PUT IT ONLINE
   Drag this whole folder onto https://app.netlify.com/drop
   Sign up / claim the site, otherwise it is deleted after about an hour.
   Netlify gives you an https:// address. That is your ZoiD site.

4. TEST
   a. Create an account on your phone, add an animal.
   b. "Copy tag link", then write it to an NTAG213/215 tag with the NFC Tools app (Write > URL).
   c. Tap the tag with another phone: the profile opens.
   d. "Report missing", tap again, allow location: the alert appears on your map
      (the panel refreshes every 20 seconds).

Before a demo: a free Supabase project pauses after a week without use.
Open the Supabase dashboard the day before and resume it if needed.

Limits of this test version
- No password reset, no account deletion, no push or email alerts.
- Anyone who has a tag link can open that profile. Deleting the animal kills the link.
- Vet database is only a locked placeholder.
- Real users need a privacy policy, data deletion and confirmed emails first (GDPR).
