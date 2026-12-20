# v56 – owner journey gaps closed

- Owners can edit price, opening hours, name, address and description (`PUT /api/owner/venues/:id`, "Edit price, hours and details" on the owner page). A new price applies to new bookings only. Hours cannot be narrowed past an existing booking (409 `HOURS_CLASH`).
- Owner gets a bell notification when a confirmed online booking is cancelled, so a slot that turns free is never a mystery.
- Every admin is notified when a venue is submitted for review.
- Owners can no longer "block" time that has already passed.
- Tests: 283 passing (3 new).

Competitor check (Playo Partner, Hudle Partner): they offer a slot calendar, online/offline split, earnings and cancellation summary, per-hour/per-day pricing, reports, staff roles, GST invoices. FieldIn now matches calendar, offline split, alerts and editing. Not built yet: peak/off-peak pricing, cancellation stats, monthly earnings report, staff logins.
