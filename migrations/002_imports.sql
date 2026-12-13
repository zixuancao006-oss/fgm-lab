CREATE TABLE imported_datasets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), data jsonb NOT NULL, created_at timestamptz DEFAULT now())
