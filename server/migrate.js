
const { Pool } = require("pg");
const fs = require("fs");
const path = require("path");
require("dotenv").config({
  path: path.join(__dirname, "../.env")
});

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is missing. Check your .env file.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function migrate() {
  const filePath = path.join(__dirname, "data", "clients.json");

  if (!fs.existsSync(filePath)) {
    throw new Error("clients.json backup was not found.");
  }

  const clients = JSON.parse(fs.readFileSync(filePath, "utf8"));

  const db = await pool.connect();

  try {
    await db.query("BEGIN");

    let clientCount = 0;
    let taskCount = 0;

    for (const client of clients) {
      const result = await db.query(
        `INSERT INTO clients (id, name, company, deadline, created_at)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (id) DO NOTHING
         RETURNING id`,
        [
          client.id,
          client.name,
          client.company,
          client.deadline || null,
          client.createdAt || new Date().toISOString()
        ]
      );

      clientCount += result.rowCount;

      for (const task of client.tasks || []) {
        const taskResult = await db.query(
          `INSERT INTO tasks (id, client_id, title, completed)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (id) DO NOTHING`,
          [
            task.id,
            client.id,
            task.title,
            Boolean(task.completed)
          ]
        );

        taskCount += taskResult.rowCount;
      }
    }

    await db.query(`
      SELECT setval(
        pg_get_serial_sequence('clients', 'id'),
        GREATEST(COALESCE((SELECT MAX(id) FROM clients), 1), 1),
        EXISTS (SELECT 1 FROM clients)
      )
    `);

    await db.query("COMMIT");

    console.log("Migration completed successfully!");
    console.log("New clients imported:", clientCount);
    console.log("New tasks imported:", taskCount);
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
    await pool.end();
  }
}

migrate().catch(error => {
  console.error("Migration failed:", error.message);
  pool.end();
  process.exit(1);
});
