-- PostgreSQL ships this trusted extension with its contrib extensions.
-- A database owner runs migrations; application queries do not manage extensions.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE orgs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,62}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120)
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs(id),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  email text NOT NULL CHECK (email = lower(email) AND char_length(email) BETWEEN 3 AND 254),
  role text NOT NULL CHECK (role IN ('admin', 'manager', 'customer')),
  password_hash text NOT NULL CHECK (char_length(password_hash) BETWEEN 20 AND 255),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  UNIQUE (org_id, email)
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  org_id uuid NOT NULL,
  user_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (org_id, user_id) REFERENCES users(org_id, id) ON DELETE CASCADE
);
CREATE INDEX sessions_account ON sessions (org_id,user_id);
CREATE INDEX sessions_expiration ON sessions (expires_at);

CREATE TABLE farms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES orgs(id),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  location text NOT NULL CHECK (char_length(location) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1200),
  UNIQUE (org_id, id)
);

CREATE TABLE plots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  farm_id uuid NOT NULL,
  code text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 48),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  area_ha numeric(10,3) NOT NULL CHECK (area_ha > 0 AND area_ha <= 1000000),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 1200),
  UNIQUE (org_id, id),
  UNIQUE (org_id, code),
  FOREIGN KEY (org_id, farm_id) REFERENCES farms(org_id, id)
);
CREATE INDEX plots_by_farm ON plots (org_id, farm_id);

CREATE TABLE allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  plot_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('OWN', 'GROW', 'OWN_GROW')),
  start_date date NOT NULL,
  end_date date CHECK (end_date >= start_date),
  UNIQUE (org_id, id),
  UNIQUE (org_id, id, customer_id, plot_id),
  UNIQUE (org_id, id, plot_id),
  UNIQUE (org_id, id, customer_id),
  FOREIGN KEY (org_id, customer_id) REFERENCES users(org_id, id),
  FOREIGN KEY (org_id, plot_id) REFERENCES plots(org_id, id),
  CONSTRAINT allocations_no_overlapping_terms EXCLUDE USING gist (
    org_id WITH =, plot_id WITH =, daterange(start_date, end_date, '[)') WITH &&
  )
);
CREATE INDEX allocations_by_customer ON allocations(org_id, customer_id, start_date, end_date);
CREATE INDEX allocations_by_plot ON allocations(org_id, plot_id, start_date, end_date);

CREATE TABLE assignments (
  org_id uuid NOT NULL,
  manager_id uuid NOT NULL,
  plot_id uuid NOT NULL,
  PRIMARY KEY (org_id, manager_id, plot_id),
  FOREIGN KEY (org_id, manager_id) REFERENCES users(org_id, id),
  FOREIGN KEY (org_id, plot_id) REFERENCES plots(org_id, id)
);

CREATE TABLE cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  plot_id uuid NOT NULL,
  -- A new customer does not inherit previous production history on the same plot.
  allocation_id uuid,
  crop text NOT NULL CHECK (char_length(crop) BETWEEN 1 AND 120),
  variety text NOT NULL DEFAULT '' CHECK (char_length(variety) <= 120),
  start_date date NOT NULL,
  target_date date CHECK (target_date >= start_date),
  stage text NOT NULL CHECK (stage IN ('Preparation','Planting','Establishment','Vegetative','Flowering','Fruiting','Harvest')),
  progress integer NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('planned','active','completed')),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, plot_id) REFERENCES plots(org_id, id),
  FOREIGN KEY (org_id, allocation_id, plot_id) REFERENCES allocations(org_id, id, plot_id)
);
CREATE INDEX cycles_by_plot ON cycles(org_id,plot_id,start_date DESC);

CREATE TABLE activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  cycle_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('planting','irrigation','fertilization','harvest','incident','observation')),
  activity_date date NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2400),
  customer_visible boolean NOT NULL DEFAULT false,
  harvest_kg numeric(12,3) CHECK (harvest_kg > 0 AND harvest_kg <= 100000000),
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'harvest') = (harvest_kg IS NOT NULL)),
  UNIQUE (org_id, id),
  FOREIGN KEY (org_id, cycle_id) REFERENCES cycles(org_id, id),
  FOREIGN KEY (org_id, actor_id) REFERENCES users(org_id, id)
);
CREATE INDEX activities_by_cycle ON activities(org_id,cycle_id,activity_date DESC);

CREATE TABLE photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  activity_id uuid NOT NULL,
  bytes bytea NOT NULL CHECK (octet_length(bytes) BETWEEN 10 AND 5242880),
  width integer NOT NULL CHECK (width BETWEEN 1 AND 2048),
  height integer NOT NULL CHECK (height BETWEEN 1 AND 2048),
  UNIQUE (org_id, id),
  UNIQUE (org_id, activity_id),
  FOREIGN KEY (org_id,activity_id) REFERENCES activities(org_id,id) ON DELETE CASCADE
);

CREATE TABLE expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  cycle_id uuid NOT NULL,
  expense_date date NOT NULL,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 160),
  category text NOT NULL CHECK (char_length(category) BETWEEN 1 AND 80),
  amount_ngn numeric(15,2) NOT NULL CHECK (amount_ngn > 0 AND amount_ngn <= 100000000000),
  FOREIGN KEY (org_id,cycle_id) REFERENCES cycles(org_id,id)
);
CREATE INDEX expenses_by_cycle ON expenses(org_id,cycle_id,expense_date DESC);

CREATE TABLE tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  plot_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  due_date date NOT NULL,
  complete boolean NOT NULL DEFAULT false,
  FOREIGN KEY (org_id,plot_id) REFERENCES plots(org_id,id)
);
CREATE INDEX tasks_by_plot ON tasks(org_id,plot_id,due_date);

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  plot_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  generated_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL,
  allocation_id uuid NOT NULL,
  FOREIGN KEY (org_id,allocation_id,customer_id,plot_id) REFERENCES allocations(org_id,id,customer_id,plot_id)
);
CREATE INDEX reports_by_customer ON reports(org_id,customer_id,generated_at DESC);

CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  detail text NOT NULL CHECK (char_length(detail) <= 400),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  -- Reference the exact grant, not just the plot: reassignment must not restore an old alert.
  allocation_id uuid,
  FOREIGN KEY (org_id,customer_id) REFERENCES users(org_id,id),
  FOREIGN KEY (org_id,allocation_id,customer_id) REFERENCES allocations(org_id,id,customer_id)
);
CREATE INDEX notifications_by_customer ON notifications(org_id,customer_id,created_at DESC);

CREATE TABLE audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 60),
  detail text NOT NULL CHECK (char_length(detail) BETWEEN 1 AND 400),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (org_id,actor_id) REFERENCES users(org_id,id)
);
CREATE INDEX audit_latest ON audit(org_id,created_at DESC);
