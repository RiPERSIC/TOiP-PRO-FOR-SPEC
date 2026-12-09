-- Delivery receipts survive retries. The remote service must deduplicate by usage id.
CREATE TABLE onec_material_links (
 external_id text PRIMARY KEY CHECK(length(external_id) BETWEEN 1 AND 80),
 material_id text UNIQUE NOT NULL REFERENCES materials ON DELETE RESTRICT,
 synced_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE onec_deliveries (
 usage_id text PRIMARY KEY REFERENCES material_usages ON DELETE RESTRICT,
 remote_id text NOT NULL CHECK(length(remote_id) BETWEEN 1 AND 100),
 delivered_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX integration_log_system_date_idx ON integration_log(system,created_at DESC);
CREATE TABLE example_data_batches (
 id text PRIMARY KEY,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 summary jsonb NOT NULL
);
