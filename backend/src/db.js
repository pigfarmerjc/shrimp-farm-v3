import sqlite3 from 'sqlite3';
import { DATABASE_PATH } from './config.js';

let dbInstance = null;

export function openDatabase(customPath = DATABASE_PATH) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(customPath, (err) => {
      if (err) return reject(err);
      db.serialize(() => {
        db.run('PRAGMA journal_mode = WAL');
        db.run('PRAGMA synchronous = NORMAL');
        db.run('PRAGMA foreign_keys = ON');
        db.run('PRAGMA busy_timeout = 5000');
        db.run('PRAGMA temp_store = MEMORY');
        createSchema(db, (schemaErr) => {
          if (schemaErr) reject(schemaErr);
          else resolve(db);
        });
      });
    });
  });
}

export function createSchema(db, done) {
  db.serialize(() => {
    db.run(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        display_name TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        refresh_token_hash TEXT NOT NULL,
        device_name TEXT,
        platform TEXT,
        last_active_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY(user_id) REFERENCES users(id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS sync_mutations (
        user_id TEXT NOT NULL,
        mutation_id TEXT NOT NULL,
        applied_at TEXT NOT NULL,
        PRIMARY KEY (user_id, mutation_id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS ponds (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        area REAL NOT NULL,
        depth REAL,
        type TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        stocked_date TEXT,
        species TEXT DEFAULT '罗氏沼虾',
        density INTEGER,
        current_stage TEXT,
        parent_id TEXT,
        stage TEXT,
        stocking_spec REAL,
        plant_coverage REAL,
        plant_type TEXT,
        photo_url TEXT,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS crop_cycles (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        pond_id TEXT NOT NULL,
        cycle_name TEXT,
        species TEXT DEFAULT '罗氏沼虾',
        year INTEGER NOT NULL,
        stocked_date TEXT,
        initial_stock_count INTEGER,
        initial_spec REAL,
        source TEXT,
        status TEXT DEFAULT 'active',
        closed_date TEXT,
        parent_cycle_id TEXT,
        summary_total_feed_kg REAL,
        summary_total_cost_yuan REAL,
        summary_total_revenue_yuan REAL,
        summary_harvest_weight_jin REAL,
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS daily_feed (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        pond_id TEXT NOT NULL,
        cycle_id TEXT,
        date TEXT NOT NULL,
        feed_brand TEXT,
        feed_type TEXT,
        amount REAL NOT NULL,
        meals INTEGER DEFAULT 3,
        tray_check TEXT,
        residue_level TEXT,
        residue_weight_kg REAL,
        next_feed_adjust_pct REAL,
        note TEXT,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS costs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        pond_id TEXT NOT NULL,
        cycle_id TEXT,
        type TEXT NOT NULL,
        amount REAL NOT NULL,
        date TEXT NOT NULL,
        note TEXT,
        photo_url TEXT,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS revenues (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        pond_id TEXT NOT NULL,
        cycle_id TEXT,
        type TEXT NOT NULL DEFAULT '成虾销售',
        amount REAL NOT NULL,
        date TEXT NOT NULL,
        weight REAL,
        spec INTEGER,
        unit_price REAL,
        buyer TEXT,
        note TEXT,
        photo_url TEXT,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS medication_log (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        pond_id TEXT NOT NULL,
        cycle_id TEXT,
        date TEXT NOT NULL,
        category TEXT NOT NULL,
        product_name TEXT,
        brand TEXT,
        dosage TEXT,
        withdrawal_days INTEGER DEFAULT 0,
        note TEXT,
        photo_url TEXT,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS samplings (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        pond_id TEXT NOT NULL,
        cycle_id TEXT,
        date TEXT NOT NULL,
        avg_weight REAL,
        body_length REAL,
        mortality INTEGER,
        sample_size INTEGER,
        shell_hardness TEXT,
        note TEXT,
        photo_url TEXT,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS legacy_water_quality (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        pond_id TEXT,
        date TEXT,
        raw_json TEXT NOT NULL,
        imported_at TEXT NOT NULL
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS historical_records (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        year INTEGER NOT NULL,
        dimension TEXT NOT NULL,
        period TEXT NOT NULL,
        total_weight REAL,
        avg_spec REAL,
        avg_unit_price REAL,
        total_revenue REAL NOT NULL,
        total_cost REAL NOT NULL,
        net_profit REAL NOT NULL,
        note TEXT,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        FOREIGN KEY(user_id) REFERENCES users(id)
      )
    `);

    db.run(`
      CREATE TABLE IF NOT EXISTS settings (
        user_id TEXT NOT NULL,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, key),
        FOREIGN KEY(user_id) REFERENCES users(id)
      )
    `);

    // Sewing Extension Tables
    db.run(`
      CREATE TABLE IF NOT EXISTS sewing_workers (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        phone TEXT,
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS sewing_parts (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        unit_price REAL NOT NULL DEFAULT 0,
        note TEXT,
        sort_order INTEGER DEFAULT 0,
        updated_at TEXT NOT NULL
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS sewing_addons (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        unit_price REAL NOT NULL DEFAULT 0,
        note TEXT,
        updated_at TEXT NOT NULL
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS sewing_batches (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        status TEXT DEFAULT 'active',
        note TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS sewing_records (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        worker_id TEXT NOT NULL,
        batch_id TEXT,
        date TEXT NOT NULL,
        photos TEXT DEFAULT '[]',
        total_amount REAL NOT NULL DEFAULT 0,
        note TEXT,
        settle_status TEXT DEFAULT 'pending',
        settle_date TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    db.run(`
      CREATE TABLE IF NOT EXISTS sewing_record_lines (
        id TEXT PRIMARY KEY,
        record_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        part_id TEXT NOT NULL,
        quantity INTEGER NOT NULL DEFAULT 1,
        part_unit_price REAL NOT NULL DEFAULT 0,
        addon_ids TEXT DEFAULT '[]',
        addon_total_price REAL NOT NULL DEFAULT 0,
        line_total REAL NOT NULL DEFAULT 0
      )
    `);

    const indexes = [
      'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, revoked_at)',
      'CREATE INDEX IF NOT EXISTS idx_ponds_sync ON ponds(user_id, updated_at)',
      'CREATE INDEX IF NOT EXISTS idx_cycles_sync ON crop_cycles(user_id, updated_at)',
      'CREATE INDEX IF NOT EXISTS idx_cycles_pond ON crop_cycles(user_id, pond_id)',
      'CREATE INDEX IF NOT EXISTS idx_feed_sync ON daily_feed(user_id, updated_at)',
      'CREATE INDEX IF NOT EXISTS idx_feed_pond_date ON daily_feed(user_id, pond_id, date DESC)',
      'CREATE INDEX IF NOT EXISTS idx_costs_sync ON costs(user_id, updated_at)',
      'CREATE INDEX IF NOT EXISTS idx_costs_pond_date ON costs(user_id, pond_id, date DESC)',
      'CREATE INDEX IF NOT EXISTS idx_rev_sync ON revenues(user_id, updated_at)',
      'CREATE INDEX IF NOT EXISTS idx_rev_pond_date ON revenues(user_id, pond_id, date DESC)',
      'CREATE INDEX IF NOT EXISTS idx_med_sync ON medication_log(user_id, updated_at)',
      'CREATE INDEX IF NOT EXISTS idx_med_pond_date ON medication_log(user_id, pond_id, date DESC)',
      'CREATE INDEX IF NOT EXISTS idx_samp_sync ON samplings(user_id, updated_at)',
      'CREATE INDEX IF NOT EXISTS idx_samp_pond_date ON samplings(user_id, pond_id, date DESC)',
      'CREATE INDEX IF NOT EXISTS idx_hist_sync ON historical_records(user_id, updated_at)',
      'CREATE INDEX IF NOT EXISTS idx_settings_sync ON settings(user_id, updated_at)'
    ];
    indexes.forEach((sql) => db.run(sql));

    db.run('SELECT 1', (err) => done && done(err || null));
  });
}

export async function getDb() {
  if (!dbInstance) {
    dbInstance = await openDatabase(DATABASE_PATH);
    console.log('Connected to v3 SQLite (WAL) at:', DATABASE_PATH);
  }
  return dbInstance;
}

export async function dbGet(sql, params = [], customDb = null) {
  const db = customDb || (await getDb());
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row || null);
    });
  });
}

export async function dbAll(sql, params = [], customDb = null) {
  const db = customDb || (await getDb());
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

export async function dbRun(sql, params = [], customDb = null) {
  const db = customDb || (await getDb());
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}
