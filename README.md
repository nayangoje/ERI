# ERI connected vehicle backend

ERI is the cloud backend for the Elespa HEV connected vehicle platform (CSE-IOT-05). It is intended to receive vehicle telemetry over MQTT, store it in PostgreSQL, and provide authenticated REST APIs to applications.

## Current functionality

The Node.js/Express API supports user registration and login, JWT verification, a current-user endpoint, and vehicle registration, listing, lookup, and updates. Passwords are hashed with bcrypt. Users see and update their own vehicles; users with the database role `admin` can access all vehicles. Registration always creates a `user`; there is no API for promoting users.

The PostgreSQL schema is in `database/schema.sql`. Docker Compose runs the API and PostgreSQL. The service directories and MQTT configuration are planning placeholders; the running API is at the repository root.

Telemetry ingestion, historical telemetry storage and retrieval, OpenAPI documentation, and full audit logging remain to be built. The telemetry packet schema and MQTT broker details need to be agreed with the other project groups. Frontends and AI inference are outside the SRS scope. See [PROJECT_PLAN.md](PROJECT_PLAN.md) for the execution plan.

## Start with Docker

1. Copy `.env.example` to `.env`. Set `JWT_SECRET` to a long random value and replace the example database password. Keep `PGPASSWORD` and `POSTGRES_PASSWORD` identical for local Node access.
2. Run `docker compose up --build`.
3. The API is available at `http://localhost:3000` (or the `PORT` in `.env`). PostgreSQL is available on localhost port 5432.

The schema runs automatically when PostgreSQL creates a **new** volume. For an existing database, apply the schema using `node src/config/setupDatabase.js` with the matching local PostgreSQL settings and dependencies installed. The schema is additive and does not migrate existing table definitions. Existing installations must resolve case-insensitive duplicate user emails before creating the new unique index. Back up existing data before schema changes.

Compose uses the local PostgreSQL container and deliberately overrides `DATABASE_URL` and `DB_SSL` for the API container. Its configuration is for local development; deploy with appropriate secrets, networking and HTTPS. The named database volume persists across container restarts.

## Run Node locally

Install Node.js and dependencies with `npm install`, configure `.env`, then run `node src/config/setupDatabase.js` and `npm start` (or `npm run dev`). Configure `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` and `PGDATABASE`, or set `DATABASE_URL` for an external server. Set `DB_SSL=true` for a PostgreSQL server with a trusted TLS certificate; the default local Compose database uses `DB_SSL=false`.

## REST endpoints

All request and response bodies use JSON. `/health` reports that the API process is running; it does not check PostgreSQL.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Process health |
| POST | `/auth/register` | Register with `email`, `username`, and `password` |
| POST | `/auth/login` | Log in with `email` and `password` |
| POST | `/auth/logout` | Clear the login cookie |
| GET | `/users/me` | Retrieve the authenticated user |
| POST | `/vehicles` | Register a vehicle for the current user |
| GET | `/vehicles` | List accessible vehicles |
| GET | `/vehicles/:id` | Retrieve an accessible vehicle |
| PATCH | `/vehicles/:id` | Update an accessible vehicle's `name`, `model`, or `status` |

Registration requires a password of at least 8 characters and at most 72 UTF-8 bytes. Login returns a JWT as `token` and also sets an HTTP-only cookie. Send the token as `Authorization: Bearer <token>` or use the cookie on protected endpoints. `JWT_EXPIRES_IN` defaults to one hour; the cookie's maximum age is fixed at one hour. In production the cookie requires HTTPS. Logging out clears the cookie; issued JWTs remain valid until they expire.

Example registration:

```json
{"email":"test@example.com","username":"testuser","password":"testpass123"}
```

Example vehicle registration:

```json
{"vin":"VEHICLE-001","name":"My vehicle","model":"Hybrid"}
```

The vehicle identifier is a unique, case-normalized string of up to 32 characters. `name` and `model` are optional; status defaults to `active` and may be changed to `inactive`. The exact mapping of this identifier to the MQTT device identity is still to be agreed.

## Branch integration

The `backend` branch supplied the original authentication application. `main` and `feature/auth` pointed to the same scaffold commit and contained no separate implementation. The integrated branch carries the backend history, restores that scaffold, and builds on it.
