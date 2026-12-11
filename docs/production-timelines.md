# Production timelines and field observations

## Update an existing local installation

1. Stop the old dev server. Keep the same gitignored `.env.local` and `DATABASE_URL`. Back up the existing database (e.g. with PostgreSQL's `pg_dump`). Don't drop the database or reset your demonstration data.
2. Fetch the update and switch to `feat/production-timeline` (or the branch after it is merged). From the prototype checkout:
   ```powershell
   git fetch origin
   git switch --track origin/feat/production-timeline
   npm run db:migrate
   npm run dev
   ```
   If you already have this local branch, use `git switch feat/production-timeline`. No dependencies changed. If your checkout does not yet have dependencies installed, run `npm ci` before migrating.
3. **Do not reseed an existing database.** If you want the updated fictional examples (an overdue maize cycle, an upcoming cycle, and a completed pepper cycle), use a separate new database with the normal migrate and seed steps. Do not run the previous app version against a migrated database; the old progress endpoint and columns have been retired. To roll back, restore the backup into a separate database and start the prior app against it.

Migration 003 itself leaves accounts, sessions, plot grants, original record start/target dates, activities, private photo IDs, tasks, notifications, and existing report snapshots in place. It copies prior stage and percentage entries into the internal `cycle_legacy_progress` archive and removes the operational stage/percentage columns. No old percentage or undated stage becomes an observation. Neither an old record start date nor the last harvest event is treated as proof of actual planting or completion. Existing records can show dates or observations as missing until staff records verified values. Staff may backfill actual planting and completion on legacy completed cycles with no completion fact; once a dated completion is saved, its timeline is closed. Older PDF snapshots keep their original historical data but no longer present the prior manual figures as crop progress. If updating to the latest branch, follow the separate [backup instructions for migration 004](inputs-migration.md) before running migrations.

## What the numbers mean

- The timeline compares **actual planting** with the **estimated harvest date** using calendar days in Africa/Lagos. It is calculated when the view renders, never saved as a percentage. The display rounds down to a whole percent and the bar stays between 0 and 100.
- Upcoming cycles show 0% with a usable plan; without adequate dates, the view avoids a fabricated figure. After planting, it shows day counts, the estimated days remaining and dates. The estimate day is not overdue; every day after it is counted until the cycle is completed. A completed cycle shows the actual completion date and duration; any visible percent stops at completion, including early completions below 100%.
- The **cycle record start** is for record keeping and access scoping. It is not actual planting. Actual dates cannot be in the future; planting cannot be before record start; an estimate must follow actual planting; actual completion cannot precede planting or an existing stage/assessment date.
- Estimate revisions require a reason and store the previous value, new value, author and time. Those internal notes are not shown to customers. A revised estimate changes the timeline, never the biological stage.
- Stage options live in `lib/crop-stages.ts`: maize (including tasseling/silking and grain filling), tomatoes/peppers, cassava, and a generic fallback. Edit the profiles and aliases to support more crops. A stage is recorded only by staff for a dated observation; the saved label remains part of the history even if a profile label changes later.
- Field assessments are qualitative, not instrument readings or diagnoses. “Not assessed” is distinct from “None observed.” Staff may attach a supported photo and choose what to share. Existing customer/plot grants still apply to all new observations, notifications and photo URLs. Downloadable reports show the elapsed schedule **as of the report date**, plus customer-visible observation history.

## Crop card badges

The card header shows one status. Completed (and Cancelled, if supported by a lifecycle) take precedence. Active cycles display Within estimated window or Overdue when their timeline can be calculated, and Active otherwise. An unplanted cycle with a valid plan shows Upcoming; an incomplete plan says Dates needed. The timeline itself shows dates and day counts, not a second badge. This presentation change requires no migration.
