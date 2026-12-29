import 'dotenv/config';
import { createConnection } from 'mysql2/promise';

const createDatabase = async (): Promise<void> => {
  const database = process.env.DB_NAME;

  if (!database) {
    throw new Error('DB_NAME is not configured.');
  }

  if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(database)) {
    throw new Error('Invalid database name.');
  }

  const connection = await createConnection({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
  });

  try {
    const [rows] = await connection.query(
      'SELECT SCHEMA_NAME FROM INFORMATION_SCHEMA.SCHEMATA WHERE SCHEMA_NAME = ?',
      [database],
    );

    if (Array.isArray(rows) && rows.length > 0) {
      console.log(`Database "${database}" already exists. No changes made.`);
      return;
    }

    await connection.query(
      `CREATE DATABASE \`${database}\`
       CHARACTER SET utf8mb4
       COLLATE utf8mb4_unicode_ci`,
    );

    console.log(`Database "${database}" created successfully.`);
  } finally {
    await connection.end();
  }
};

createDatabase().catch((error: unknown) => {
  console.error('Database creation failed.');

  if (error instanceof Error) {
    console.error(error.message);
  }

  process.exitCode = 1;
});
