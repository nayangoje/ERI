function httpError(status, message) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function errorHandler(error, req, res, next) {
    if (error.type === "entity.parse.failed") return res.status(400).json({ message: "Invalid JSON" });
    if (error.status && error.status >= 400 && error.status < 500) {
        return res.status(error.status).json({ message: error.message });
    }
    console.error(JSON.stringify({ event: "http.error", method: req.method, code: error.code }));
    res.status(500).json({ message: "Internal server error" });
}

module.exports = { httpError, errorHandler };
