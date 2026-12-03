const schema = name => ({ $ref: "#/components/schemas/" + name });
const json = (schema, example) => ({ "application/json": { schema, ...(example ? { example } : {}) } });
const object = (properties, required = Object.keys(properties)) => ({ type: "object", properties, required });
const wrapped = (name, value) => object({ [name]: value });
const array = items => ({ type: "array", items });
const string = { type: "string" };
const nullableString = { type: ["string", "null"] };
const integer = { type: "integer", minimum: 1 };
const counter = { type: "integer", minimum: 0 };
const flag = { type: "boolean" };
const time = { type: "string", format: "date-time" };
const nullableTime = { type: ["string", "null"], format: "date-time" };
const credentials = { email: { type: "string", format: "email" }, password: { type: "string", minLength: 8 } };
const vehicleFields = { name: nullableString, model: nullableString, status: { enum: ["active", "inactive"] } };
const id = { name: "id", in: "path", required: true, schema: integer };
const query = (name, schema, description) => ({ name, in: "query", schema, description });
const auth = [{ bearerAuth: [] }, { cookieAuth: [] }];
const errors = { 400: "Invalid request", 401: "Authentication required or invalid credentials",
    403: "Administrator access required", 404: "Resource not found", 409: "Resource conflict", 500: "Internal server error" };
const history = [
    id, query("from", time, "Inclusive UTC start"), query("to", time, "Exclusive UTC end"),
    query("type", string, "Message type"), query("cursor", string, "Opaque nextCursor from the preceding page"),
    query("limit", { type: "integer", minimum: 1, maximum: 100, default: 50 }, "Page size")
];

function operation(operationId, summary, output, options = {}) {
    const { secure, body, example, parameters, codes = [], status = 200, responseExample, description } = options;
    return {
        operationId, summary, ...(description ? { description } : {}),
        security: secure ? auth : [],
        ...(parameters ? { parameters } : {}),
        ...(body ? { requestBody: { required: true, content: json(body, example) } } : {}),
        responses: {
            [status]: { description: status === 201 ? "Created" : "Success", content: json(output, responseExample) },
            ...Object.fromEntries(codes.map(code => [code, { description: errors[code], content: json(schema("Message")) }]))
        }
    };
}

const powertrain = { items: [{
    id: "1", messageId: "example-1", type: "engine", eventAt: "2026-10-01T10:00:00.000Z",
    receivedAt: "2026-10-01T10:00:01.000Z", data: { roadSpeed: { value: 36, unit: "km/h" } },
    quality: { simulated: true }
}], nextCursor: null };

const ready = operation("getReadiness", "Check database readiness", wrapped("status", string));
ready.responses[503] = { description: "Database unavailable", content: json(wrapped("status", string), { status: "unavailable" }) };

const device = wrapped("device", object({ id: string, vehicle_id: integer }));
const assignment = operation("assignDevice", "Assign a device to a vehicle as an administrator", device, {
    secure: true, parameters: [id], body: wrapped("deviceId", string), example: { deviceId: "demo-device" },
    codes: [400, 401, 403, 404, 409, 500], status: 201
});
assignment.responses[200] = { description: "This assignment already exists", content: json(device) };

