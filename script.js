const API_BASE =
  window.location.port === "5500" || window.location.protocol === "file:"
    ? "http://localhost:3000/api/v1"
    : "/api/v1";
const PLACED_ORDERS_KEY = "luca_placed_order_codes";

const quantities = {
  "tieu-03kg": 0,
  "tieu-05kg": 0,
  "set-qua-vip": 0
};

const prices = {
  "tieu-03kg": 120000,
  "tieu-05kg": 200000,
  "set-qua-vip": 400000
};

function formatVnd(amount) {
  return Number(amount || 0).toLocaleString("vi-VN") + "đ";
}

function showToast(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add("hidden"), 3000);
}

async function apiFetch(path, options = {}) {
  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {})
      }
    });
  } catch {
    throw new Error(
      "Không kết nối được máy chủ Backend. Hãy chạy 'npm start' trong Terminal rồi thử lại!"
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || "Có lỗi xảy ra, vui lòng thử lại.");
  }
  return data;
}

// ===== Mobile Menu =====
const menuToggle = document.getElementById("menuToggle");
const navMenu = document.getElementById("navMenu");
if (menuToggle && navMenu) {
  menuToggle.addEventListener("click", () => {
    const isOpen = navMenu.classList.toggle("active");
    menuToggle.setAttribute("aria-expanded", String(isOpen));
    menuToggle.setAttribute("aria-label", isOpen ? "Đóng menu" : "Mở menu");
    menuToggle.textContent = isOpen ? "✕" : "☰";
  });

  navMenu.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      navMenu.classList.remove("active");
      menuToggle.setAttribute("aria-expanded", "false");
      menuToggle.setAttribute("aria-label", "Mở menu");
      menuToggle.textContent = "☰";
    });
  });
}

// ===== Multi-item Quantity Picker =====
function updatePickerUI() {
  let total = 0;
  Object.keys(quantities).forEach((id) => {
    const el = document.getElementById(`qty-${id}`);
    if (el) el.textContent = String(quantities[id]);
    total += quantities[id] * prices[id];
  });
  const totalEl = document.getElementById("orderTotalAmount");
  if (totalEl) totalEl.textContent = formatVnd(total);
}

document.querySelectorAll(".picker-row").forEach((row) => {
  const id = row.getAttribute("data-id");
  row.querySelectorAll(".qty-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const delta = Number.parseInt(btn.getAttribute("data-delta"), 10);
      quantities[id] = Math.max(0, Math.min(99, (quantities[id] || 0) + delta));
      updatePickerUI();
    });
  });
});

// Nút "Chọn Mua (+1 vào đơn)" ở 3 thẻ sản phẩm phía trên
document.querySelectorAll(".pick-product-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.getAttribute("data-product-id");
    quantities[id] = Math.min(99, (quantities[id] || 0) + 1);
    updatePickerUI();

    // Nếu đang ở màn hình đặt thành công thì hiện lại form để đặt tiếp
    document.getElementById("orderSuccessBox").classList.add("hidden");
    document.getElementById("orderForm").classList.remove("hidden");

    document.getElementById("dat-hang").scrollIntoView({ behavior: "smooth" });
    showToast("Đã thêm +1 sản phẩm vào đơn hàng bên dưới!");
  });
});

