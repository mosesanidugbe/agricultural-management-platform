# Commercial and production readiness

## What to validate with an estate owner

Ask the operations lead to walk through a recent plot allocation, a real field update and the last report shared with a customer. Ask what system owns each record, who signs off release, which fields already exist, where connectivity drops during work, and what must remain internal. Measure the time involved and whether missing or late records have consequences. This prototype makes no claims about existing processes, specific systems, legal rights, reporting cadence, staff roles, plot boundaries, or buyer demand. No business data was used.

The three arrangements are intentionally simplified: **OWN** shows recorded land and allocations only; **GROW** shows the authorized production record without claiming title; **OWN + GROW** shows both. One plot can have at most one overlapping allocation in the demo. Real GROW programs might pool land, split plots or give a customer partial participation. A managed cycle and report bind to a specific allocation, not future recipients of the same plot. There is no automatic transfer of history.

## Paid pilot first

1. A scoped implementation fee can cover one estate, an agreed number of plots, role setup, a sample import, short field-staff training and one real reporting cycle. Quote only after agreeing on acceptance criteria and who owns the data. Initial price hypothesis for discussion: **₦75,000–₦150,000** for a defined single-estate pilot, exclusive of ongoing hosting and integration work. This is not a verified market price.
2. If the team actually repeats reporting and field logging, test **₦15,000–₦35,000/month per estate** for hosting, support and operational reporting, with separate prices for imports, extra storage or integrations. This is a price hypothesis. Confirm monthly support workload, how many photos are uploaded per day and a real willingness to renew before committing.
3. A one-off installed version with paid maintenance is an alternative for an organization that needs to run it in-house. Shared multi-tenant SaaS is a later choice; budget and test isolation before onboarding other organizations.

## Hosting estimate, not a purchase recommendation

Local demo hosting and API spend: **₦0** with the existing computer. A basic single-organization hosted reference from [Render pricing](https://render.com/pricing) is roughly **US$13/month base** (US$7 web compute + US$6 managed PostgreSQL), before storage, backups, tax, uptime needs, or email. Paid Postgres and backups/storage must be quoted for the selected configuration. For a more realistic small pilot, set a planning allowance of **US$20–$50/month** subject to field volume, hosting region, file storage, and support needs. As a future storage benchmark, [Cloudflare R2 Standard](https://developers.cloudflare.com/r2/pricing/) publishes storage and operation rates and a free monthly allowance; it is not required by this prototype. Never use a public file bucket for private photos. Keep paid hosting off until there is an agreed pilot and budget.

## Before use with real data

- Confirm role policy, customer sharing rules, exact arrangement semantics, required approvals, audit retention, consent, and data export/deletion rights with stakeholders. Do not use the allocation record as a title or as a financial product.
- Replace seeded credentials with a proper account invitation, reset and rotation process. Require MFA for admins; add robust login protection, session/device management, monitoring, and replayable integration tests. Deploy only behind HTTPS with secure cookies and a defined origin. The prototype uses an application-level authorization layer and composite database constraints; review it independently and add database-level defense in depth before multi-tenant onboarding.
- Put media in private object storage, enforce per-organization quotas, record retention/deletion policy, implement backups and test restores. The prototype stores bounded actual JPEGs in Postgres. No HEIC support, offline capture/sync, queued uploads, antivirus service or CDN integration.
- Move from whole-workspace snapshots to pagination and optimized projections at scale; use a background report queue, reliable notification delivery, rate-limit and quota uploads, and add adequate load tests. Reports use simple standard PDF fonts; support Nigerian-language diacritics and richer PDF templates before rollout.
- Add cross-device usability and low-bandwidth tests, an accessibility review with field staff, migration/export tooling, operational support and incident response. The prototype does not replace farm or legal expertise, deliver forecasts, or collect money.
