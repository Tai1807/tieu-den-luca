const API_BASE =
  window.location.port === "5500" || window.location.protocol === "file:"
    ? "http://localhost:3000/api/v1"
    : "/api/v1";
const TOKEN_KEY = "luca_auth_token";

let token = localStorage.getItem(TOKEN_KEY) || "";
let activeFilter = "";

const STATUSES = [
  "Đơn mới nhận",
  "Đang chuẩn bị / Đóng gói",
  "Đang vận chuyển",
  "Giao thành công",
  "Từ chối / Trả lại"
];

function formatVnd(amount) {
  return Number(amount || 0).toLocaleString("vi-VN") + "đ";
}

function formatDateTime(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

function getStatusClass(status) {
  switch (status) {
    case "Đang chuẩn bị / Đóng gói":
      return "status-packing";
    case "Đang vận chuyển":
      return "status-shipping";
    case "Giao thành công":
      return "status-done";
    case "Từ chối / Trả lại":
      return "status-rejected";
    default:
      return "status-new";
  }
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.add("hidden"), 3000);
}

async function apiFetch(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || "Có lỗi xảy ra.");
  }
  return data;
}

document.querySelectorAll(".eye-toggle").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = document.getElementById(btn.getAttribute("data-target"));
    if (input) input.type = input.type === "password" ? "text" : "password";
  });
});

function showAdminLogin(errorMsg = "") {
  document.getElementById("adminLoginBox").classList.remove("hidden");
  document.getElementById("adminDashboard").classList.add("hidden");
  document.getElementById("adminLogoutBtn").classList.add("hidden");

  const alertEl = document.getElementById("adminAlert");
  if (errorMsg) {
    alertEl.textContent = errorMsg;
    alertEl.className = "auth-alert error";
    alertEl.classList.remove("hidden");
  } else {
    alertEl.classList.add("hidden");
  }
}

async function loadOrders() {
  const grid = document.getElementById("adminOrdersGrid");
  grid.innerHTML = "<p>Đang tải đơn hàng...</p>";

  const qs = activeFilter ? `?status=${encodeURIComponent(activeFilter)}` : "";
  try {
    const data = await apiFetch(`/admin/orders${qs}`);
    document.getElementById("statTotalOrders").textContent = String(data.summary.totalOrders);
    document.getElementById("statTotalRevenue").textContent = formatVnd(data.summary.totalRevenue);

    if (!data.orders || data.orders.length === 0) {
      grid.innerHTML = `<p style="color:var(--text-muted)">Chưa có đơn hàng nào ở trạng thái này.</p>`;
      return;
    }

    grid.innerHTML = data.orders
      .map(
        (o) => `
        <article class="admin-order-card">
          <div class="admin-order-top">
            <div>
              <strong>${o.orderCode}</strong>
              <span style="color:var(--text-muted);font-size:0.84rem;margin-left:8px;">${formatDateTime(o.createdAt)}</span>
            </div>
            <span class="status-pill ${getStatusClass(o.status)}">${o.status}</span>
          </div>
          <p><strong>Khách:</strong> ${o.customerName} — <a href="tel:${o.customerPhone}">${o.customerPhone}</a></p>
          <p><strong>Địa chỉ:</strong> ${o.customerAddress}</p>
          <p><strong>Sản phẩm:</strong> ${(o.items || []).map((i) => `${i.productName} × ${i.quantity}`).join(" • ")}</p>
          <p><strong>Tổng tiền:</strong> <span style="color:var(--primary);font-weight:700;">${formatVnd(o.totalAmount)}</span></p>
          ${o.note ? `<p><strong>Ghi chú:</strong> ${o.note}</p>` : ""}
          <div style="display:flex;align-items:center;gap:10px;margin-top:4px;flex-wrap:wrap;">
            <label style="font-size:0.86rem;font-weight:600;">Cập nhật trạng thái:</label>
            <select class="admin-status-select ${getStatusClass(o.status)}" data-code="${o.orderCode}">
              ${STATUSES.map(
                (s) => `<option value="${s}" ${s === o.status ? "selected" : ""}>${s}</option>`
              ).join("")}
            </select>
          </div>
        </article>`
      )
      .join("");

    grid.querySelectorAll(".admin-status-select").forEach((sel) => {
      sel.addEventListener("change", async () => {
        const orderCode = sel.getAttribute("data-code");
        const nextStatus = sel.value;
        try {
          await apiFetch(`/admin/orders/${encodeURIComponent(orderCode)}/status`, {
            method: "PATCH",
            body: JSON.stringify({ status: nextStatus })
          });
          showToast(`Đã cập nhật ${orderCode} → ${nextStatus}`);
          await loadOrders();
        } catch (err) {
          showToast(err.message);
        }
      });
    });
  } catch (err) {
    showAdminLogin(err.message);
  }
}

document.querySelectorAll("#adminFilters .filter-pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#adminFilters .filter-pill").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeFilter = btn.getAttribute("data-status") || "";
    loadOrders();
  });
});

document.getElementById("adminLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const identifier = document.getElementById("adminIdentifier").value.trim();
  const password = document.getElementById("adminPassword").value;

  try {
    const data = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password })
    });
    if (data.role !== "ADMIN") {
      return showAdminLogin("Tài khoản này là thành viên thường, không có quyền Quản trị.");
    }
    token = data.token;
    localStorage.setItem(TOKEN_KEY, token);
    document.getElementById("adminLoginBox").classList.add("hidden");
    document.getElementById("adminDashboard").classList.remove("hidden");
    document.getElementById("adminLogoutBtn").classList.remove("hidden");
    await loadOrders();
  } catch (err) {
    showAdminLogin(err.message);
  }
});

document.getElementById("adminLogoutBtn").addEventListener("click", () => {
  token = "";
  localStorage.removeItem(TOKEN_KEY);
  showAdminLogin();
});

(async function initAdmin() {
  if (!token) return showAdminLogin();
  try {
    const me = await apiFetch("/auth/me");
    if (me.role !== "ADMIN") {
      return showAdminLogin("Tài khoản hiện tại không phải Admin.");
    }
    document.getElementById("adminLoginBox").classList.add("hidden");
    document.getElementById("adminDashboard").classList.remove("hidden");
    document.getElementById("adminLogoutBtn").classList.remove("hidden");
    await loadOrders();
  } catch {
    token = "";
    localStorage.removeItem(TOKEN_KEY);
    showAdminLogin();
  }
})();