// ===== Lưu & Hiển thị đơn hàng khách đã đặt =====
function getSavedOrderCodes() {
  try {
    return JSON.parse(localStorage.getItem(PLACED_ORDERS_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveOrderCode(code) {
  const codes = getSavedOrderCodes().filter((c) => c !== code);
  codes.unshift(code);
  localStorage.setItem(PLACED_ORDERS_KEY, JSON.stringify(codes.slice(0, 20)));
  updatePlacedOrdersBadge();
}

function updatePlacedOrdersBadge() {
  const badge = document.getElementById("placedOrdersCount");
  if (badge) badge.textContent = String(getSavedOrderCodes().length);
}

// ===== Submit Đặt Hàng =====
const orderForm = document.getElementById("orderForm");
const orderSuccessBox = document.getElementById("orderSuccessBox");
const formMessage = document.getElementById("formMessage");

if (orderForm) {
  orderForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    formMessage.textContent = "";

    const items = Object.entries(quantities)
      .filter(([, qty]) => qty > 0)
      .map(([productId, quantity]) => ({ productId, quantity }));

    if (items.length === 0) {
      formMessage.textContent = "Vui lòng chọn ít nhất 1 sản phẩm ở bảng phía trên.";
      return;
    }

    const customerName = document.getElementById("customerName").value.trim();
    const customerPhone = document.getElementById("customerPhone").value.trim();
    const customerAddress = document.getElementById("customerAddress").value.trim();
    const note = document.getElementById("orderNote").value.trim();

    try {
      const order = await apiFetch("/orders", {
        method: "POST",
        body: JSON.stringify({
          items,
          customerName,
          customerPhone,
          customerAddress,
          note
        })
      });

      saveOrderCode(order.orderCode);

      const itemsListHtml = order.items
        .map((i) => `${i.productName} × ${i.quantity} (${formatVnd(i.unitPrice * i.quantity)})`)
        .join("<br />");

      document.getElementById("successStatusText").textContent = order.statusLabel;
      document.getElementById("successDetails").innerHTML = `
        <p><strong>Mã đơn hàng:</strong> ${order.orderCode}</p>
        <p><strong>Chi tiết sản phẩm:</strong><br />${itemsListHtml}</p>
        <p><strong>Tổng thanh toán:</strong> ${formatVnd(order.totalAmount)}</p>
        <p><strong>Người nhận:</strong> ${order.customerName} — ${order.customerPhone}</p>
        <p><strong>Địa chỉ giao:</strong> ${order.customerAddress}</p>
        ${order.note ? `<p><strong>Ghi chú:</strong> ${order.note}</p>` : ""}
      `;

      orderForm.classList.add("hidden");
      orderSuccessBox.classList.remove("hidden");
    } catch (err) {
      formMessage.textContent = err.message;
    }
  });

  document.getElementById("newOrderBtn").addEventListener("click", () => {
    orderForm.reset();
    quantities["tieu-03kg"] = 0;
    quantities["tieu-05kg"] = 0;
    quantities["set-qua-vip"] = 0;
    updatePickerUI();
    orderSuccessBox.classList.add("hidden");
    orderForm.classList.remove("hidden");
  });
}

// ===== Modal Xem Danh Sách Đơn Đã Đặt =====
const ordersModal = document.getElementById("ordersModal");

async function openOrdersModal() {
  ordersModal.classList.remove("hidden");
  const listEl = document.getElementById("ordersList");
  const codes = getSavedOrderCodes();

  if (codes.length === 0) {
    listEl.innerHTML = `<p style="color:var(--text-muted)">Bạn chưa đặt đơn hàng nào trên trình duyệt này.</p>`;
    return;
  }

  listEl.innerHTML = "<p>Đang tải thông tin đơn hàng...</p>";
  try {
    const data = await apiFetch(`/orders/lookup?codes=${encodeURIComponent(codes.join(","))}`);
    if (!data.orders || data.orders.length === 0) {
      listEl.innerHTML = `<p style="color:var(--text-muted)">Không tìm thấy đơn hàng nào.</p>`;
      return;
    }

    listEl.innerHTML = data.orders
      .map(
        (o) => `
        <div class="order-history-card">
          <div class="order-history-top">
            <strong>${o.orderCode}</strong>
            <span class="success-status-badge" style="margin:0">${o.statusLabel}</span>
          </div>
          <p>${o.items.map((i) => `${i.productName} × ${i.quantity}`).join(" • ")}</p>
          <p><strong>Tổng tiền:</strong> ${formatVnd(o.totalAmount)}</p>
          <p><strong>Giao tới:</strong> ${o.customerName} (${o.customerPhone}) — ${o.customerAddress}</p>
        </div>`
      )
      .join("");
  } catch (err) {
    listEl.innerHTML = `<p style="color:var(--primary)">${err.message}</p>`;
  }
}

document.getElementById("openOrdersBtn").addEventListener("click", openOrdersModal);
document.getElementById("viewOrdersAfterSubmitBtn").addEventListener("click", openOrdersModal);
document.getElementById("closeOrdersBtn").addEventListener("click", () => ordersModal.classList.add("hidden"));
document.getElementById("ordersBackdrop").addEventListener("click", () => ordersModal.classList.add("hidden"));

// Init
updatePickerUI();
updatePlacedOrdersBadge();