module.exports = {
    openapi: "3.1.0",
    info: { title: "ERI Connected Vehicle API", version: "1.0.0", description: "Vehicle registration and historical telemetry for Elespa HEV." },
    servers: [{ url: "/" }],
    paths: {
        "/health": { get: operation("getHealth", "Check API process liveness", wrapped("status", string), { responseExample: { status: "ok" } }) },
        "/ready": { get: ready },
        "/status": { get: operation("getSystemStatus", "Check database and ingestion status", object({
            database: flag, ingestion: object({
                connected: flag, lastStoredAt: nullableTime, accepted: counter,
                rejected: counter, duplicates: counter, dbFailures: counter
            }, ["connected", "lastStoredAt"])
        })) },
        "/auth/register": { post: operation("register", "Register a user", object({ message: string, user: schema("User") }), {
            body: object({ ...credentials, username: string }), status: 201, codes: [400, 409, 500],
            example: { email: "owner@example.test", username: "owner", password: "example-pass-123" }
        }) },
        "/auth/login": { post: operation("login", "Log in with an email address and password", object({ message: string, token: string }), {
            body: object(credentials), codes: [400, 401, 500], example: { email: "owner@example.test", password: "example-pass-123" },
            description: "Returns a JWT and sets an HTTP-only cookie."
        }) },
        "/auth/logout": { post: operation("logout", "Clear the login cookie", schema("Message")) },
        "/users/me": { get: operation("getProfile", "Retrieve the signed-in user", wrapped("user", schema("User")), {
            secure: true, codes: [401, 500]
        }) },
        "/vehicles": {
            get: operation("listVehicles", "List accessible vehicles", wrapped("vehicles", array(schema("Vehicle"))), { secure: true, codes: [401, 500] }),
            post: operation("registerVehicle", "Register a vehicle", wrapped("vehicle", schema("Vehicle")), {
                secure: true, body: object({ vin: string, name: string, model: string }, ["vin"]),
                example: { vin: "VEHICLE-001", name: "Demo Hybrid", model: "Hybrid" }, status: 201, codes: [400, 401, 409, 500]
            })
        },
        "/vehicles/{id}": {
            get: operation("getVehicle", "Retrieve an accessible vehicle", wrapped("vehicle", schema("Vehicle")), {
                secure: true, parameters: [id], codes: [400, 401, 404, 500]
            }),
            patch: operation("updateVehicle", "Update an accessible vehicle", wrapped("vehicle", schema("Vehicle")), {
                secure: true, parameters: [id], body: object({ ...vehicleFields, name: string, model: string }, []),
                example: { status: "inactive" }, codes: [400, 401, 404, 500]
            })
        },
        "/vehicles/{id}/telemetry": { get: operation("getTelemetry", "Read vehicle telemetry history", schema("History"), {
            secure: true, parameters: history, codes: [400, 401, 404, 500], responseExample: powertrain
        }) },
        "/vehicles/{id}/diagnostics": { get: operation("getDiagnostics", "Read vehicle diagnostic history", schema("History"), {
            secure: true, parameters: history, codes: [400, 401, 404, 500]
        }) },
        "/vehicles/{id}/status": { get: operation("getVehicleStatus", "Read vehicle device status and last heartbeat", object({
            deviceId: nullableString, state: { enum: ["unknown", "online", "offline", "degraded"] }, stateAt: nullableTime, lastHeartbeatAt: nullableTime
        }), { secure: true, parameters: [id], codes: [400, 401, 404, 500] }) },
        "/admin/users": { get: operation("listUsers", "List users as an administrator", object({
            users: array(schema("User")), nextAfter: { type: ["integer", "null"] }
        }), { secure: true, parameters: [query("after", integer, "Last user ID from the previous page")], codes: [400, 401, 403, 500] }) },
        "/admin/users/{id}": { patch: operation("updateUser", "Activate or deactivate a regular user as an administrator", wrapped("user", schema("User")), {
            secure: true, parameters: [id], body: wrapped("is_active", flag), example: { is_active: false }, codes: [400, 401, 403, 404, 500]
        }) },
        "/admin/vehicles/{id}/device": { put: assignment },
        "/openapi.json": { get: operation("getOpenApi", "Retrieve this OpenAPI specification", { type: "object" }) }
    },
    components: {
        securitySchemes: {
            bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
            cookieAuth: { type: "apiKey", in: "cookie", name: "token" }
        },
        schemas: {
            Message: wrapped("message", string),
            User: object({ id: integer, email: string, username: string, role: { enum: ["user", "admin"] }, is_active: flag, created_at: time },
                ["id", "email", "username", "role", "is_active"]),
            Vehicle: object({ id: integer, owner_id: integer, vin: string, ...vehicleFields, created_at: time, updated_at: time }),
            History: object({ items: array(object({
                id: { type: "string", pattern: "^[0-9]+$" }, messageId: string, type: string,
                eventAt: time, receivedAt: time, data: { type: "object" }, quality: { type: "object" }
            })), nextCursor: nullableString })
        }
    }
};
