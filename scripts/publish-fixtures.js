require("dotenv").config({ quiet: true });
const { randomUUID } = require("node:crypto");
const mqtt = require("mqtt");
const { deviceIdPattern } = require("../src/utils/inputs");

function fixtures(deviceId, eventAt = new Date().toISOString()) {
    const entries = [
        ["telemetry", "engine", { roadSpeed: { unit: "m/s", value: 10 }, oilTemperature: { unit: "deciC", value: null } }],
        ["diagnostics", "ecu_fault", { code: "P0100", severity: "warning", active: true }],
        ["status", "connectivity", { state: "online" }],
        ["heartbeat", "periodic", {}]
    ];
    return entries.map(([kind, type, data]) => ({
        version: 1, messageId: randomUUID(), deviceId, kind, type, eventAt, data,
        quality: { simulated: true }
    }));
}

async function demo() {
    const deviceId = process.argv[2];
    if (!deviceId || !deviceIdPattern.test(deviceId)) throw new Error("Pass a registered demo device ID");
    const prefix = process.env.MQTT_TOPIC_PREFIX || "eri/v1/devices";
    const client = await mqtt.connectAsync("mqtt://127.0.0.1:" + (process.env.MQTT_PORT || 1883), {
        reconnectPeriod: 0,
        connectTimeout: 5000
    });
    try {
        for (const fixture of fixtures(deviceId)) {
            await client.publishAsync([prefix, deviceId, fixture.kind].join("/"), JSON.stringify(fixture), { qos: 1 });
            console.log(fixture.kind + " " + fixture.messageId);
        }
    } finally {
        await client.endAsync();
    }
}

if (require.main === module) {
    demo().catch(error => {
        console.error("Fixture publish failed:", error.message);
        process.exitCode = 1;
    });
}

module.exports = fixtures;
