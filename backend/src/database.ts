import Database, { Database as DatabaseType } from 'better-sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = path.join(__dirname, '..', 'data', 'fumo-tracker.db');

export const db: DatabaseType = new Database(dbPath);
db.pragma('journal_mode = WAL');

export function initializeDatabase(): void {
  // Create shops table
  db.exec(`
    CREATE TABLE IF NOT EXISTS shops (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      url TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create products table
  db.exec(`
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      image_url TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create product_listings table (product availability at shops)
  db.exec(`
    CREATE TABLE IF NOT EXISTS product_listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      shop_id INTEGER NOT NULL,
      url TEXT NOT NULL,
      price REAL,
      currency TEXT DEFAULT 'USD',
      in_stock INTEGER DEFAULT 0,
      last_checked TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
      FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
      UNIQUE(product_id, shop_id)
    )
  `);

  // Create price_history table
  db.exec(`
    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      listing_id INTEGER NOT NULL,
      price REAL NOT NULL,
      in_stock INTEGER NOT NULL,
      recorded_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (listing_id) REFERENCES product_listings(id) ON DELETE CASCADE
    )
  `);

  // Migration: Add embedding column to products table if it doesn't exist
  const columns = db.prepare("PRAGMA table_info(products)").all() as Array<{ name: string }>;
  const hasEmbedding = columns.some(col => col.name === 'embedding');
  if (!hasEmbedding) {
    db.exec(`ALTER TABLE products ADD COLUMN embedding TEXT`);
    console.log('📊 Added embedding column to products table');
  }

  // Migration: Add character_names column to products table if it doesn't exist
  const hasCharacterNames = columns.some(col => col.name === 'character_names');
  if (!hasCharacterNames) {
    db.exec(`ALTER TABLE products ADD COLUMN character_names TEXT`);
    console.log('📊 Added character_names column to products table');
  }

  // Migration: Fix UNIQUE constraint on product_listings
  // Change from UNIQUE(product_id, shop_id) to UNIQUE(url, shop_id)
  // This allows same product to have listings from multiple shops
  try {
    // Check if the old constraint exists by trying to get table info
    const indexList = db.prepare("PRAGMA index_list(product_listings)").all() as Array<{ name: string }>;
    const hasOldConstraint = indexList.some((idx: { name: string }) =>
      idx.name.includes('product_id') && idx.name.includes('shop_id')
    );

    // Check if url_shop_id index exists
    const hasNewConstraint = indexList.some((idx: { name: string }) =>
      idx.name === 'idx_listing_url_shop'
    );

    if (!hasNewConstraint) {
      // Create new index for URL + shop_id uniqueness
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_listing_url_shop ON product_listings(url, shop_id)`);
      console.log('📊 Added unique index on (url, shop_id) for product_listings');
    }
  } catch (error) {
    console.log('📊 Migration check for product_listings constraint completed');
  }

  // Create schedules table for automated scraping
  db.exec(`
    CREATE TABLE IF NOT EXISTS schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      shop_id INTEGER NOT NULL UNIQUE,
      enabled INTEGER DEFAULT 0,
      schedule_type TEXT DEFAULT 'interval',
      interval_minutes INTEGER DEFAULT 60,
      cron_expression TEXT,
      last_run TEXT,
      next_run TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
    )
  `);

  // Create favorites table
  db.exec(`
    CREATE TABLE IF NOT EXISTS favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL UNIQUE,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    )
  `);

  // Create settings table for configuration (SMTP, etc)
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
  `);

  // Create alerts table for monitoring rules
  db.exec(`
    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      keyword TEXT NOT NULL,
      type TEXT NOT NULL, -- 'availability', 'price_below'
      threshold REAL,
      enabled INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create alert_queue table for scheduled notifications
  db.exec(`
    CREATE TABLE IF NOT EXISTS alert_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_name TEXT NOT NULL,
      shop_name TEXT NOT NULL,
      price REAL,
      currency TEXT,
      url TEXT,
      reason TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  console.log('✅ Database initialized');
}
