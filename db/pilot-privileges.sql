-- Run as the migration owner in the dedicated pilot database after every migration.
-- Create field_atlas_runtime separately with a password set using psql's \password.
BEGIN;
REVOKE ALL ON SCHEMA field_atlas_pilot FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA field_atlas_pilot FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA field_atlas_pilot FROM PUBLIC;
REVOKE ALL ON ALL ROUTINES IN SCHEMA field_atlas_pilot FROM PUBLIC;
DO $$
DECLARE api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON SCHEMA field_atlas_pilot FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA field_atlas_pilot FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA field_atlas_pilot FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL ROUTINES IN SCHEMA field_atlas_pilot FROM %I', api_role);
    END IF;
  END LOOP;
END
$$;
REVOKE ALL ON SCHEMA field_atlas_pilot FROM field_atlas_runtime;
REVOKE ALL ON ALL TABLES IN SCHEMA field_atlas_pilot FROM field_atlas_runtime;
-- The app role does not own the schema, cannot run DDL and cannot touch migration history
-- or the legacy crop progress archive. All app relations use UUIDs (no sequences).
GRANT USAGE ON SCHEMA field_atlas_pilot TO field_atlas_runtime;
GRANT SELECT ON field_atlas_pilot.orgs, field_atlas_pilot.farms, field_atlas_pilot.plots
  TO field_atlas_runtime;
GRANT INSERT ON field_atlas_pilot.farms, field_atlas_pilot.plots TO field_atlas_runtime;
-- Row locks use UPDATE privilege; only one non-key column is needed.
GRANT UPDATE (description) ON field_atlas_pilot.plots TO field_atlas_runtime;
GRANT SELECT, INSERT, UPDATE ON
  field_atlas_pilot.users, field_atlas_pilot.allocations, field_atlas_pilot.cycles,
  field_atlas_pilot.reports, field_atlas_pilot.notifications, field_atlas_pilot.tasks
  TO field_atlas_runtime;
GRANT SELECT, INSERT ON
  field_atlas_pilot.audit, field_atlas_pilot.activities, field_atlas_pilot.photos,
  field_atlas_pilot.cycle_observations, field_atlas_pilot.cycle_estimate_revisions,
  field_atlas_pilot.input_items, field_atlas_pilot.input_movements
  TO field_atlas_runtime;
GRANT SELECT, INSERT, DELETE ON field_atlas_pilot.sessions, field_atlas_pilot.assignments, field_atlas_pilot.password_recovery_tokens
  TO field_atlas_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON field_atlas_pilot.login_attempts TO field_atlas_runtime;
COMMIT;
