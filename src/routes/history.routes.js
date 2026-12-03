const express = require("express");
const pool = require("../config/database");
const { httpError } = require("../utils/errors");
const { eventTypePattern, positiveId, utcTimestamp } = require("../utils/inputs");

const router = express.Router();
router.use(["/:id/telemetry", "/:id/diagnostics", "/:id/status"], async (req, res, next) => {
    const id = positiveId(req.params.id, "vehicle");
    const { rows } = await pool.query(
        `SELECT v.id, d.id AS device_id FROM vehicles v LEFT JOIN devices d ON d.vehicle_id = v.id
         WHERE v.id = $1 AND (v.owner_id = $2 OR $3 = 'admin')`,
        [id, req.user.id, req.user.role]
    );
    if (!rows.length) throw httpError(404, "Vehicle not found");
    req.vehicle = rows[0];
    next();
});

function historyParams(query) {
    const { from, to, type, cursor, limit = "50" } = query;
    const start = from === undefined ? null : utcTimestamp(from);
    const end = to === undefined ? null : utcTimestamp(to);
    if ((from !== undefined && !start) || (to !== undefined && !end) || (start && end && start >= end)) {
        throw httpError(400, "Use UTC timestamps with from earlier than to");
    }
    if (type !== undefined && (typeof type !== "string" || !eventTypePattern.test(type))) throw httpError(400, "Invalid type");
    if (typeof limit !== "string" || !/^([1-9][0-9]?|100)$/.test(limit)) throw httpError(400, "Limit must be between 1 and 100");
    let cursorAt = null;
    let cursorId = null;
    if (cursor !== undefined) {
        if (typeof cursor !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(cursor)) throw httpError(400, "Invalid cursor");
        const [at, id, extra] = Buffer.from(cursor, "base64url").toString("utf8").split("/");
        if (!utcTimestamp(at) || !/^[1-9]\d{0,18}$/.test(id || "") || BigInt(id) > 9223372036854775807n || extra !== undefined) {
            throw httpError(400, "Invalid cursor");
        }
        cursorAt = at;
        cursorId = id;
    }
    return { start, end, type, limit: Number(limit), cursorAt, cursorId };
}

function history(kind) {
    return async (req, res) => {
        const { start, end, type, limit, cursorAt, cursorId } = historyParams(req.query);
        const { rows } = await pool.query(
            `SELECT id, message_id AS "messageId", type, event_at AS "eventAt", received_at AS "receivedAt", data, quality
             FROM vehicle_events
             WHERE device_id = $1 AND kind = $2 AND ($3::timestamptz IS NULL OR event_at >= $3)
             AND ($4::timestamptz IS NULL OR event_at < $4) AND ($5::text IS NULL OR type = $5)
             AND ($6::timestamptz IS NULL OR (event_at, id) < ($6, $7::bigint))
             ORDER BY event_at DESC, id DESC LIMIT $8`,
            [req.vehicle.device_id, kind, start, end, type ?? null, cursorAt, cursorId, limit + 1]
        );
        const items = rows.slice(0, limit);
        const last = items.at(-1);
        const nextCursor = rows.length > limit
            ? Buffer.from(last.eventAt.toISOString() + "/" + last.id).toString("base64url")
            : null;
        res.json({ items, nextCursor });
    };
}

router.get("/:id/telemetry", history("telemetry"));
router.get("/:id/diagnostics", history("diagnostics"));
router.get("/:id/status", async (req, res) => {
    const deviceId = req.vehicle.device_id;
    const { rows } = await pool.query(
        `SELECT DISTINCT ON (kind) kind, event_at, data FROM vehicle_events
         WHERE device_id = $1 AND kind IN ('status', 'heartbeat') ORDER BY kind, event_at DESC, id DESC`,
        [deviceId]
    );
    const status = rows.find(row => row.kind === "status");
    const heartbeat = rows.find(row => row.kind === "heartbeat");
    res.json({
        deviceId,
        state: status?.data.state ?? "unknown",
        stateAt: status?.event_at ?? null,
        lastHeartbeatAt: heartbeat?.event_at ?? null
    });
});

module.exports = router;
