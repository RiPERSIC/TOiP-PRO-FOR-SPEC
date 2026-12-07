ALTER TABLE brigades ADD COLUMN IF NOT EXISTS leader_id text REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS work_order_photos (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
 order_id text NOT NULL REFERENCES work_orders(id) ON DELETE CASCADE,
 actor_id text NOT NULL REFERENCES users(id),
 operation_id text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('before','after')),
 file_name text NOT NULL,
 mime_type text NOT NULL CHECK(mime_type IN ('image/jpeg','image/png')),
 content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 5242880),
 content_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(actor_id,operation_id)
);
CREATE INDEX IF NOT EXISTS work_order_photos_order ON work_order_photos(order_id,created_at);

CREATE TABLE IF NOT EXISTS equipment_documents (
 id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
 equipment_id text NOT NULL REFERENCES equipment(id) ON DELETE CASCADE,
 title text NOT NULL,
 body text NOT NULL,
 created_by text NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS equipment_documents_equipment ON equipment_documents(equipment_id,created_at);
