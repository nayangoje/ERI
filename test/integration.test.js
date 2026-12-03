require("dotenv").config({ quiet: true });
const assert = require("node:assert/strict");
const { test } = require("node:test");
const { execFile } = require("node:child_process");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const { promisify } = require("node:util");
const { setTimeout: delay } = require("node:timers/promises");
const mqtt = require("mqtt");
const { Client } = require("pg");
const pool = require("../src/config/database");
const fixtures = require("../scripts/publish-fixtures");

const run = promisify(execFile);
const base = "http://127.0.0.1:" + (process.env.PORT || 3000);
const prefix = process.env.MQTT_TOPIC_PREFIX || "eri/v1/devices";
const ownerPassword = "test-pass-" + randomBytes(16).toString("hex");
const slug = randomBytes(6).toString("hex");
const compose = (...args) => run("docker", ["compose", ...args], { timeout: 30000 });

async function request(path, { method = "GET", token, data, status = 200 } = {}) {
    const headers = {};
    if (token) headers.Authorization = "Bearer " + token;
    if (data !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(base + path, { method, headers, body: JSON.stringify(data), signal: AbortSignal.timeout(10000) });
    const body = await response.json();
    assert.equal(response.status, status, method + " " + path + ": " + (body.message || ""));
    return body;
}

async function eventually(check, timeout = 25000) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
        try {
            const result = await check();
            if (result) return result;
        } catch (error) {
            if (Date.now() + 200 >= end) throw error;
        }
        await delay(200);
    }
    assert.fail("Condition did not become true before the timeout");
}

async function register(role) {
    const email = role + "-" + slug + "@example.test";
    const data = { email, username: role + "-" + slug, password: ownerPassword };
    const { user } = await request("/auth/register", { method: "POST", data, status: 201 });
    assert.equal(user.role, "user");
    assert.equal(user.password_hash, undefined);
    if (role === "admin") await run(process.execPath, ["src/config/bootstrapAdmin.js", email]);
    const { token } = await request("/auth/login", { method: "POST", data });
    return { id: user.id, token };
}

test("migration upgrades the original schema and can be rerun", { timeout: 30000 }, async () => {
    const db = "eri_upgrade_" + slug;
    await pool.query("CREATE DATABASE " + db);
    const legacy = new Client({ database: db });
    try {
        await legacy.connect();
        await legacy.query(await fs.readFile("database/schema.sql", "utf8"));
        await legacy.query("INSERT INTO users (email, username, password_hash) VALUES ('legacy@example.test', 'legacy', 'old-hash')");
        await legacy.query("INSERT INTO vehicles (owner_id, vin) VALUES (1, 'LEGACY')");
        const env = { ...process.env, PGDATABASE: db, DATABASE_URL: "" };
        await run(process.execPath, ["src/config/setupDatabase.js"], { env });
        await run(process.execPath, ["src/config/setupDatabase.js"], { env });
        assert.equal((await legacy.query("SELECT vin FROM vehicles")).rows[0].vin, "LEGACY");
        assert.equal((await legacy.query("SELECT username FROM users")).rows[0].username, "legacy");
        assert.equal((await legacy.query("SELECT name FROM schema_migrations")).rowCount, 2);
        assert.equal((await legacy.query("SELECT * FROM vehicle_events")).rowCount, 0);
    } finally {
        await legacy.end();
        await pool.query("DROP DATABASE " + db);
    }
});

