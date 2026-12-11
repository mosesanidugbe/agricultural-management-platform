# Upgrade to quantity-only inputs

Field Atlas tracks physical inputs by plot. In **Tasks & inputs → Inputs**, add an item with a fixed unit, record an acquisition to add stock, and record an application against a crop cycle to deduct stock. Use the same unit for every entry for that item. Administrator **Operations → Inputs** shows the current inventory and movement history, including who recorded each entry. Customers still see shared farm activities and harvests; they do not see the internal input ledger.

Stock is calculated from movement quantities. Applications that would make any day's closing balance negative are rejected, even when backdated. Same-day entries count toward the same closing balance. Plot stock is not pooled across plots; transfers and automatic conversion between units are not part of this update.

## Before applying migration 004

**Destructive change:** `004_quantities_only.sql` permanently drops the legacy `expenses` table (amounts, labels, categories, and dates) and removes its `expense.add` audit entries. Neither is archived inside Field Atlas. Earlier versions did not record structured input quantities or distinguish acquisition from application in the expense table. This migration therefore does not guess quantities, units, or movement types from those entries. Previously recorded field activities and notes, photos, crop cycles, customer PDFs, tasks, accounts, and unrelated audit records remain intact. Files already downloaded are not changed.

1. Stop the local app. Take and verify a full PostgreSQL backup before upgrading. Keep the backup outside the repository and do not share it; it can contain old financial information and account records. Use pgAdmin's custom-format **Backup** action or the following PowerShell example, replacing the user and database with the ones in your existing local configuration:
   ```powershell
   pg_dump -h 127.0.0.1 -p 5432 -U YOUR_DB_USER -Fc -f "$env:USERPROFILE\field-atlas-before-004.dump" YOUR_DB_NAME
   ```
2. Keep your existing `.env.local`. While on `feat/production-timeline`, run:
   ```powershell
   git pull --ff-only
   npm run db:migrate
   npm run dev
   ```
   The migration applies transactionally. **Do not reset or reseed an existing database.** Existing installations begin with an empty input inventory. Record verified starting quantities as acquisitions and continue from there. Fresh disposable demo databases can be seeded with fictional input movements.
3. Sign in as manager and open **Tasks & inputs**. Verify that **Field tasks** are still there and **Inputs** contains only quantities. Verify the oversight view under **Operations** as administrator and confirm customers still see only their normal shared updates.

Rolling back code alone does not restore dropped records. To recover the prior version, restore the pre-upgrade backup into a separate database, check out the prior code, and point it at that database. Activity recorded after the backup is not in the restored copy.
