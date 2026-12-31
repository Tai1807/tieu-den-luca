import crypto from "node:crypto";
import express from "express";
import { supabase } from "../supabase.js";
import { optionalAuth, requireAuth, requireAdmin } from "../auth/authMiddleware.js";

const router = express.Router();

export const ORDER_STATUSES = [
  "Đơn mới nhận",
  "Đang chuẩn bị / Đóng gói",
  "Đang vận chuyển",
  "Giao thành công",
  "Từ chối / Trả lại"
];

function generateOrderCode() {
  const suffix = crypto.randomInt(1000, 9999);
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `LUCA-${y}${m}${d}-${suffix}`;
}

function mapOrderRow(row) {
  return {
    id: row.id,
    orderCode: row.order_code,
    userId: row.user_id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerAddress: row.customer_address,
    note: row.note || "",
    totalAmount: row.total_amount,
    status: row.status,
    statusLabel: row.status,
    createdAt: row.created_at,
    items: (row.order_items || []).map((i) => ({
      productId: i.product_id,
      productName: i.product_name,
      unitPrice: i.unit_price,
      quantity: i.quantity
    }))
  };
}

// GET /api/v1/products
router.get("/products", async (_req, res) => {
  const { data, error } = await supabase
    .from("products")
    .select("id, name, description, price, image, badge");

  if (error) {
    return res.status(500).json({ status: 500, error: "DB Error", message: error.message });
  }
  return res.json({ products: data || [] });
});

// POST /api/v1/orders (Guest checkout OR logged-in member checkout)
router.post("/orders", optionalAuth, async (req, res) => {
  try {
    const customerName = String(req.body?.customerName || req.user?.full_name || "").trim();
    const customerPhone = String(req.body?.customerPhone || req.user?.phone || "").trim();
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

    const requestedIds = [...new Set(rawItems.map((i) => String(i?.productId || "").trim()).filter(Boolean))];
    if (requestedIds.length === 0) {
      return res.status(400).json({
        status: 400,
        error: "Bad Request",
        message: "Vui lòng chọn ít nhất 1 sản phẩm để đặt hàng."
      });
    }

    const { data: dbProducts, error: prodErr } = await supabase
      .from("products")
      .select("id, name, price")
      .in("id", requestedIds);

    if (prodErr) throw new Error(prodErr.message);

    const productMap = new Map((dbProducts || []).map((p) => [p.id, p]));
    const itemsToOrder = [];

    for (const entry of rawItems) {
      const productId = String(entry?.productId || "").trim();
      const quantity = Number.parseInt(entry?.quantity, 10) || 0;
      if (!productId || quantity <= 0) continue;

      const product = productMap.get(productId);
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
    const initialStatus = "Đơn mới nhận";

    const { data: insertedOrder, error: orderErr } = await supabase
      .from("orders")
      .insert({
        order_code: orderCode,
        user_id: req.user ? req.user.id : null,
        customer_name: customerName,
        customer_phone: customerPhone,
        customer_address: customerAddress,
        note,
        total_amount: totalAmount,
        status: initialStatus
      })
      .select("id, order_code, status, created_at")
      .single();

    if (orderErr) throw new Error(orderErr.message);

    const { error: itemsErr } = await supabase.from("order_items").insert(
      itemsToOrder.map((item) => ({
        order_id: insertedOrder.id,
        product_id: item.productId,
        product_name: item.productName,
        unit_price: item.unitPrice,
        quantity: item.quantity
      }))
    );

    if (itemsErr) throw new Error(itemsErr.message);

    // Optional Google Sheets sync if still configured
    const sheetsWebhookUrl = process.env.GOOGLE_SHEETS_WEBHOOK_URL;
    if (sheetsWebhookUrl) {
      const totalQuantity = itemsToOrder.reduce((sum, i) => sum + i.quantity, 0);
      const itemsDetailText = itemsToOrder.map((i) => i.productName).join("\n");
      try {
        await fetch(sheetsWebhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderCode,
            createdAt: insertedOrder.created_at,
            customerName,
            customerPhone,
            customerAddress,
            itemsText: itemsDetailText,
            totalQuantity,
            totalAmount,
            note,
            status: initialStatus
          })
        });
      } catch (err) {
        console.error("Lỗi đồng bộ Google Sheets:", err.message);
      }
    }

    return res.status(201).json({
      orderId: insertedOrder.id,
      orderCode,
      status: initialStatus,
      statusLabel: initialStatus,
      customerName,
      customerPhone,
      customerAddress,
      note,
      totalAmount,
      items: itemsToOrder,
      createdAt: insertedOrder.created_at
    });
  } catch (err) {
    return res.status(500).json({
      status: 500,
      error: "Order Error",
      message: err.message || "Không thể tạo đơn hàng, vui lòng thử lại."
    });
  }
});

