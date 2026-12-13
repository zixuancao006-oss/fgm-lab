CREATE TABLE cases (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), data jsonb NOT NULL, updated_at timestamptz DEFAULT now())
