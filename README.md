# ERI connected vehicle backend

ERI is the CSE-IOT-05 backend for Elespa HEV. It manages users, vehicles and device assignments, stores vehicle events delivered over MQTT, and exposes authenticated JSON APIs for client applications.

## Run locally

Use Docker Desktop or Docker Engine with Compose. Node.js 22 is needed for the fixture publisher and integration tests.

1. Copy `.env.example` to `.env`. Replace the example JWT secret and both example database passwords. Use the same password in `POSTGRES_PASSWORD` and `PGPASSWORD` for local tools. Keep the existing credentials if the database volume already exists.
2. Run `docker compose up --build -d --wait`. The API, PostgreSQL, and local Mosquitto ports are bound to loopback. Migrations run automatically and preserve the existing schema and records.
3. Open Swagger UI at <http://localhost:3000/docs>. Use `/health` for API liveness, `/ready` for database readiness, and `/status` for MQTT connection status, most recent insert time, and worker counters. The status counters reset when the worker restarts.

For a native Node API and worker, start only the Compose `db` and `broker` services, run `npm ci`, then `npm run migrate`. Start `npm start` and `npm run worker` in separate terminals.

## Try the complete flow

1. In Swagger UI, register a regular account with `POST /auth/register`. Log in and use the returned JWT in the **Authorize** dialog. `GET /users/me` returns the current user. JWTs default to one hour. Logging out clears the browser cookie. A bearer token expires independently.
2. Register a vehicle with `POST /vehicles`. For example, send `{"vin":"VEHICLE-001","name":"Demo vehicle"}`.
3. Register a separate account for the admin. Promote it from the terminal with `docker compose exec api npm run admin:bootstrap -- admin@example.test`. Log into that account, then send `{"deviceId":"demo-device"}` to `PUT /admin/vehicles/{id}/device` using the registered vehicle ID. A vehicle and device each have one assignment. Repeating the same assignment is safe. Conflicting assignments return `409`.
4. On the host, run `npm ci` and `npm run demo:publish -- demo-device`. It publishes simulated telemetry, a diagnostic, device status, and a heartbeat through the local broker.
5. As the owner, read `GET /vehicles/{id}/telemetry`, `/diagnostics`, and `/status`. The telemetry result includes the simulated flag and a speed conversion from 10 m/s to 36 km/h. An unrelated user receives `404`. Admins can inspect any vehicle and activate or deactivate regular accounts.

The OpenAPI definition at `/openapi.json` lists the routes and schemas. History uses an inclusive `from` and exclusive `to` in UTC, an optional `type`, and a `limit` of 1–100 (default 50). Pass the previous page’s `nextCursor` along with the same filters. Newest events come first.

## Verify and deploy

Run `npm test` with a local Compose stack and the same PostgreSQL settings. Tests create and retain uniquely named test accounts and vehicle events. Use a disposable local database. Set `ERI_TEST_OUTAGES=1` to include PostgreSQL and worker interruption plus broker restart. This option stops and restarts services in the current Compose project. CI runs the same integration suite.

See [MQTT contract](docs/mqtt.md) for the fixture envelope and Group 4 handoff. See [staging operations](docs/staging.md) for deployment, backup, rollback, and acceptance. The staging URL and real Group 4 integration require team infrastructure.