// GET /api/v1/orders/lookup?codes=LUCA-...,LUCA-... (Guest order status lookup)
router.get("/orders/lookup", async (req, res) => {
  const rawCodes = String(req.query.codes || "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 20);

  if (rawCodes.length === 0) {
    return res.json({ orders: [] });
  }

  const { data, error } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .in("order_code", rawCodes)
    .order("id", { ascending: false });

  if (error) {
    return res.status(500).json({ status: 500, error: "DB Error", message: error.message });
  }

  return res.json({ orders: (data || []).map(mapOrderRow) });
});

// GET /api/v1/orders/my (Logged-in member order history with real-time status)
router.get("/orders/my", requireAuth, async (req, res) => {
  const { data, error } = await supabase
    .from("orders")
    .select("*, order_items(*)")
    .eq("user_id", req.user.id)
    .order("id", { ascending: false });

  if (error) {
    return res.status(500).json({ status: 500, error: "DB Error", message: error.message });
  }

  return res.json({ orders: (data || []).map(mapOrderRow) });
});

// ===== ADMIN ENDPOINTS (Require authenticated ADMIN role) =====

// GET /api/v1/admin/orders
router.get("/admin/orders", requireAuth, requireAdmin, async (req, res) => {
  const statusFilter = String(req.query.status || "").trim();

  let query = supabase
    .from("orders")
    .select("*, order_items(*)")
    .order("id", { ascending: false });

  if (statusFilter && ORDER_STATUSES.includes(statusFilter)) {
    query = query.eq("status", statusFilter);
  }

  const { data, error } = await query;
  if (error) {
    return res.status(500).json({ status: 500, error: "DB Error", message: error.message });
  }

  const orders = (data || []).map(mapOrderRow);
  const totalRevenue = orders
    .filter((o) => o.status !== "Từ chối / Trả lại")
    .reduce((sum, o) => sum + o.totalAmount, 0);

  return res.json({
    orders,
    statuses: ORDER_STATUSES,
    summary: {
      totalOrders: orders.length,
      totalRevenue
    }
  });
});

// PATCH /api/v1/admin/orders/:orderCode/status
router.patch("/admin/orders/:orderCode/status", requireAuth, requireAdmin, async (req, res) => {
  const orderCode = String(req.params.orderCode || "").trim();
  const nextStatus = String(req.body?.status || "").trim();

  if (!ORDER_STATUSES.includes(nextStatus)) {
    return res.status(400).json({
      status: 400,
      error: "Bad Request",
      message: "Trạng thái đơn hàng không hợp lệ."
    });
  }

  const { data, error } = await supabase
    .from("orders")
    .update({ status: nextStatus })
    .eq("order_code", orderCode)
    .select("*, order_items(*)")
    .maybeSingle();

  if (error) {
    return res.status(500).json({ status: 500, error: "DB Error", message: error.message });
  }
  if (!data) {
    return res.status(404).json({
      status: 404,
      error: "Not Found",
      message: "Không tìm thấy đơn hàng."
    });
  }

  return res.json({ order: mapOrderRow(data) });
});

export default router;
