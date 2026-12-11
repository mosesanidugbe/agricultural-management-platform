-- Back up before applying: the legacy expense table and its expense-specific
-- audit entries are permanently removed. Expense labels are not measurements.
ALTER TABLE cycles ADD CONSTRAINT cycles_org_plot_id_key UNIQUE (org_id, plot_id, id);

CREATE TABLE input_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  plot_id uuid NOT NULL,
  name text NOT NULL CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 120),
  unit text NOT NULL CHECK (unit IN ('kg', 'g', 'L', 'mL', 'units', 'bags', 'packs')),
  UNIQUE (org_id, plot_id, id),
  FOREIGN KEY (org_id, plot_id) REFERENCES plots(org_id, id)
);
CREATE UNIQUE INDEX input_items_name_per_plot ON input_items(org_id, plot_id, lower(name));

CREATE TABLE input_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL,
  plot_id uuid NOT NULL,
  item_id uuid NOT NULL,
  cycle_id uuid,
  kind text NOT NULL CHECK (kind IN ('acquired', 'applied')),
  movement_date date NOT NULL,
  quantity numeric NOT NULL CHECK (quantity BETWEEN 0.001 AND 1000000 AND scale(quantity) <= 3),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 500),
  actor_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (kind <> 'applied' OR cycle_id IS NOT NULL),
  FOREIGN KEY (org_id, plot_id, item_id) REFERENCES input_items(org_id, plot_id, id),
  FOREIGN KEY (org_id, plot_id, cycle_id) REFERENCES cycles(org_id, plot_id, id),
  FOREIGN KEY (org_id, actor_id) REFERENCES users(org_id, id)
);
CREATE INDEX input_movements_by_item ON input_movements(org_id, plot_id, item_id, movement_date);

DELETE FROM audit WHERE action = 'expense.add';
DROP TABLE expenses;
