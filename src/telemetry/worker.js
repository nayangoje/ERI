const fs = require("node:fs");
const http = require("node:http");
const { setTimeout: delay } = require("node:timers/promises");
const mqtt = require("mqtt");
const pool = require("../config/database");
const { decode, InvalidPacket } = require("./adapter");

const state = { connected: false, lastStoredAt: null, accepted: 0, rejected: 0, duplicates: 0, dbFailures: 0 };
const log = (event, detail = {}) => console.log(JSON.stringify({ event, ...detail }));
const prefix = process.env.MQTT_TOPIC_PREFIX || "eri/v1/devices";
if (!/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(prefix)) throw new Error("Invalid MQTT topic prefix");
const broker = new URL(process.env.MQTT_URL || "mqtt://127.0.0.1:1883");
if (!["mqtt:", "mqtts:"].includes(broker.protocol) || broker.username || broker.password ||
    (process.env.NODE_ENV === "production" && broker.protocol !== "mqtts:")) {
    throw new Error("Set MQTT_URL to a broker URL without credentials. Production requires mqtts.");
}

const client = mqtt.connect(broker.href, {
    clientId: process.env.MQTT_CLIENT_ID || "eri-ingestion",
    clean: false,
    protocolVersion: 4,
    resubscribe: false,
    reconnectPeriod: 2000,
    username: process.env.MQTT_USERNAME || undefined,
    password: process.env.MQTT_PASSWORD || undefined,
    ca: process.env.MQTT_CA_FILE ? fs.readFileSync(process.env.MQTT_CA_FILE) : undefined,
    cert: process.env.MQTT_CERT_FILE ? fs.readFileSync(process.env.MQTT_CERT_FILE) : undefined,
    key: process.env.MQTT_KEY_FILE ? fs.readFileSync(process.env.MQTT_KEY_FILE) : undefined,
    rejectUnauthorized: true
});

const filter = prefix + "/+/+";
client.on("connect", ({ sessionPresent }) => {
    client.subscribe(filter, { qos: 1 }, (error, granted) => {
        if (error || granted?.[0]?.qos !== 1) {
            log("mqtt.subscription_failed");
            client.stream.destroy();
            return;
        }
        state.connected = true;
        log("mqtt.connected", { resumed: sessionPresent });
    });
});
client.on("close", () => {
    state.connected = false;
    log("mqtt.disconnected");
});
client.on("error", error => log("mqtt.connection_error", { code: error.code }));

async function persist(message) {
    const { rows } = await pool.query(
        `WITH known_device AS (SELECT id FROM devices WHERE id = $1),
         stored AS (
            INSERT INTO vehicle_events (device_id, message_id, kind, type, event_at, data, quality)
            SELECT id, $2, $3, $4, $5, $6, $7 FROM known_device
            ON CONFLICT (device_id, message_id) DO NOTHING
            RETURNING received_at
         )
         SELECT EXISTS (SELECT 1 FROM known_device) AS known, (SELECT received_at FROM stored) AS stored_at`,
        [message.deviceId, message.messageId, message.kind, message.type, message.eventAt, message.data, message.quality]
    );
    return rows[0];
}

let stopping = false;
client.handleMessage = (packet, done) => {
    const stream = client.stream;
    function reject(reason) {
        state.rejected++;
        log("mqtt.rejected", { reason });
        done();
    }

    async function processPacket() {
        let message;
        try {
            if (packet.qos !== 1) throw new InvalidPacket("qos_must_be_1");
            message = decode(packet.topic, packet.payload, prefix);
        } catch (error) {
            if (error instanceof InvalidPacket) return reject(error.message);
            throw error;
        }

        let backoff = 500;
        while (!stopping && !stream.destroyed) {
            let result;
            try {
                result = await persist(message);
            } catch (error) {
                state.dbFailures++;
                log("mqtt.storage_retry", { code: error.code });
                await delay(backoff);
                backoff = Math.min(backoff * 2, 5000);
                continue;
            }
            if (stopping || stream.destroyed) break;
            if (!result.known) return reject("unknown_device");
            if (result.stored_at) {
                state.accepted++;
                state.lastStoredAt = result.stored_at;
            } else {
                state.duplicates++;
            }
            return done();
        }
        done(new Error("MQTT connection closed before acknowledgement"));
    }

    processPacket().catch(() => {
        log("mqtt.processing_error");
        stream.destroy();
    });
};

const server = http.createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    if (req.url !== "/status") {
        res.writeHead(404).end(JSON.stringify({ message: "Not found" }));
        return;
    }
    res.end(JSON.stringify(state));
});
server.listen(Number(process.env.WORKER_PORT || 3001), process.env.WORKER_HOST || "127.0.0.1");

function shutdown() {
    stopping = true;
    server.close();
    client.end(true, () => pool.end());
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