test("HTTP, MQTT, PostgreSQL, access control and recovery", { timeout: 120000 }, async () => {
    assert.equal((await request("/health")).status, "ok");
    assert.equal((await request("/ready")).status, "ready");
    const spec = await request("/openapi.json");
    assert.equal(spec.openapi, "3.1.0");
    assert.ok(spec.paths["/vehicles/{id}/telemetry"]);
    const docs = await fetch(base + "/docs");
    assert.match(await docs.text(), /SwaggerUIBundle/);
    assert.ok((await fetch(base + "/docs/swagger-ui-bundle.js")).ok);

    const [owner, outsider, admin] = await Promise.all([register("owner"), register("outsider"), register("admin")]);
    await request("/auth/login", { method: "POST", status: 401, data: { email: "unknown@example.test", password: ownerPassword } });
    const me = await request("/users/me", { token: owner.token });
    assert.equal(me.user.id, owner.id);
    await request("/admin/users", { token: owner.token, status: 403 });
    assert.ok((await request("/admin/users", { token: admin.token })).users.some(user => user.id === owner.id));

    const { vehicle } = await request("/vehicles", { method: "POST", token: owner.token, status: 201, data: { vin: "vin-" + slug } });
    assert.equal(vehicle.vin, "VIN-" + slug.toUpperCase());
    const path = "/vehicles/" + vehicle.id;
    await request(path, { token: outsider.token, status: 404 });
    assert.equal((await request("/vehicles", { token: owner.token })).vehicles[0].id, vehicle.id);
    await request(path, { method: "PATCH", token: owner.token, data: { name: "Demo vehicle" } });
    assert.equal((await request(path, { token: admin.token })).vehicle.name, "Demo vehicle");
    assert.equal((await request(path + "/status", { token: owner.token })).state, "unknown");

    const deviceId = "device-" + slug;
    const device = "/admin" + path + "/device";
    await request(device, { method: "PUT", token: owner.token, data: { deviceId }, status: 403 });
    await request(device, { method: "PUT", token: admin.token, data: { deviceId }, status: 201 });
    await request(device, { method: "PUT", token: admin.token, data: { deviceId } });
    await request(device, { method: "PUT", token: admin.token, data: { deviceId: "other-" + slug }, status: 409 });

    await eventually(async () => (await request("/status")).ingestion.connected);
    const client = await mqtt.connectAsync("mqtt://127.0.0.1:" + (process.env.MQTT_PORT || 1883), {
        reconnectPeriod: 0, connectTimeout: 5000
    });
    const publish = packet => client.publishAsync(
        [prefix, packet.deviceId, packet.kind].join("/"), JSON.stringify(packet), { qos: 1 }
    );

    try {
        const before = (await request("/status")).ingestion;
        const eventAt = new Date().toISOString();
        const [sample, diagnostics, status, heartbeat] = fixtures(deviceId, eventAt);
        const second = { ...sample, type: "battery", messageId: sample.messageId + "-2" };
        await publish(sample);
        await publish(sample);
        await publish(second);
        await publish(diagnostics);
        await publish(status);
        await publish(heartbeat);
        await publish({ ...status, messageId: status.messageId + "-old", eventAt: "2020-01-01T00:00:00Z", data: { state: "offline" } });
        await publish({ ...sample, deviceId: "unknown-" + slug });
        await publish({ ...sample, eventAt: "2026-02-30T00:00:00Z" });
        await client.publishAsync([prefix, deviceId, "status"].join("/"), "{malformed", { qos: 1 });
        await client.publishAsync([prefix, deviceId, "status"].join("/"), JSON.stringify(sample), { qos: 1 });
        await eventually(async () => {
            const { ingestion } = await request("/status");
            return ingestion.accepted >= before.accepted + 6 && ingestion.rejected >= before.rejected + 4 &&
                ingestion.duplicates >= before.duplicates + 1;
        });

        const history = path + "/telemetry";
        const first = await request(history + "?limit=1", { token: owner.token });
        assert.equal(first.items[0].messageId, second.messageId);
        assert.ok(first.nextCursor);
        const last = await request(history + "?limit=1&cursor=" + first.nextCursor, { token: owner.token });
        assert.equal(last.items[0].messageId, sample.messageId);
        assert.equal(last.nextCursor, null);
        assert.deepEqual(last.items[0].data.roadSpeed, { unit: "km/h", value: 36 });
        assert.deepEqual(last.items[0].data.oilTemperature, { unit: "C", value: null });
        assert.equal(last.items[0].quality.simulated, true);
        const filtered = await request(history + "?type=engine&from=" + eventAt, { token: admin.token });
        assert.equal(filtered.items.length, 1);
        assert.equal((await request(history + "?to=" + eventAt, { token: owner.token })).items.length, 0);
        await request(history + "?cursor=bad", { token: owner.token, status: 400 });
        await request(history, { status: 401 });
        await request(history, { token: outsider.token, status: 404 });
        assert.equal((await request(path + "/diagnostics", { token: owner.token })).items[0].data.code, "P0100");
        assert.deepEqual(await request(path + "/status", { token: owner.token }), {
            deviceId, state: "online", stateAt: eventAt, lastHeartbeatAt: eventAt
        });

        if (process.env.ERI_TEST_OUTAGES === "1") {
            const storageRetries = async () => {
                const logs = await compose("logs", "--no-color", "worker");
                return (logs.stdout.match(/"event":"mqtt.storage_retry"/g) || []).length;
            };
            const retryCount = await storageRetries();
            try {
                await compose("stop", "db");
                await request("/ready", { status: 503 });
                await publish({ ...sample, messageId: sample.messageId + "-db-outage" });
                await eventually(async () => (await storageRetries()) > retryCount);
                await compose("stop", "worker");
            } finally {
                await compose("start", "db");
                await compose("start", "worker");
            }
            await eventually(async () => (await request(history, { token: owner.token })).items
                .some(item => item.messageId === sample.messageId + "-db-outage"));

            try {
                await compose("stop", "worker");
                await eventually(async () => !(await request("/status")).ingestion.connected);
                assert.ok((await request(history, { token: owner.token })).items.length);
                await publish({ ...sample, messageId: sample.messageId + "-queued" });
                await compose("restart", "broker");
            } finally {
                await compose("start", "worker");
            }
            await eventually(async () => (await request(history, { token: owner.token })).items
                .some(item => item.messageId === sample.messageId + "-queued"));
        }

        await request("/admin/users/" + owner.id, { method: "PATCH", token: admin.token, data: { is_active: false } });
        await request("/users/me", { token: owner.token, status: 401 });
        await request("/admin/users/" + owner.id, { method: "PATCH", token: admin.token, data: { is_active: true } });
        await request("/users/me", { token: owner.token });

        const audit = await pool.query(
            "SELECT action FROM audit_events WHERE actor_id = $1 OR (target_type = 'user' AND target_id = $1::integer::text)",
            [owner.id]
        );
        const actions = new Set(audit.rows.map(row => row.action));
        for (const action of ["auth.register", "auth.login", "vehicle.create", "vehicle.update", "user.deactivate", "user.activate"]) {
            assert.ok(actions.has(action), action);
        }
    } finally {
        await client.endAsync(true);
    }
});

test.after(() => pool.end());
