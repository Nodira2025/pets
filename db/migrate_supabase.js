const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

const client = new Client({
  host: 'aws-0-us-east-2.pooler.supabase.com',
  port: 6543,
  user: 'postgres.dufyebvmprcrixqdybaa',
  password: 'casademascotas2026/',
  database: 'postgres',
  ssl: { rejectUnauthorized: false }
});

async function runMigration() {
  try {
    console.log('Connecting to Supabase PostgreSQL...');
    await client.connect();
    console.log('Connected! Executing schema_supabase.sql...');
    const sql = fs.readFileSync(path.join(__dirname, 'schema_supabase.sql'), 'utf8');
    await client.query(sql);
    console.log('✅ Supabase PostgreSQL schema and seed data applied successfully!');
  } catch (err) {
    console.error('Migration error:', err);
  } finally {
    await client.end();
  }
}

runMigration();
