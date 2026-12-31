const API_BASE =
  window.location.port === "5500" || window.location.protocol === "file:"
    ? "http://localhost:3000/api/v1"
    : "/api/v1";
const PLACED_ORDERS_KEY = "luca_placed_orders";
const TOKEN_KEY = "luca_auth_token";
const PENDING_REG_KEY = "pendingRegistration";
const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d)\S{8,50}$/;

const state = {
  token: localStorage.getItem(TOKEN_KEY) || "",
  user: null,
  resendTimerId: null
};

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

function showToast(message) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.add("hidden"), 3000);
}

async function apiFetch(path, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };
  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers
    });
  } catch {
    throw new Error(
      "Không kết nối được máy chủ Backend. Hãy chạy 'npm start' trong Terminal rồi thử lại!"
    );
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || "Có lỗi xảy ra, vui lòng thử lại.");
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// ===== Hero Auto Slider (3s, 1 chiều từ trái sang phải mượt mà) =====
const heroSlider = document.getElementById("heroSlider");
const heroSlides = document.getElementById("heroSlides");
const heroDots = document.querySelectorAll(".hero-dot");
if (heroSlider && heroSlides && heroDots.length > 1) {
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
    syncDots(trackIndex === 1 ? 0 : 1);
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

document.querySelectorAll(".pick-product-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.getAttribute("data-product-id");
    quantities[id] = Math.min(99, (quantities[id] || 0) + 1);
    updatePickerUI();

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
    status: order.status || "Đơn mới nhận",
    statusLabel: order.statusLabel || order.status || "Đơn mới nhận",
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

async function updatePlacedOrdersBadge() {
  const badge = document.getElementById("placedOrdersCount");
  if (!badge) return;
  if (state.user) {
    try {
      const data = await apiFetch("/orders/my");
      badge.textContent = String((data.orders || []).length);
      return;
    } catch {
      // fallback
    }
  }
  badge.textContent = String(getSavedOrders().length);
}

// ===== Submit Đặt Hàng (Guest hoặc Member đều đặt trực tiếp được) =====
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
      await updatePlacedOrdersBadge();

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

// ===== Modal Xem Danh Sách Đơn Đã Đặt (Đồng bộ 2 chiều từ Supabase) =====
const ordersModal = document.getElementById("ordersModal");

async function openOrdersModal() {
  ordersModal.classList.remove("hidden");
  const listEl = document.getElementById("ordersList");
  listEl.innerHTML = "<p>Đang tải thông tin đơn hàng...</p>";

  let displayOrders = [];

  if (state.user) {
    try {
      const data = await apiFetch("/orders/my");
      displayOrders = data.orders || [];
    } catch (err) {
      listEl.innerHTML = `<p style="color:var(--primary)">${err.message}</p>`;
      return;
    }
  } else {
    const localOrders = getSavedOrders();
    if (localOrders.length === 0) {
      listEl.innerHTML = `<p style="color:var(--text-muted)">Bạn chưa đặt đơn hàng nào trên trình duyệt này.</p>`;
      return;
    }
    displayOrders = localOrders;
    try {
      const codes = localOrders.map((o) => o.orderCode);
      const data = await apiFetch(`/orders/lookup?codes=${encodeURIComponent(codes.join(","))}`);
      if (Array.isArray(data.orders) && data.orders.length > 0) {
        const serverMap = new Map(data.orders.map((o) => [o.orderCode, o]));
        displayOrders = localOrders.map((o) => serverMap.get(o.orderCode) || o);
      }
    } catch {
      // fallback to localOrders
    }
  }

  if (displayOrders.length === 0) {
    listEl.innerHTML = `<p style="color:var(--text-muted)">Bạn chưa có đơn hàng nào.</p>`;
    return;
  }

  listEl.innerHTML = displayOrders
    .map(
      (o) => `
      <div class="order-history-card">
        <div class="order-history-top">
          <strong>${o.orderCode}</strong>
          <span class="status-pill ${getStatusClass(o.status)}">${o.statusLabel || o.status}</span>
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

// ===== Optional Auth Modal (Blueprint) =====
document.querySelectorAll(".eye-toggle").forEach((btn) => {
  btn.addEventListener("click", () => {
    const input = document.getElementById(btn.getAttribute("data-target"));
    if (input) input.type = input.type === "password" ? "text" : "password";
  });
});

const authModal = document.getElementById("authModal");
const authTitle = document.getElementById("authModalTitle");
const authAlert = document.getElementById("authAlert");
const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const verifyOtpForm = document.getElementById("verifyOtpForm");
const forgotForm = document.getElementById("forgotForm");
const authTabs = document.querySelectorAll(".auth-tab");

function showAuthAlert(msg, type = "error") {
  authAlert.textContent = msg;
  authAlert.className = `auth-alert ${type}`;
  authAlert.classList.remove("hidden");
}

function clearAuthAlert() {
  authAlert.classList.add("hidden");
  authAlert.textContent = "";
}

function setAuthView(view) {
  clearAuthAlert();
  [loginForm, registerForm, verifyOtpForm, forgotForm].forEach((f) => f.classList.add("hidden"));
  authTabs.forEach((t) => t.classList.remove("active"));

  if (view === "login") {
    loginForm.classList.remove("hidden");
    document.querySelector('.auth-tab[data-tab="login"]').classList.add("active");
    authTitle.textContent = "Đăng Nhập Thành Viên";
  } else if (view === "register") {
    registerForm.classList.remove("hidden");
    document.querySelector('.auth-tab[data-tab="register"]').classList.add("active");
    authTitle.textContent = "Đăng Ký Thành Viên";
  } else if (view === "verify-otp") {
    verifyOtpForm.classList.remove("hidden");
    document.querySelector('.auth-tab[data-tab="register"]').classList.add("active");
    authTitle.textContent = "Xác Thực OTP Kích Hoạt";
  } else if (view === "forgot") {
    forgotForm.classList.remove("hidden");
    authTitle.textContent = "Khôi Phục Mật Khẩu";
  }
}

function startResendCountdown(btn, seconds = 30) {
  clearInterval(state.resendTimerId);
  let remaining = seconds;
  btn.disabled = true;
  btn.textContent = `Gửi lại mã (${remaining}s)`;
  state.resendTimerId = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) {
      clearInterval(state.resendTimerId);
      btn.disabled = false;
      btn.textContent = "Gửi lại mã OTP";
    } else {
      btn.textContent = `Gửi lại mã (${remaining}s)`;
    }
  }, 1000);
}

function restorePendingOtpView(pending) {
  document.getElementById("otpTargetEmail").textContent = pending.email;
  const debugBanner = document.getElementById("debugOtpBanner");
  if (pending.debugOtp) {
    debugBanner.textContent = `Mã OTP thử nghiệm (Dev): ${pending.debugOtp}`;
    debugBanner.classList.remove("hidden");
  } else {
    debugBanner.classList.add("hidden");
  }
  setAuthView("verify-otp");
  const elapsed = Math.floor((Date.now() - (pending.sentAt || Date.now())) / 1000);
  const left = 30 - elapsed;
  const resendBtn = document.getElementById("resendRegisterOtpBtn");
  if (left > 0) startResendCountdown(resendBtn, left);
  else {
    resendBtn.disabled = false;
    resendBtn.textContent = "Gửi lại mã OTP";
  }
}

function openAuthModal(defaultView = "login") {
  const pendingRaw = sessionStorage.getItem(PENDING_REG_KEY);
  if (defaultView === "register" && pendingRaw) {
    try {
      const pending = JSON.parse(pendingRaw);
      if (pending?.email) {
        restorePendingOtpView(pending);
        authModal.classList.remove("hidden");
        return;
      }
    } catch {
      sessionStorage.removeItem(PENDING_REG_KEY);
    }
  }
  setAuthView(defaultView);
  authModal.classList.remove("hidden");
}

function closeAuthModal() {
  authModal.classList.add("hidden");
}

document.getElementById("openLoginBtn").addEventListener("click", () => openAuthModal("login"));
document.getElementById("closeAuthBtn").addEventListener("click", closeAuthModal);
document.getElementById("authBackdrop").addEventListener("click", closeAuthModal);
document.getElementById("goForgotBtn").addEventListener("click", () => setAuthView("forgot"));
document.getElementById("backToLoginBtn").addEventListener("click", () => setAuthView("login"));

authTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    const view = tab.getAttribute("data-tab");
    if (view === "register" && sessionStorage.getItem(PENDING_REG_KEY)) {
      restorePendingOtpView(JSON.parse(sessionStorage.getItem(PENDING_REG_KEY)));
    } else {
      setAuthView(view);
    }
  });
});

registerForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAuthAlert();

  const fullName = document.getElementById("regFullName").value.trim();
  const username = document.getElementById("regUsername").value.trim().toLowerCase();
  const email = document.getElementById("regEmail").value.trim().toLowerCase();
  const phone = document.getElementById("regPhone").value.trim();
  const password = document.getElementById("regPassword").value;

  if (!PASSWORD_REGEX.test(password)) {
    return showAuthAlert(
      "Mật khẩu phải dài 8–50 ký tự, có ít nhất 1 chữ cái và 1 chữ số, không chứa khoảng trắng."
    );
  }

  try {
    const data = await apiFetch("/auth/register", {
      method: "POST",
      body: JSON.stringify({ fullName, username, email, phone, password })
    });
    const pending = { email: data.email, debugOtp: data.debugOtp || null, sentAt: Date.now() };
    sessionStorage.setItem(PENDING_REG_KEY, JSON.stringify(pending));
    restorePendingOtpView(pending);
  } catch (err) {
    showAuthAlert(err.message);
  }
});

verifyOtpForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAuthAlert();
  const pending = JSON.parse(sessionStorage.getItem(PENDING_REG_KEY) || "{}");
  const code = document.getElementById("otpCodeInput").value.trim();

  try {
    const data = await apiFetch("/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify({ target: pending.email, code })
    });
    sessionStorage.removeItem(PENDING_REG_KEY);
    setAuthView("login");
    document.getElementById("loginIdentifier").value = data.target;
    showAuthAlert("Kích hoạt thành công! Mời bạn đăng nhập.", "success");
  } catch (err) {
    showAuthAlert(err.message);
  }
});

document.getElementById("resendRegisterOtpBtn").addEventListener("click", async () => {
  const pending = JSON.parse(sessionStorage.getItem(PENDING_REG_KEY) || "{}");
  if (!pending.email) return;
  try {
    const data = await apiFetch("/auth/send-otp", {
      method: "POST",
      body: JSON.stringify({ target: pending.email })
    });
    const updated = { email: pending.email, debugOtp: data.debugOtp || null, sentAt: Date.now() };
    sessionStorage.setItem(PENDING_REG_KEY, JSON.stringify(updated));
    restorePendingOtpView(updated);
    showAuthAlert("Đã gửi lại mã OTP mới.", "success");
  } catch (err) {
    showAuthAlert(err.message);
  }
});

document.getElementById("cancelPendingRegBtn").addEventListener("click", () => {
  sessionStorage.removeItem(PENDING_REG_KEY);
  setAuthView("register");
});

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAuthAlert();
  const identifier = document.getElementById("loginIdentifier").value.trim();
  const password = document.getElementById("loginPassword").value;

  try {
    const data = await apiFetch("/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password })
    });
    state.token = data.token;
    localStorage.setItem(TOKEN_KEY, data.token);
    state.user = data.user;
    updateAuthHeader();
    await updatePlacedOrdersBadge();
    closeAuthModal();
    showToast(`Chào mừng ${data.user.fullName}!`);
  } catch (err) {
    if (err.data?.requiresOtpActivation && err.data?.email) {
      const pending = { email: err.data.email, sentAt: 0 };
      sessionStorage.setItem(PENDING_REG_KEY, JSON.stringify(pending));
      restorePendingOtpView(pending);
      showAuthAlert(err.message);
      return;
    }
    showAuthAlert(err.message);
  }
});

document.getElementById("sendForgotOtpBtn").addEventListener("click", async () => {
  clearAuthAlert();
  const email = document.getElementById("forgotEmail").value.trim().toLowerCase();
  if (!email) return showAuthAlert("Vui lòng nhập email trước.");
  try {
    const data = await apiFetch("/auth/password/send-otp", {
      method: "POST",
      body: JSON.stringify({ email })
    });
    const banner = document.getElementById("forgotDebugOtpBanner");
    if (data.debugOtp) {
      banner.textContent = `Mã OTP đặt lại mật khẩu (Dev): ${data.debugOtp}`;
      banner.classList.remove("hidden");
    } else {
      banner.classList.add("hidden");
    }
    startResendCountdown(document.getElementById("sendForgotOtpBtn"), 30);
    showAuthAlert("Đã gửi mã OTP đặt lại mật khẩu.", "success");
  } catch (err) {
    showAuthAlert(err.message);
  }
});

forgotForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearAuthAlert();
  const email = document.getElementById("forgotEmail").value.trim().toLowerCase();
  const code = document.getElementById("forgotOtpCode").value.trim();
  const newPassword = document.getElementById("forgotNewPassword").value;

  if (!PASSWORD_REGEX.test(newPassword)) {
    return showAuthAlert(
      "Mật khẩu mới phải dài 8–50 ký tự, có ít nhất 1 chữ cái và 1 chữ số, không khoảng trắng."
    );
  }

  try {
    const data = await apiFetch("/auth/password/reset", {
      method: "POST",
      body: JSON.stringify({ email, code, newPassword })
    });
    setAuthView("login");
    document.getElementById("loginIdentifier").value = email;
    showAuthAlert(data.message, "success");
  } catch (err) {
    showAuthAlert(err.message);
  }
});

document.getElementById("logoutBtn").addEventListener("click", () => {
  state.token = "";
  state.user = null;
  localStorage.removeItem(TOKEN_KEY);
  updateAuthHeader();
  updatePlacedOrdersBadge();
  showToast("Bạn đã đăng xuất.");
});

function updateAuthHeader() {
  const guestBox = document.getElementById("authGuestActions");
  const userBox = document.getElementById("authUserActions");
  const greeting = document.getElementById("userGreeting");
  const adminLink = document.getElementById("adminLinkBtn");

  if (state.user) {
    guestBox.classList.add("hidden");
    userBox.classList.remove("hidden");
    greeting.textContent = `Chào, ${state.user.fullName}`;
    if (state.user.role === "ADMIN") {
      adminLink.classList.remove("hidden");
    } else {
      adminLink.classList.add("hidden");
    }

    const nameInput = document.getElementById("customerName");
    const phoneInput = document.getElementById("customerPhone");
    if (nameInput && !nameInput.value) nameInput.value = state.user.fullName;
    if (phoneInput && !phoneInput.value && state.user.phone) phoneInput.value = state.user.phone;
  } else {
    guestBox.classList.remove("hidden");
    userBox.classList.add("hidden");
    adminLink.classList.add("hidden");
  }
}

// Init
updatePickerUI();
(async function initApp() {
  if (state.token) {
    try {
      state.user = await apiFetch("/auth/me");
    } catch {
      state.token = "";
      state.user = null;
      localStorage.removeItem(TOKEN_KEY);
    }
  }
  updateAuthHeader();
  await updatePlacedOrdersBadge();
  if (sessionStorage.getItem(PENDING_REG_KEY)) {
    openAuthModal("register");
  }
})();
