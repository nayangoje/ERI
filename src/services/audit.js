const pool = require("../config/database");

function audit(client, action, actor = null, targetType = null, targetId = null) {
    return client.query(
        "INSERT INTO audit_events (actor_id, action, target_type, target_id) VALUES ($1, $2, $3, $4)",
        [actor, action, targetType, targetId]
    );
}

async function transaction(work) {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const result = await work(client);
        await client.query("COMMIT");
        return result;
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
    } finally {
        client.release();
    }
}

module.exports = { audit, transaction };
