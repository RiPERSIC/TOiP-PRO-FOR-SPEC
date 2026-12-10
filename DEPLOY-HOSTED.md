# Deploy the combined package on Render

The ZIP is a source release, not deployment credentials. The repository/service owner deploys it. Do not copy the development machine's environment, 1C database, passwords or license files to Render.

## Existing API service

1. Put the reviewed files in your chosen branch. Update the Render service to that branch or upload/deploy using your existing workflow.
2. Use the root **Dockerfile**, Docker build context = repository root. It builds the C# backend and listens on Render's `PORT`.
3. Keep the existing `DATABASE_URL` and `JWT_SECRET`. Do not replace them with sample/test values. `JWT_SECRET` must have at least 32 characters.
4. Set `CORS_ORIGINS=https://toip-pro-for-spec-web.onrender.com` (comma-separated additional origins only if intentionally supported).
5. Keep `SEED_DEMO_DATA=0`. Startup runs additive migrations, including 006 and 007, without loading the optional fleet dataset.
6. Do not set `ONEC_LEGACY_DEMO=1`. `ONEC_URL`, `ONEC_USER` and `ONEC_PASSWORD` are only for the retained legacy simulator tests; real mode does not need them.
7. Keep your database backups. Migration 006 creates bridge tables and queues historical closed usages not previously acknowledged; it does not drop application tables.
8. Verify `/health`, `/docs`, administrator/engineer access to `/api/v1/integrations/1c/status`, and the `outbound-1c` mode. Log in normally; a 401 without a token is expected.

Npgsql is explicitly configured with `Pooling=false`; connection strings cannot override this. Connections open for each request and are disposed after its transaction.

## Website service

- Root directory: `web`.
- Build command: `npm ci && npm run build`.
- Publish directory: `dist`.
- Build environment: `VITE_API_URL=https://toip-pro-for-spec.onrender.com/api/v1`.
- SPA rewrite: `/*` → `/index.html`, so refreshing nested routes works.
- Rebuild the static site after changing `VITE_API_URL` or UI source. The Vite development server is not the production server.

## 1C workstation

The 1C workstation initiates outbound HTTPS to the API. No public 1C/IIS server, inbound firewall rule, local PostgreSQL connection or Docker Desktop installation is required on a client workstation. The accounting infobase itself may remain a normal local 1C file base. This does not make the application API local.

Use a real engineer/admin API account in the processor. Passwords and tokens are never put into the ZIP, a `VITE_` variable or an Android build. Populate real organization/warehouse IDs and accounting-card mappings before enabling posting or stock synchronization.

## Classroom demonstration

Run both DEMO commands against the newly deployed web service. By default they read existing records and open/cancel dialogs. For the full write workflow use a dedicated test tenant/database, seed its standard fixture, then enable `TOIR_ALLOW_WRITES=1`. The included reports from development used isolated test databases; they are not claims that this ZIP is already deployed on your Render account.
