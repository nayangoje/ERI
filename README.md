# ERI connected vehicle backend

ERI is the cloud backend for the Elespa HEV connected vehicle platform, described in the CSE-IOT-05 software requirements specification. Its intended role is to receive vehicle telemetry over MQTT, store it in PostgreSQL, and provide authenticated REST APIs to client applications.

## Current implementation

The code incorporated from the `backend` branch is an Express application with PostgreSQL-backed user registration and login. It hashes passwords with bcrypt, signs JWTs and sets the login token in an HTTP-only cookie. The user table is defined in `database/schema.sql`.

The scaffold from `main` and `feature/auth` is retained for the planned MQTT ingestion, telemetry API, and authentication/vehicle API services. These folders are placeholders; the existing authentication application is currently at the repository root. The Compose file, MQTT configuration and `db/init.sql` are also empty placeholders and do not deploy or initialize the application.

The requirements also call for MQTT ingestion and telemetry validation, historical storage, vehicle and ownership management, JWT verification and role-based access, OpenAPI documentation, and Docker deployment. These features have not yet been implemented. The SRS places frontend applications and AI inference outside this project's scope.

## Run the authentication application

Prerequisites: Node.js, npm, and a PostgreSQL database accepting TLS connections with a trusted certificate. The current database connection always enables TLS, so a default local PostgreSQL instance without TLS will not work without changing the connection configuration.

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and fill in the database URL and a long random JWT secret. Do not commit credentials.
3. Create the user table with `node src/config/setupDatabase.js`.
4. Start the server with `npm start`, or use `npm run dev` for automatic restarts during development.

`PORT` controls the listening port, and `JWT_EXPIRES_IN` controls the token lifetime. The login cookie is marked secure when `NODE_ENV=production`, which requires HTTPS for browsers to send it. Its maximum age is currently fixed at one hour.

### Authentication endpoints

`POST /auth/register` accepts:

```json
{"email":"test@example.com","username":"testuser","password":"test123"}
```

On success it returns a user record without the password hash. `POST /auth/login` accepts an email and password, then sets the `token` HTTP-only cookie and returns a success message. The token is not returned in the JSON response. No protected endpoints or JWT verification middleware exist yet.

## Project layout

- `server.js` and `src/`: Express server, authentication routes, controller, service, and database connection.
- `database/schema.sql`: current user table schema, used by `src/config/setupDatabase.js`.
- `services/`: placeholders for the planned service areas.
- `db/init.sql`, `mosquitto/mosquitto.config`, `docker-compose.yml`: infrastructure placeholders.

## Branch integration

`backend` contains the authentication implementation and is a descendant of the original scaffold. `main` and `feature/auth` point to the same scaffold commit; they contain no separate implementation. This branch combines the backend code with those scaffold files and records the outstanding requirements above.
