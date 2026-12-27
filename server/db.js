import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isVercel = Boolean(process.env.VERCEL);
const dataDir = isVercel ? "/tmp" : path.join(__dirname, "..", "data");
fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, "tieuden.db");
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    phone TEXT,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'MEMBER',
    status TEXT NOT NULL DEFAULT 'inactive',
    deleted_at TEXT DEFAULT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS otp_challenges (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target TEXT NOT NULL,
    purpose TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at INTEGER NOT NULL,
    last_sent_at INTEGER NOT NULL,
    consumed_at INTEGER DEFAULT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_otp_target_purpose
    ON otp_challenges (target, purpose, id DESC);

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    price INTEGER NOT NULL,
    image TEXT NOT NULL,
    badge TEXT DEFAULT NULL
  );

  CREATE TABLE IF NOT EXISTS cart_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    product_id TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (user_id, product_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_code TEXT NOT NULL UNIQUE,
    user_id INTEGER DEFAULT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    customer_address TEXT NOT NULL,
    note TEXT DEFAULT '',
    total_amount INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'PENDING',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id TEXT NOT NULL,
    product_name TEXT NOT NULL,
    unit_price INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  );
`);

// Seed 3 sản phẩm tiêu đen mặc định
const upsertProduct = db.prepare(`
  INSERT INTO products (id, name, description, price, image, badge)
  VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(id) DO UPDATE SET
    name = excluded.name,
    description = excluded.description,
    price = excluded.price,
    image = excluded.image,
    badge = excluded.badge
`);

upsertProduct.run(
  "tieu-03kg",
  "Túi Zip Kính 0.3 kg",
  "Gọn nhẹ, vừa vặn cho gian bếp gia đình hoặc làm quà dùng thử tinh tế.",
  105000,
  "images/tieu-03kg.jpg",
  null
);
upsertProduct.run(
  "tieu-05kg",
  "Túi Zip Kính 0.5 kg",
  "Lựa chọn tiêu chuẩn để sử dụng lâu dài hoặc làm quà biếu lịch sự.",
  175000,
  "images/tieu-05kg.jpg",
  "Bán Chạy Nhất"
);
upsertProduct.run(
  "set-qua-vip",
  "Set Quà Biếu VIP (1 kg)",
  "Gồm 2 túi 0.5kg kèm túi giấy xách sang trọng và thiệp chúc ý nghĩa.",
  350000,
  "images/set-qua-vip.jpg",
  null
);
upsertProduct.run(
  "cafe-rang-hat",
  "Cà Phê Rang Nguyên Hạt (0.5 kg)",
  "Hạt cà phê rang mộc nguyên chất, giữ trọn hương thơm nồng nàn cho pha máy hoặc tự xay tại nhà.",
  150000,
  "images/cafe-rang-hat.jpg",
  null
);
upsertProduct.run(
  "cafe-rang-xay",
  "Cà Phê Rang Xay (0.5 kg)",
  "Thành phẩm sau khi rang và xay mịn vừa chuẩn, tiện lợi pha phin truyền thống hoặc pha máy.",
  150000,
  "images/cafe-rang-xay.jpg",
  null
);
