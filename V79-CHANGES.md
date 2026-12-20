# v79
- Fix: SOS alert can now include the sender's location (Permissions-Policy was blocking geolocation).
- Browser-checked locally: admin approve/reject, owner photo upload and price edit, chat, SOS, tournament register/withdraw, half-payment owner confirm.

## v80
- Static inline styles moved to frontend/inline.css (scripts/extract-inline-styles.mjs, part of build:site).

## v81
- Google sign-in for existing accounts (set GOOGLE_CLIENT_ID; button hidden otherwise).
- Removed duplicate translation key.
- Local load test (1 CPU, 10k seeded users, 50 connections): reads 413-1260 req/s, no errors; most burst logins were refused.
