const pool = require("./database");
const { audit, transaction } = require("../services/audit");

async function bootstrapAdmin(email) {
    if (!email?.trim()) throw new Error("Pass the email of an existing active account");
    return transaction(async client => {
        const { rows } = await client.query(
            "UPDATE users SET role = 'admin' WHERE lower(email) = $1 AND is_active AND role = 'user' RETURNING id",
            [email.trim().toLowerCase()]
        );
        if (!rows.length) {
            const existing = await client.query("SELECT 1 FROM users WHERE lower(email) = $1 AND is_active AND role = 'admin'", [email.trim().toLowerCase()]);
            if (existing.rowCount) return;
            throw new Error("Active account not found");
        }
        await audit(client, "admin.bootstrap", null, "user", rows[0].id);
    });
}

bootstrapAdmin(process.argv[2]).then(() => console.log("Admin account is ready")).catch(error => {
    console.error("Admin bootstrap failed:", error.message);
    process.exitCode = 1;
}).finally(() => pool.end());
