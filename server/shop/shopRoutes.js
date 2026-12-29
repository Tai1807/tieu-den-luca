import crypto from "node:crypto";
import express from "express";
import { db } from "../db.js";

const router = express.Router();

function generateOrderCode() {
  const suffix = crypto.randomInt(1000, 9999);
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `LUCA-${y}${m}${d}-${suffix}`;
}

// GET /api/v1/products
router.get("/products", (_req, res) => {
  const products = db
    .prepare(`SELECT id, name, description, price, image, badge FROM products`)
    .all();
  res.json({ products });
});

// POST /api/v1/orders -> Đặt 1 hoặc nhiều loại sản phẩm cùng lúc (VD: 2 túi 0.3kg + 2 túi 0.5kg)
router.post("/orders", async (req, res) => {
  const customerName = String(req.body?.customerName || "").trim();
  const customerPhone = String(req.body?.customerPhone || "").trim();
  const customerAddress = String(req.body?.customerAddress || "").trim();
  const note = String(req.body?.note || "").trim();
  const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];

  if (!customerName || !customerPhone || !customerAddress) {
    return res.status(400).json({
      status: 400,
      error: "Bad Request",
      message: "Vui lòng nhập đầy đủ họ tên, số điện thoại và địa chỉ giao hàng."
    });
  }

  const getProduct = db.prepare(`SELECT id, name, price FROM products WHERE id = ?`);
  const itemsToOrder = [];

  for (const entry of rawItems) {
    const productId = String(entry?.productId || "").trim();
    const quantity = Number.parseInt(entry?.quantity, 10) || 0;
    if (!productId || quantity <= 0) continue;

    const product = getProduct.get(productId);
    if (!product) {
      return res.status(404).json({
        status: 404,
        error: "Not Found",
        message: `Sản phẩm "${productId}" không tồn tại.`
      });
    }

    itemsToOrder.push({
      productId: product.id,
      productName: product.name,
      unitPrice: product.price,
      quantity: Math.min(99, quantity)
    });
  }

  if (itemsToOrder.length === 0) {
    return res.status(400).json({
      status: 400,
      error: "Bad Request",
      message: "Vui lòng chọn ít nhất 1 sản phẩm để đặt hàng."
    });
  }

  const totalAmount = itemsToOrder.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const orderCode = generateOrderCode();

  const insertOrder = db.prepare(
    `INSERT INTO orders (order_code, user_id, customer_name, customer_phone, customer_address, note, total_amount, status)
     VALUES (?, NULL, ?, ?, ?, ?, ?, 'PENDING')`
  );
  const insertItem = db.prepare(
    `INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity)
     VALUES (?, ?, ?, ?, ?)`
  );

  let orderId;
  db.exec("BEGIN");
  try {
    const result = insertOrder.run(
      orderCode,
      customerName,
      customerPhone,
      customerAddress,
      note,
      totalAmount
    );
    orderId = Number(result.lastInsertRowid);

    for (const item of itemsToOrder) {
      insertItem.run(orderId, item.productId, item.productName, item.unitPrice, item.quantity);
    }
    db.exec("COMMIT");
  } catch {
    db.exec("ROLLBACK");
    return res.status(500).json({
      status: 500,
      error: "Order Error",
      message: "Không thể tạo đơn hàng, vui lòng thử lại."
    });
  }

  const createdAt = new Date().toISOString();
  const statusLabel = "Đặt đơn thành công — Chờ xác nhận";
  const totalQuantity = itemsToOrder.reduce((sum, i) => sum + i.quantity, 0);
  const itemsDetailText = itemsToOrder
    .map(
      (i) =>
        `• ${i.productName} — SL: ${i.quantity} (${(i.unitPrice * i.quantity).toLocaleString("vi-VN")}đ)`
    )
    .join("\n");

  // Gửi đơn sang Google Sheets nếu đã cấu hình GOOGLE_SHEETS_WEBHOOK_URL
  const sheetsWebhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
  if (sheetsWebhookUrl) {
    try {
      await fetch(sheetsWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderCode,
          createdAt,
          customerName,
          customerPhone,
          customerAddress,
          itemsText: itemsDetailText,
          totalQuantity,
          totalAmount,
          note,
          status: "Đơn mới nhận"
        })
      });
    } catch (err) {
      console.error("Lỗi gửi đơn sang Google Sheets:", err.message);
    }
  }

  return res.status(201).json({
    orderId,
    orderCode,
    status: "PENDING",
    statusLabel,
    customerName,
    customerPhone,
    customerAddress,
    note,
    totalAmount,
    items: itemsToOrder,
    createdAt
  });
});

// GET /api/v1/orders/lookup?codes=LUCA-...,LUCA-... -> Tra cứu các đơn khách đã đặt
router.get("/orders/lookup", (req, res) => {
  const rawCodes = String(req.query.codes || "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 20);

  if (rawCodes.length === 0) {
    return res.json({ orders: [] });
  }

  const placeholders = rawCodes.map(() => "?").join(",");
  const orders = db
    .prepare(
      `SELECT id, order_code AS orderCode, customer_name AS customerName,
              customer_phone AS customerPhone, customer_address AS customerAddress,
              note, total_amount AS totalAmount, status, created_at AS createdAt
       FROM orders
       WHERE order_code IN (${placeholders})
       ORDER BY id DESC`
    )
    .all(...rawCodes);

  const getItems = db.prepare(
    `SELECT product_id AS productId, product_name AS productName,
            unit_price AS unitPrice, quantity
     FROM order_items
     WHERE order_id = ?`
  );

  const enriched = orders.map((order) => ({
    ...order,
    statusLabel:
      order.status === "PENDING" ? "Đặt đơn thành công — Chờ xác nhận" : order.status,
    items: getItems.all(order.id)
  }));

  res.json({ orders: enriched });
});

export default router;
