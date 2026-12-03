const jwt = require("jsonwebtoken");
const pool = require("../config/database");
const { httpError } = require("../utils/errors");

async function authenticate(req, res, next) {
    const header = req.get("authorization");
    const token = header ? (header.match(/^Bearer\s+(.+)$/i) || [])[1] : req.cookies.token;
    if (!token) return next(httpError(401, "Authentication required"));
    let payload;
    try {
        payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    } catch (_) {
        return next(httpError(401, "Invalid or expired token"));
    }
    if (!Number.isSafeInteger(payload.userId) || payload.userId <= 0) return next(httpError(401, "Invalid token"));
    try {
        const result = await pool.query(
            "SELECT id, email, username, role, is_active FROM users WHERE id = $1", [payload.userId]
        );
        if (!result.rows[0] || !result.rows[0].is_active) return next(httpError(401, "Account unavailable"));
        req.user = result.rows[0];
        next();
    } catch (error) {
        next(error);
    }
}

module.exports = authenticate;
