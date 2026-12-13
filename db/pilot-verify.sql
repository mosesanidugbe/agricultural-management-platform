-- Read-only access check. In Supabase run as postgres after pilot-privileges.sql.
-- Success is one NOTICE with no errors; the live Data API toggle is checked separately.
DO $$
DECLARE api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = api_role) THEN
      IF has_schema_privilege(api_role, 'field_atlas_pilot', 'USAGE, CREATE') OR EXISTS (
        SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='field_atlas_pilot' AND CASE WHEN c.relkind IN ('r','p','v','m','f') THEN
          has_table_privilege(api_role, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
          OR has_any_column_privilege(api_role,c.oid,'SELECT, INSERT, UPDATE, REFERENCES') ELSE false END
      ) OR EXISTS (
        SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='field_atlas_pilot' AND has_function_privilege(api_role,p.oid,'EXECUTE')
      ) OR EXISTS (
        SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='field_atlas_pilot' AND CASE WHEN c.relkind='S' THEN
          has_sequence_privilege(api_role,c.oid,'USAGE, SELECT, UPDATE') ELSE false END
      ) THEN
        RAISE EXCEPTION 'Unexpected pilot privileges for %', api_role;
      END IF;
    END IF;
  END LOOP;
  IF NOT EXISTS (
    SELECT FROM pg_roles WHERE rolname='field_atlas_runtime' AND rolcanlogin
      AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
  ) OR EXISTS (
    SELECT FROM pg_roles r JOIN pg_auth_members m ON m.member=r.oid WHERE r.rolname='field_atlas_runtime'
  ) OR has_schema_privilege('field_atlas_runtime','field_atlas_pilot','CREATE')
    OR NOT has_schema_privilege('field_atlas_runtime','field_atlas_pilot','USAGE')
    OR NOT has_table_privilege('field_atlas_runtime','field_atlas_pilot.users','SELECT')
    OR NOT has_table_privilege('field_atlas_runtime','field_atlas_pilot.password_recovery_tokens','SELECT')
    OR NOT has_table_privilege('field_atlas_runtime','field_atlas_pilot.password_recovery_tokens','INSERT')
    OR NOT has_table_privilege('field_atlas_runtime','field_atlas_pilot.password_recovery_tokens','DELETE')
    OR has_table_privilege('field_atlas_runtime','field_atlas_pilot.password_recovery_tokens','UPDATE, TRUNCATE, TRIGGER')
    OR has_table_privilege('field_atlas_runtime','field_atlas_pilot.schema_migrations','SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
    OR has_table_privilege('field_atlas_runtime','field_atlas_pilot.cycle_legacy_progress','SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
  THEN
    RAISE EXCEPTION 'Unexpected runtime role or privileges; do not deploy.';
  END IF;
  RAISE NOTICE 'Pilot schema permissions verified.';
END
$$;
