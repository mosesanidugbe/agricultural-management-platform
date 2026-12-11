-- Preserve legacy values for review/rollback. These are historical inputs, not observations.
CREATE TABLE cycle_legacy_progress (
  org_id uuid NOT NULL,
  cycle_id uuid NOT NULL,
  progress integer NOT NULL CHECK (progress BETWEEN 0 AND 100),
  stage text NOT NULL,
  archived_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, cycle_id),
  FOREIGN KEY (org_id, cycle_id) REFERENCES cycles(org_id, id)
);

INSERT INTO cycle_legacy_progress (org_id, cycle_id, progress, stage)
SELECT org_id, id, progress, stage FROM cycles;

ALTER TABLE cycles
  ADD COLUMN planting_date date,
  ADD COLUMN completed_date date,
  ADD CONSTRAINT cycles_positive_expected_duration CHECK (
    planting_date IS NULL OR target_date IS NULL OR target_date > planting_date
  ),
  ADD CONSTRAINT cycles_valid_completion CHECK (
    completed_date IS NULL OR (status = 'completed' AND planting_date IS NOT NULL AND completed_date >= planting_date)
  );

-- The original start/target dates remain intact. Existing records' actual dates must be confirmed.
ALTER TABLE cycles DROP COLUMN progress, DROP COLUMN stage;

CREATE TABLE cycle_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  cycle_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('stage', 'assessment')),
  observed_on date NOT NULL,
  stage_key text CHECK (stage_key ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  stage_label text CHECK (char_length(stage_label) BETWEEN 1 AND 120),
  assessment jsonb,
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2400),
  customer_visible boolean NOT NULL DEFAULT false,
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, cycle_id) REFERENCES cycles(org_id, id),
  FOREIGN KEY (org_id, actor_id) REFERENCES users(org_id, id),
  CONSTRAINT cycle_observation_shape CHECK (
    (kind = 'stage' AND stage_key IS NOT NULL AND stage_label IS NOT NULL AND assessment IS NULL)
    OR (kind = 'assessment' AND stage_key IS NULL AND stage_label IS NULL AND assessment IS NOT NULL)
  ),
  CONSTRAINT cycle_assessment_shape CHECK (assessment IS NULL OR (
    jsonb_typeof(assessment) = 'object'
    AND assessment ?& array['overall', 'pest', 'disease', 'soilMoisture', 'weeds', 'recommendedActions']
    AND assessment->>'overall' IN ('not_assessed', 'good', 'fair', 'poor')
    AND assessment->>'pest' IN ('not_assessed', 'none_observed', 'low', 'moderate', 'high')
    AND assessment->>'disease' IN ('not_assessed', 'none_observed', 'suspected')
    AND assessment->>'soilMoisture' IN ('not_assessed', 'dry', 'moist', 'wet', 'waterlogged')
    AND assessment->>'weeds' IN ('not_assessed', 'none_observed', 'low', 'moderate', 'high')
    AND jsonb_typeof(assessment->'recommendedActions') = 'string'
    AND char_length(assessment->>'recommendedActions') <= 2400
  ) IS TRUE)
);

CREATE INDEX cycle_observation_history
  ON cycle_observations (org_id, cycle_id, observed_on DESC, created_at DESC, id);
CREATE INDEX cycle_observation_shared
  ON cycle_observations (org_id, cycle_id, observed_on DESC) WHERE customer_visible;

-- Existing images and their URLs are unchanged. A new image has exactly one owner, of either kind.
ALTER TABLE photos
  ALTER COLUMN activity_id DROP NOT NULL,
  ADD COLUMN observation_id uuid,
  ADD CONSTRAINT photos_single_owner CHECK (num_nonnulls(activity_id, observation_id) = 1),
  ADD CONSTRAINT photos_observation_key UNIQUE (org_id, observation_id),
  ADD CONSTRAINT photos_observation_fk
    FOREIGN KEY (org_id, observation_id) REFERENCES cycle_observations(org_id, id) ON DELETE CASCADE;

CREATE TABLE cycle_estimate_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  cycle_id uuid NOT NULL,
  previous_date date,
  new_date date NOT NULL,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 2400),
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (previous_date IS DISTINCT FROM new_date),
  FOREIGN KEY (org_id, cycle_id) REFERENCES cycles(org_id, id),
  FOREIGN KEY (org_id, actor_id) REFERENCES users(org_id, id)
);

CREATE INDEX cycle_estimate_history
  ON cycle_estimate_revisions (org_id, cycle_id, created_at DESC, id);
