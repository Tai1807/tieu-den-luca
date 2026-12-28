const API_BASE =
  window.location.port === "5500" || window.location.protocol === "file:"
    ? "http://localhost:3000/api/v1"
    : "/api/v1";
const PLACED_ORDERS_KEY = "luca_placed_orders";

const quantities = {
  "tieu-03kg": 0,
  "tieu-05kg": 0,
  "set-qua-vip": 0,
  "cafe-rang-hat": 0,
  "cafe-rang-xay": 0
};

const prices = {
  "tieu-03kg": 105000,
  "tieu-05kg": 175000,
  "set-qua-vip": 300000,
  "cafe-rang-hat": 150000,
  "cafe-rang-xay": 150000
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

// ===== Hero Auto Slider (3s, 1 chiều từ trái sang phải mượt mà) =====
const heroSlider = document.getElementById("heroSlider");
const heroSlides = document.getElementById("heroSlides");
const heroDots = document.querySelectorAll(".hero-dot");
if (heroSlider && heroSlides && heroDots.length > 1) {
  // Track: [0: Clone Coffee, 1: Pepper, 2: Coffee]
  let trackIndex = 1;
  let isTransitioning = false;
  heroSlides.style.transition = "none";
  heroSlides.style.transform = `translate3d(-${trackIndex * 100}%, 0, 0)`;

  const syncDots = (logicalIdx) => {
    heroDots.forEach((dot, i) => dot.classList.toggle("active", i === logicalIdx));
  };

  const slideLeftToRight = (targetTrackIndex) => {
    if (isTransitioning) return;
    isTransitioning = true;
    trackIndex = targetTrackIndex;
    heroSlides.style.transition = "transform 0.85s cubic-bezier(0.25, 0.8, 0.25, 1)";
    heroSlides.style.transform = `translate3d(-${trackIndex * 100}%, 0, 0)`;
    const logicalIdx = trackIndex === 1 ? 0 : 1;
    syncDots(logicalIdx);
  };

  heroSlides.addEventListener("transitionend", (e) => {
    if (e.propertyName !== "transform") return;
    if (trackIndex === 0) {
      heroSlides.style.transition = "none";
      trackIndex = 2;
      heroSlides.style.transform = `translate3d(-${trackIndex * 100}%, 0, 0)`;
      void heroSlides.offsetWidth;
    }
    isTransitioning = false;
  });

  const nextOneWay = () => {
    if (document.hidden) return;
    slideLeftToRight(trackIndex - 1);
  };

  let sliderTimer = setInterval(nextOneWay, 3000);

  heroSlider.addEventListener("mouseenter", () => clearInterval(sliderTimer));
  heroSlider.addEventListener("mouseleave", () => {
    clearInterval(sliderTimer);
    sliderTimer = setInterval(nextOneWay, 3000);
  });

  heroDots.forEach((dot) => {
    dot.addEventListener("click", () => {
      const logicalTarget = Number.parseInt(dot.getAttribute("data-slide"), 10) || 0;
      const targetTrack = logicalTarget === 0 ? 1 : 0;
      if (targetTrack === trackIndex || (logicalTarget === 1 && trackIndex === 2)) return;
      slideLeftToRight(targetTrack);
      clearInterval(sliderTimer);
      sliderTimer = setInterval(nextOneWay, 3000);
    });
  });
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
function getSavedOrders() {
  try {
    const raw = JSON.parse(localStorage.getItem(PLACED_ORDERS_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter((o) => o && typeof o === "object" && o.orderCode) : [];
  } catch {
    return [];
  }
}

function savePlacedOrder(order) {
  const orders = getSavedOrders().filter((o) => o.orderCode !== order.orderCode);
  orders.unshift({
    orderCode: order.orderCode,
    statusLabel: order.statusLabel || "Đặt đơn thành công — Chờ xác nhận",
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    customerAddress: order.customerAddress,
    note: order.note || "",
    totalAmount: order.totalAmount,
    items: order.items || [],
    createdAt: order.createdAt || new Date().toISOString()
  });
  localStorage.setItem(PLACED_ORDERS_KEY, JSON.stringify(orders.slice(0, 20)));
  updatePlacedOrdersBadge();
}

function updatePlacedOrdersBadge() {
  const badge = document.getElementById("placedOrdersCount");
  if (badge) badge.textContent = String(getSavedOrders().length);
}

// ===== Submit Đặt Hàng =====
const orderForm = document.getElementById("orderForm");
const orderSuccessBox = document.getElementById("orderSuccessBox");
const formMessage = document.getElementById("formMessage");
const orderSubmitBtn = document.getElementById("orderSubmitBtn");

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

    if (orderSubmitBtn) {
      orderSubmitBtn.disabled = true;
      orderSubmitBtn.textContent = "Đang gửi đơn...";
    }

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

      savePlacedOrder(order);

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
    } finally {
      if (orderSubmitBtn) {
        orderSubmitBtn.disabled = false;
        orderSubmitBtn.textContent = "Đặt Hàng Ngay";
      }
    }
  });

  document.getElementById("newOrderBtn").addEventListener("click", () => {
    orderForm.reset();
    Object.keys(quantities).forEach((id) => {
      quantities[id] = 0;
    });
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
  const localOrders = getSavedOrders();

  if (localOrders.length === 0) {
    listEl.innerHTML = `<p style="color:var(--text-muted)">Bạn chưa đặt đơn hàng nào trên trình duyệt này.</p>`;
    return;
  }

  let displayOrders = localOrders;
  try {
    const codes = localOrders.map((o) => o.orderCode);
    const data = await apiFetch(`/orders/lookup?codes=${encodeURIComponent(codes.join(","))}`);
    if (Array.isArray(data.orders) && data.orders.length > 0) {
      const serverMap = new Map(data.orders.map((o) => [o.orderCode, o]));
      displayOrders = localOrders.map((o) => serverMap.get(o.orderCode) || o);
    }
  } catch {
    // Giữ nguyên dữ liệu đơn đã lưu trên trình duyệt nếu server tạm reset /tmp
  }

  listEl.innerHTML = displayOrders
    .map(
      (o) => `
      <div class="order-history-card">
        <div class="order-history-top">
          <strong>${o.orderCode}</strong>
          <span class="success-status-badge" style="margin:0">${o.statusLabel}</span>
        </div>
        <p>${(o.items || []).map((i) => `${i.productName} × ${i.quantity}`).join(" • ")}</p>
        <p><strong>Tổng tiền:</strong> ${formatVnd(o.totalAmount)}</p>
        <p><strong>Giao tới:</strong> ${o.customerName} (${o.customerPhone}) — ${o.customerAddress}</p>
      </div>`
    )
    .join("");
}

document.getElementById("openOrdersBtn").addEventListener("click", openOrdersModal);
document.getElementById("viewOrdersAfterSubmitBtn").addEventListener("click", openOrdersModal);
document.getElementById("closeOrdersBtn").addEventListener("click", () => ordersModal.classList.add("hidden"));
document.getElementById("ordersBackdrop").addEventListener("click", () => ordersModal.classList.add("hidden"));

// Init
updatePickerUI();
updatePlacedOrdersBadge();
