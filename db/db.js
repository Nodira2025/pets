const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, 'pets_salon.db');
const SCHEMA_PATH = path.join(__dirname, 'schema.sql');

let SQL = null;
let dbInstance = null;

async function getSQL() {
  if (!SQL) {
    SQL = await initSqlJs();
  }
  return SQL;
}

function saveDb() {
  if (dbInstance) {
    const data = dbInstance.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
  }
}

async function getDb() {
  if (dbInstance) return dbInstance;

  const sql = await getSQL();
  if (fs.existsSync(DB_PATH)) {
    const filebuffer = fs.readFileSync(DB_PATH);
    dbInstance = new sql.Database(filebuffer);
  } else {
    dbInstance = new sql.Database();
  }

  // Wrapper helpers for easy SQL queries
  dbInstance.queryAll = (sqlText, params = []) => {
    const stmt = dbInstance.prepare(sqlText);
    stmt.bind(params);
    const results = [];
    while (stmt.step()) {
      results.push(stmt.getAsObject());
    }
    stmt.free();
    return results;
  };

  dbInstance.queryOne = (sqlText, params = []) => {
    const all = dbInstance.queryAll(sqlText, params);
    return all.length > 0 ? all[0] : null;
  };

  dbInstance.runSql = (sqlText, params = []) => {
    dbInstance.run(sqlText, params);
    saveDb();
    // Get last insert ID
    const row = dbInstance.queryOne('SELECT last_insert_rowid() as id');
    return { lastInsertRowid: row ? row.id : 0 };
  };

  return dbInstance;
}

async function initDb() {
  console.log('Initializing SQLite database with WASM at:', DB_PATH);
  const db = await getDb();
  const schema = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schema);
  saveDb();
  console.log('✅ Database schema successfully applied.');
  return db;
}

module.exports = {
  getDb,
  initDb,
  saveDb,
  DB_PATH
};
