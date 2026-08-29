const { initDb } = require('./db');

async function main() {
  try {
    await initDb();
    console.log('✅ SQLite Database ready for Pet Grooming Salon!');
  } catch (error) {
    console.error('❌ Failed to initialize database:', error);
    process.exit(1);
  }
}

main();
