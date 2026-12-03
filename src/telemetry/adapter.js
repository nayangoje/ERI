const Ajv = require("ajv");
const { deviceIdPattern, eventTypePattern, utcTimestamp } = require("../utils/inputs");

const units = {
    "km/h": ["km/h", 1], "m/s": ["km/h", 3.6], "m/s2": ["m/s2", 1], g: ["m/s2", 9.80665],
    "m/s3": ["m/s3", 1], V: ["V", 1], mV: ["V", 0.001], A: ["A", 1], mA: ["A", 0.001],
    C: ["C", 1], deciC: ["C", 0.1], hPa: ["kPa", 0.1], kPa: ["kPa", 1], Pa: ["kPa", 0.001],
    km: ["m", 1000], m: ["m", 1], mm: ["m", 0.001], deg: ["deg", 1], e7deg: ["deg", 0.0000001],
    pct: ["pct", 1], rpm: ["rpm", 1], Ah: ["Ah", 1], Nm: ["Nm", 1],
    s: ["s", 1], ms: ["s", 0.001], count: ["count", 1]
};

const number = { type: "number", minimum: -1e12, maximum: 1e12 };
const nullableNumber = { anyOf: [number, { type: "null" }] };
const statKeys = ["min", "max", "mean", "stddev", "last", "slopePerSec"];
const stats = {
    type: "object",
    required: ["samples", "windowMs", ...statKeys],
    additionalProperties: false,
    properties: {
        samples: { type: "integer", minimum: 0, maximum: 65535 },
        windowMs: { type: "integer", minimum: 0, maximum: 4294967295 },
        ...Object.fromEntries(statKeys.map(key => [key, nullableNumber]))
    }
};

function object(properties, required = Object.keys(properties)) {
    return { type: "object", required, properties, additionalProperties: false };
}

const kindSchemas = {
    telemetry: {
        type: "object", minProperties: 1, maxProperties: 128,
        propertyNames: { pattern: "^[a-zA-Z][a-zA-Z0-9_]{0,63}$" },
        additionalProperties: object({
            unit: { enum: Object.keys(units) },
            value: { anyOf: [nullableNumber, stats] }
        })
    },
    diagnostics: object({
        code: { type: "string", pattern: "^[A-Za-z0-9_.-]{1,64}$" },
        severity: { enum: ["info", "warning", "critical"] },
        active: { type: "boolean" },
        description: { type: "string", maxLength: 512, pattern: "^[^\\u0000]*$" }
    }, ["code", "severity", "active"]),
    status: object({ state: { enum: ["online", "offline", "degraded"] } }),
    heartbeat: object({})
};

const ajv = new Ajv();
const envelope = object({
    version: { const: 1 },
    messageId: { type: "string", pattern: "^[A-Za-z0-9_.:-]{1,128}$" },
    deviceId: { type: "string", pattern: deviceIdPattern.source },
    kind: { enum: Object.keys(kindSchemas) },
    type: { type: "string", pattern: eventTypePattern.source },
    eventAt: { type: "string" },
    quality: object({ simulated: { type: "boolean" }, partial: { type: "boolean" }, degraded: { type: "boolean" } }, []),
    data: { type: "object" }
}, ["version", "messageId", "deviceId", "kind", "type", "eventAt", "data"]);
const validateEnvelope = ajv.compile(envelope);
const validateData = Object.fromEntries(Object.entries(kindSchemas).map(([kind, schema]) => [kind, ajv.compile(schema)]));

class InvalidPacket extends Error {}

function normalizeTelemetry(data) {
    return Object.fromEntries(Object.entries(data).map(([name, { unit, value }]) => {
        const [normalizedUnit, factor] = units[unit];
        let normalized = value;
        if (typeof value === "number") normalized *= factor;
        if (value && typeof value === "object") {
            normalized = { samples: value.samples, windowMs: value.windowMs };
            for (const key of statKeys) {
                normalized[key] = value.samples === 0 || value[key] === null ? null : value[key] * factor;
            }
        }
        return [name, { unit: normalizedUnit, value: normalized }];
    }));
}

// The fixture wire format is also the internal envelope. Adapt the real Group 4
// topic and payload here once that contract is available.
function decode(topic, payload, prefix) {
    if (payload.length > 65536) throw new InvalidPacket("payload_too_large");
    let message;
    try {
        message = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(payload));
    } catch {
        throw new InvalidPacket("invalid_json");
    }
    if (!validateEnvelope(message) || !validateData[message.kind](message.data) ||
        (message.kind === "diagnostics" && message.data.description && !message.data.description.isWellFormed())) {
        throw new InvalidPacket("invalid_schema");
    }
    if (topic !== [prefix, message.deviceId, message.kind].join("/")) throw new InvalidPacket("topic_mismatch");
    const eventAt = utcTimestamp(message.eventAt);
    if (!eventAt || Date.parse(eventAt) > Date.now() + 300000) throw new InvalidPacket("invalid_timestamp");
    const data = message.kind === "telemetry" ? normalizeTelemetry(message.data) : message.data;
    return { ...message, eventAt, data, quality: message.quality ?? {} };
}

module.exports = { decode, InvalidPacket };
