const { httpError } = require("./errors");

const deviceIdPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const eventTypePattern = /^[a-z][a-z0-9_-]{0,63}$/;

function positiveId(value, name) {
    if (typeof value !== "string" || !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 2147483647) {
        throw httpError(400, "Invalid " + name + " ID");
    }
    return Number(value);
}

// Date.parse normalizes invalid dates, so compare the canonical UTC representation.
function utcTimestamp(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value) || value.startsWith("0000")) return null;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return null;
    const canonical = value.replace(/(?:\.(\d+))?Z$/, (_, fraction) => "." + (fraction || "").padEnd(3, "0") + "Z");
    return date.toISOString() === canonical ? canonical : null;
}

module.exports = { deviceIdPattern, eventTypePattern, positiveId, utcTimestamp };
