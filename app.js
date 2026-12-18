const SCRIPT_URL = ""; // <-- DIEN URL WEB APP APPS SCRIPT (/exec) VAO DAY, CHI 1 CHO DUY NHAT NAY. Vi du: "https://script.google.com/macros/s/AKfyc.../exec"

// Store Checklist & Photo Report — Frontend (index.html + app.js)
// Backend: Google Apps Script (Code.gs) + Google Sheets Data_Checklist_Cua_Hang.
// Quy tac: 1 lan nop = 1 cong viec = 1 dong trong Bao_Cao_Hang_Ngay.
// Anh nen ngay tren trinh duyet bang <canvas>: width toi da 1280px, quality 0.75.

const STORAGE_KEY = "store_checklist_user";
const MAX_IMAGES = 8;
const MAX_WIDTH = 1280;
const JPEG_QUALITY = 0.75;

const state = {
  user: null,
  categories: [],
  employees: [],
  reportsToday: {},
  reports: [],
  history: [],
  currentReportJob: null,
  currentEditReport: null,
  newPhotos: [],
  editPhotos: []
};

function $(id) { return document.getElementById(id); }

function showToast(message, type) {
  var toast = $("toast");
  toast.textContent = message;
  toast.className = "toast show" + (type ? " " + type : "");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(function () { toast.className = "toast"; }, 3500);
}

function showLoading(show) {
  $("loading").classList.toggle("show", !!show);
}

function openModal(id) { $(id).classList.add("open"); }
function closeModal(id) { $(id).classList.remove("open"); }

function escapeHtml(value) {
  return String(value === null || value === undefined ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normLower(value) {
  return String(value === null || value === undefined ? "" : value).trim().toLowerCase();
}

function isManager() {
  return !!state.user && normLower(state.user.vaiTro) === "quan_ly";
}

function todayInputValue() {
  var now = new Date();
  var y = now.getFullYear();
  var m = String(now.getMonth() + 1).padStart(2, "0");
  var d = String(now.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + d;
}

function inputDateToVN(isoDate) {
  if (!isoDate) return "";
  var parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return parts[2] + "/" + parts[1] + "/" + parts[0];
}

function vnDateToInput(vnDate) {
  if (!vnDate) return "";
  var parts = vnDate.split("/");
  if (parts.length !== 3) return vnDate;
  return parts[2] + "-" + parts[1] + "-" + parts[0];
}

function todayVN() {
  var now = new Date();
  var d = String(now.getDate()).padStart(2, "0");
  var m = String(now.getMonth() + 1).padStart(2, "0");
  var y = now.getFullYear();
  return d + "/" + m + "/" + y;
}

// ===================== GOI API APPS SCRIPT =====================
// Dung Content-Type: text/plain de tranh preflight CORS.
// Apps Script tra JSON qua ContentService (MimeType.JSON).
async function api(action, payload) {
  if (!SCRIPT_URL || SCRIPT_URL.indexOf("https://script.google.com") !== 0) {
    throw new Error("Chua cau hinh SCRIPT_URL. Mo file app.js, dien URL Web App Apps Script vao dong dau tien.");
  }
  var body = Object.assign({}, payload || {}, { action: action });
  var res = await fetch(SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body)
  });
  var text = await res.text();
  var data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error("Apps Script tra ve du lieu khong phai JSON: " + text.slice(0, 200));
  }
  if (!data.ok) throw new Error(data.error || "Loi khong xac dinh tu Apps Script.");
  return data;
}

async function apiWithLoading(action, payload) {
  showLoading(true);
  try {
    return await api(action, payload);
  } finally {
    showLoading(false);
  }
}

// ===================== DANG NHAP / PHIÊN =====================

function saveUser(user) {
  state.user = user;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(user)); } catch (e) {}
}

function loadSavedUser() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function clearUser() {
  state.user = null;
  try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
}

function renderAuth() {
  var loggedIn = !!state.user;
  $("loginView").classList.toggle("hidden", loggedIn);
  $("appView").classList.toggle("hidden", !loggedIn);
  $("userBar").classList.toggle("hidden", !loggedIn);
  if (loggedIn) {
    $("userName").textContent = state.user.tenNV || state.user.maNV;
    $("userCode").textContent = state.user.maNV + " • " + (state.user.email || "");
    var badge = $("userRoleBadge");
    badge.textContent = state.user.vaiTro || "";
    badge.classList.toggle("manager", isManager());
    document.querySelectorAll(".manager-only").forEach(function (el) {
      el.classList.toggle("hidden", !isManager());
    });
    var label = $("scriptUrlLabel");
    if (SCRIPT_URL) label.textContent = "SCRIPT_URL: " + SCRIPT_URL;
  }
}

async function handleLogin(event) {
  event.preventDefault();
  var maNV = $("loginMaNV").value.trim();
  var password = $("loginPassword").value.trim();
  if (!maNV || !password) { showToast("Hay nhap day du Ma_NV va Password.", "error"); return; }
  try {
    var data = await apiWithLoading("login", { maNV: maNV, password: password });
    saveUser(data.user);
    renderAuth();
    showToast("Xin chao " + (data.user.tenNV || data.user.maNV) + "!", "success");
    await loadInitData();
  } catch (err) {
    showToast(err.message || "Dang nhap that bai.", "error");
  }
}

function handleLogout() {
  clearUser();
  state.categories = [];
  state.employees = [];
  state.reportsToday = {};
  state.reports = [];
  state.history = [];
  $("loginPassword").value = "";
  renderAuth();
  showToast("Da dang xuat.");
}

function switchView(viewName) {
  document.querySelectorAll("#mainTabs .tab-btn").forEach(function (btn) {
    btn.classList.toggle("active", btn.getAttribute("data-view") === viewName);
  });
  document.querySelectorAll(".view").forEach(function (view) {
    view.classList.toggle("active", view.id === "view-" + viewName);
  });
  if (viewName === "lich-su") loadReports();
  if (viewName === "danh-muc") renderCategories();
  if (viewName === "nhan-vien") renderEmployees();
  if (viewName === "thay-doi") loadHistory();
}

// ===================== TAI DU LIEU BAN DAU =====================

async function loadInitData() {
  if (!state.user) return;
  $("todayLabel").textContent = todayVN();
  $("filterDate").value = todayInputValue();
  try {
    var catData = await api("getCategories", { maNV: state.user.maNV });
    state.categories = catData.categories || [];
  } catch (err) {
    showToast("Khong tai duoc danh muc: " + err.message, "error");
    state.categories = [];
  }
  try {
    var empData = await api("getEmployees", { maNV: state.user.maNV });
    state.employees = empData.employees || [];
  } catch (err) {
    state.employees = [];
  }
  renderEmployeeFilter();
  await loadReportsToday();
  renderTasks();
  if (isManager()) {
    renderCategories();
    renderEmployees();
  }
}

function renderEmployeeFilter() {
  var select = $("filterEmployee");
  var current = select.value;
  select.innerHTML = '<option value="">Tất cả nhân viên</option>';
  state.employees.forEach(function (emp) {
    var opt = document.createElement("option");
    opt.value = emp.maNV;
    opt.textContent = emp.tenNV + " (" + emp.maNV + ")";
    select.appendChild(opt);
  });
  if (current) select.value = current;
}

async function loadReportsToday() {
  if (!state.user) return;
  try {
    var data = await api("getReports", { maNV: state.user.maNV, ngay: todayVN(), maNVFilter: "" });
    state.reportsToday = {};
    (data.reports || []).forEach(function (rep) {
      state.reportsToday[normLower(rep.congViec)] = rep;
    });
  } catch (err) {
    state.reportsToday = {};
  }
}

// ===================== RENDER DANH SACH VIEC =====================

function jobCardHtml(job) {
  var done = state.reportsToday[normLower(job.maViec)];
  var photoBadge = job.canChupAnh
    ? '<span class="badge photo">📷 Bắt buộc chụp ảnh</span>'
    : '<span class="badge">Ảnh tùy chọn</span>';
  var doneBadge = done
    ? '<span class="badge done">✓ Đã nộp ' + escapeHtml(done.thoiGianHoanThanh || "") + '</span>'
    : '<span class="badge pending">Chưa nộp hôm nay</span>';
  return '<article class="job-card' + (done ? " done-today" : "") + '">' +
    '<div class="job-head"><div><h3>' + escapeHtml(job.tenCongViec) + '</h3>' +
    '<div class="job-code">' + escapeHtml(job.maViec) + ' • ' + escapeHtml(job.loaiViec || "") + '</div></div>' +
    '<div style="text-align:right;">' + photoBadge + '<div style="height:6px;"></div>' + doneBadge + '</div></div>' +
    (job.moTa ? '<p class="job-desc">' + escapeHtml(job.moTa) + '</p>' : '') +
    '<div class="btn-row" style="margin-top:0;">' +
    '<button class="btn-primary" type="button" data-report-job="' + escapeHtml(job.maViec) + '">' +
    (done ? "↻ Nộp lại / ghi đè" : "📋 Nộp báo cáo") + '</button>' +
    (done ? '<button class="btn-outline" type="button" data-view-report="' + escapeHtml(done.idBaoCao) + '">👁️ Xem đã nộp</button>' : '') +
    '</div></article>';
}

function renderTasks() {
  var daily = state.categories.filter(function (c) {
    return c.hienThiNorm === "co" && (normLower(c.loaiViec) === "hằng ngày" || normLower(c.loaiViec) === "hang ngay");
  });
  var adhoc = state.categories.filter(function (c) {
    return c.hienThiNorm === "co" && (normLower(c.loaiViec) === "đột xuất" || normLower(c.loaiViec) === "dot xuat");
  });
  var dailyEl = $("dailyList");
  var adhocEl = $("adhocList");
  dailyEl.innerHTML = daily.length
    ? daily.map(jobCardHtml).join("")
    : '<div class="empty">Chưa có việc hằng ngày đang hiển thị.</div>';
  adhocEl.innerHTML = adhoc.length
    ? adhoc.map(jobCardHtml).join("")
    : '<div class="empty">Chưa có việc đột xuất đang hiển thị.</div>';
  dailyEl.querySelectorAll("[data-report-job]").forEach(bindReportButton);
  adhocEl.querySelectorAll("[data-report-job]").forEach(bindReportButton);
  dailyEl.querySelectorAll("[data-view-report]").forEach(bindViewReportButton);
  adhocEl.querySelectorAll("[data-view-report]").forEach(bindViewReportButton);
}

function bindReportButton(btn) {
  btn.addEventListener("click", function () {
    openReportModal(btn.getAttribute("data-report-job"));
  });
}

function bindViewReportButton(btn) {
  btn.addEventListener("click", function () {
    switchView("lich-su");
    setTimeout(function () {
      var el = document.querySelector('[data-report-id="' + btn.getAttribute("data-view-report") + '"]');
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 300);
  });
}

// ===================== NEN ANH BANG CANVAS =====================

function compressImageFile(file) {
  return new Promise(function (resolve, reject) {
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var w = img.width;
        var h = img.height;
        if (w > MAX_WIDTH) {
          h = Math.round(h * MAX_WIDTH / w);
          w = MAX_WIDTH;
        }
        var canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        var dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
        var base64 = dataUrl.split(",")[1] || "";
        resolve({ data: base64, name: file.name || ("anh_" + Date.now() + ".jpg"), width: w, height: h });
      };
      img.onerror = function () { reject(new Error("Khong doc duoc anh: " + (file.name || ""))); };
      img.src = reader.result;
    };
    reader.onerror = function () { reject(new Error("Khong doc duoc file anh.")); };
    reader.readAsDataURL(file);
  });
}

async function addPhotosFromFiles(fileList, target) {
  var files = Array.prototype.slice.call(fileList || []);
  if (files.length === 0) return;
  var list = target === "edit" ? state.editPhotos : state.newPhotos;
  if (list.length + files.length > MAX_IMAGES) {
    showToast("Toi da " + MAX_IMAGES + " anh cho 1 cong viec. Hien co " + list.length + " anh.", "error");
    return;
  }
  showLoading(true);
  try {
    for (var i = 0; i < files.length; i++) {
      if (!files[i].type || files[i].type.indexOf("image/") !== 0) continue;
      var compressed = await compressImageFile(files[i]);
      list.push(compressed);
      if (list.length >= MAX_IMAGES) break;
    }
  } catch (err) {
    showToast(err.message || "Nen anh that bai.", "error");
  } finally {
    showLoading(false);
  }
  if (target === "edit") renderEditPhotoPreview();
  else renderPhotoPreview();
}

function renderPhotoPreview() {
  var wrap = $("photoPreview");
  wrap.innerHTML = "";
  state.newPhotos.forEach(function (photo, index) {
    var div = document.createElement("div");
    div.className = "preview-item";
    var img = document.createElement("img");
    img.src = "data:image/jpeg;base64," + photo.data;
    img.alt = "Anh " + (index + 1);
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preview-remove";
    btn.textContent = "✕";
    btn.addEventListener("click", function () {
      state.newPhotos.splice(index, 1);
      renderPhotoPreview();
    });
    div.appendChild(img);
    div.appendChild(btn);
    wrap.appendChild(div);
  });
}

function renderEditPhotoPreview() {
  var wrap = $("editPhotoPreview");
  wrap.innerHTML = "";
  state.editPhotos.forEach(function (photo, index) {
    var div = document.createElement("div");
    div.className = "preview-item";
    var img = document.createElement("img");
    img.src = "data:image/jpeg;base64," + photo.data;
    img.alt = "Anh moi " + (index + 1);
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preview-remove";
    btn.textContent = "✕";
    btn.addEventListener("click", function () {
      state.editPhotos.splice(index, 1);
      renderEditPhotoPreview();
    });
    div.appendChild(img);
    div.appendChild(btn);
    wrap.appendChild(div);
  });
}

// ===================== MODAL NOP BAO CAO =====================

function openReportModal(maViec) {
  var job = state.categories.find(function (c) { return normLower(c.maViec) === normLower(maViec); });
  if (!job) { showToast("Khong tim thay cong viec.", "error"); return; }
  state.currentReportJob = job;
  state.newPhotos = [];
  $("reportMaViec").value = job.maViec;
  $("reportModalTitle").textContent = job.tenCongViec;
  $("reportModalDesc").textContent = job.maViec + " • " + (job.loaiViec || "") + (job.moTa ? " • " + job.moTa : "");
  $("reportDaLam").checked = true;
  $("reportGhiChu").value = "";
  $("photoRequiredNote").textContent = job.canChupAnh ? "(bắt buộc ít nhất 1 ảnh)" : "(tùy chọn)";
  var done = state.reportsToday[normLower(job.maViec)];
  var already = $("reportAlready");
  if (done) {
    already.classList.remove("hidden");
    already.innerHTML = "<strong>Đã nộp lúc " + escapeHtml(done.thoiGianHoanThanh || "") + ".</strong><br>" +
      "Ghi chú cũ: " + escapeHtml(done.ghiChu || "(không có)") + "<br>" +
      "Ảnh cũ: " + (done.images ? done.images.length : 0) + " ảnh. Nộp lại sẽ ghi đè và xóa ảnh cũ trên Drive nếu bạn chọn ảnh mới.";
    $("submitReportBtn").textContent = "✅ Nộp lại (ghi đè báo cáo cũ)";
  } else {
    already.classList.add("hidden");
    already.innerHTML = "";
    $("submitReportBtn").textContent = "✅ Nộp báo cáo";
  }
  renderPhotoPreview();
  openModal("reportModal");
}

async function handleSubmitReport(event) {
  event.preventDefault();
  if (!state.user || !state.currentReportJob) return;
  var job = state.currentReportJob;
  var ghiChu = $("reportGhiChu").value.trim();
  var daLam = $("reportDaLam").checked;
  if (job.canChupAnh && state.newPhotos.length === 0) {
    var done = state.reportsToday[normLower(job.maViec)];
    if (!done || !done.images || done.images.length === 0) {
      showToast("Cong viec nay bat buoc chup it nhat 1 anh moi duoc nop.", "error");
      return;
    }
  }
  try {
    var data = await apiWithLoading("submitReport", {
      maNV: state.user.maNV,
      maViec: job.maViec,
      ngay: todayVN(),
      ghiChu: ghiChu,
      daLam: daLam,
      images: state.newPhotos,
      keepOldImages: state.newPhotos.length === 0
    });
    closeModal("reportModal");
    showToast((data.overwritten ? "Da ghi de bao cao cu. " : "Da nop bao cao. ") + "ID: " + data.idBaoCao, "success");
    await loadReportsToday();
    renderTasks();
  } catch (err) {
    showToast(err.message || "Nop bao cao that bai.", "error");
  }
}

// ===================== LICH SU BAO CAO =====================

async function loadReports() {
  if (!state.user) return;
  var ngay = inputDateToVN($("filterDate").value || todayInputValue());
  var maNVFilter = $("filterEmployee").value || "";
  var listEl = $("reportList");
  listEl.innerHTML = '<div class="empty">⏳ Đang tải báo cáo...</div>';
  try {
    var data = await api("getReports", { maNV: state.user.maNV, ngay: ngay, maNVFilter: maNVFilter });
    state.reports = data.reports || [];
    renderReports(ngay);
  } catch (err) {
    listEl.innerHTML = '<div class="empty">Khong tai duoc bao cao: ' + escapeHtml(err.message) + '</div>';
  }
}

function renderReports(ngay) {
  var listEl = $("reportList");
  if (!state.reports.length) {
    listEl.innerHTML = '<div class="empty">Chưa có báo cáo nào ngày ' + escapeHtml(ngay || "") + '.</div>';
    return;
  }
  listEl.innerHTML = state.reports.map(function (rep) {
    var imagesHtml = "";
    if (rep.images && rep.images.length) {
      var thumbs = rep.images.map(function (img) {
        if (img.url) return '<a href="' + escapeHtml(img.url) + '" target="_blank" rel="noopener"><img src="' + escapeHtml(img.url) + '" alt="Anh bao cao" loading="lazy"></a>';
        return '<img src="" alt="Khong tim thay file: ' + escapeHtml(img.name || img.raw || "") + '" title="Khong tim thay file goc tren Drive: ' + escapeHtml(img.name || img.raw || "") + '">';
      }).join("");
      imagesHtml = '<div class="thumb-grid">' + thumbs + '</div>';
    } else {
      imagesHtml = '<p class="small">Không có ảnh.</p>';
    }
    var actions = "";
    if (isManager()) {
      actions = '<div class="btn-row">' +
        '<button class="btn-outline btn-small" type="button" data-edit-report="' + escapeHtml(rep.idBaoCao) + '">✏️ Sửa</button>' +
        '<button class="btn-danger btn-small" type="button" data-delete-report="' + escapeHtml(rep.idBaoCao) + '">🗑️ Xóa</button>' +
        '</div>';
    }
    return '<article class="report-card" data-report-id="' + escapeHtml(rep.idBaoCao) + '">' +
      '<div class="report-meta"><strong>' + escapeHtml(rep.tenCongViec || rep.congViec) + '</strong> ' +
      '<span class="badge ' + (rep.daLam ? "done" : "pending") + '">' + (rep.daLam ? "✓ Đã làm" : "Chưa làm") + '</span></div>' +
      '<div class="report-meta">' + escapeHtml(rep.tenNV || rep.nguoiThucHien) + ' (' + escapeHtml(rep.nguoiThucHien) + ') • ' +
      escapeHtml(rep.ngay) + ' ' + escapeHtml(rep.thoiGianHoanThanh || "") + '</div>' +
      '<div class="report-meta small">ID: ' + escapeHtml(rep.idBaoCao) + ' • ' + escapeHtml(rep.congViec) + '</div>' +
      (rep.ghiChu ? '<p style="margin:8px 0 0;">📝 ' + escapeHtml(rep.ghiChu) + '</p>' : '') +
      imagesHtml + actions + '</article>';
  }).join("");
  listEl.querySelectorAll("[data-edit-report]").forEach(function (btn) {
    btn.addEventListener("click", function () { openEditModal(btn.getAttribute("data-edit-report")); });
  });
  listEl.querySelectorAll("[data-delete-report]").forEach(function (btn) {
    btn.addEventListener("click", function () { handleDeleteReport(btn.getAttribute("data-delete-report")); });
  });
}

function openEditModal(idBaoCao) {
  var rep = state.reports.find(function (r) { return r.idBaoCao === idBaoCao; });
  if (!rep) { showToast("Khong tim thay bao cao.", "error"); return; }
  state.currentEditReport = rep;
  state.editPhotos = [];
  $("editIdBaoCao").value = rep.idBaoCao;
  $("editModalDesc").textContent = (rep.tenCongViec || rep.congViec) + " • " + rep.tenNV + " • " + rep.ngay + " " + (rep.thoiGianHoanThanh || "");
  $("editDaLam").checked = !!rep.daLam;
  $("editGhiChu").value = rep.ghiChu || "";
  $("editReplaceImages").checked = false;
  renderEditPhotoPreview();
  openModal("editModal");
}

async function handleEditReport(event) {
  event.preventDefault();
  if (!state.currentEditReport) return;
  var replaceImages = $("editReplaceImages").checked;
  if (state.currentEditReport.canChupAnh && replaceImages && state.editPhotos.length === 0) {
    showToast("Cong viec bat buoc co anh. Hay chon anh moi truoc khi thay toan bo anh cu.", "error");
    return;
  }
  try {
    var data = await apiWithLoading("updateReport", {
      maNV: state.user.maNV,
      idBaoCao: state.currentEditReport.idBaoCao,
      ghiChu: $("editGhiChu").value.trim(),
      daLam: $("editDaLam").checked,
      images: state.editPhotos,
      replaceImages: replaceImages
    });
    closeModal("editModal");
    showToast(data.message || "Da cap nhat bao cao.", "success");
    await loadReports();
    await loadReportsToday();
    renderTasks();
  } catch (err) {
    showToast(err.message || "Sua bao cao that bai.", "error");
  }
}

async function handleDeleteReport(idBaoCao) {
  if (!confirm("Xoa bao cao " + idBaoCao + "?\nToan bo anh goc cua bao cao nay se bi chuyen vao Thung rac tren Drive.")) return;
  try {
    var data = await apiWithLoading("deleteReport", { maNV: state.user.maNV, idBaoCao: idBaoCao });
    showToast(data.message || "Da xoa bao cao.", "success");
    await loadReports();
    await loadReportsToday();
    renderTasks();
  } catch (err) {
    showToast(err.message || "Xoa bao cao that bai.", "error");
  }
}

// ===================== LICH SU THAY DOI (QUAN LY) =====================

async function loadHistory() {
  if (!state.user || !isManager()) return;
  var listEl = $("historyList");
  listEl.innerHTML = '<div class="empty">⏳ Đang tải lịch sử...</div>';
  try {
    var data = await api("getHistory", { maNV: state.user.maNV });
    state.history = data.history || [];
    renderHistory();
  } catch (err) {
    listEl.innerHTML = '<div class="empty">Khong tai duoc lich su: ' + escapeHtml(err.message) + '</div>';
  }
}

function renderHistory() {
  var listEl = $("historyList");
  if (!state.history.length) {
    listEl.innerHTML = '<div class="empty">Chưa có thay đổi nào được ghi lại.</div>';
    return;
  }
  listEl.innerHTML = state.history.map(function (h) {
    return '<div class="log-item">' +
      '<div><span class="log-time">' + escapeHtml(h.thoiGian || "") + '</span> • <strong>' + escapeHtml(h.loaiThayDoi || "") + '</strong></div>' +
      '<div>' + escapeHtml(h.nguoiThayDoi || h.maNV || "") + (h.maViec ? ' • ' + escapeHtml(h.maViec) : '') + (h.idBaoCao ? ' • ' + escapeHtml(h.idBaoCao) : '') + '</div>' +
      (h.noiDungCu ? '<div class="log-old">Cũ: ' + escapeHtml(h.noiDungCu) + '</div>' : '') +
      (h.noiDungMoi ? '<div class="log-new">Mới: ' + escapeHtml(h.noiDungMoi) + '</div>' : '') +
      '</div>';
  }).join("");
}

// ===================== QUAN LY DANH MUC =====================

function renderCategories() {
  var listEl = $("categoryList");
  if (!state.categories.length) {
    listEl.innerHTML = '<div class="empty">Chưa có danh mục công việc nào.</div>';
    return;
  }
  listEl.innerHTML = state.categories.map(function (cat) {
    var visible = cat.hienThiNorm === "co";
    return '<article class="job-card">' +
      '<div class="job-head"><div><h3>' + escapeHtml(cat.tenCongViec) + '</h3>' +
      '<div class="job-code">' + escapeHtml(cat.maViec) + ' • ' + escapeHtml(cat.loaiViec || "") + '</div></div>' +
      '<span class="badge ' + (visible ? "done" : "hidden-cat") + '">' + (visible ? "Đang hiển thị" : "Đang ẩn") + '</span></div>' +
      (cat.moTa ? '<p class="job-desc">' + escapeHtml(cat.moTa) + '</p>' : '') +
      '<p class="small" style="margin:0 0 10px;">' + (cat.canChupAnh ? "📷 Bắt buộc chụp ảnh" : "Ảnh tùy chọn") + ' • Hien_Thi: ' + escapeHtml(cat.hienThi || "") + '</p>' +
      '<div class="btn-row" style="margin-top:0;">' +
      '<button class="btn-outline btn-small" type="button" data-edit-cat="' + escapeHtml(cat.maViec) + '">✏️ Sửa</button>' +
      '<button class="btn-ghost btn-small" type="button" data-toggle-cat="' + escapeHtml(cat.maViec) + '" data-current="' + escapeHtml(cat.hienThi || "Co") + '">' + (visible ? "👁️ Ẩn" : "👁️ Hiện") + '</button>' +
      '<button class="btn-danger btn-small" type="button" data-delete-cat="' + escapeHtml(cat.maViec) + '">🗑️ Xóa hẳn</button>' +
      '</div></article>';
  }).join("");
  listEl.querySelectorAll("[data-edit-cat]").forEach(function (btn) {
    btn.addEventListener("click", function () { openCategoryModal(btn.getAttribute("data-edit-cat")); });
  });
  listEl.querySelectorAll("[data-toggle-cat]").forEach(function (btn) {
    btn.addEventListener("click", function () { handleToggleCategory(btn.getAttribute("data-toggle-cat"), btn.getAttribute("data-current")); });
  });
  listEl.querySelectorAll("[data-delete-cat]").forEach(function (btn) {
    btn.addEventListener("click", function () { handleDeleteCategory(btn.getAttribute("data-delete-cat")); });
  });
}

function openCategoryModal(maViec) {
  var isNew = !maViec;
  $("categoryModalTitle").textContent = isNew ? "Thêm công việc" : "Sửa công việc";
  $("categoryIsNew").value = isNew ? "true" : "false";
  if (isNew) {
    $("catMaViec").value = "";
    $("catMaViec").readOnly = false;
    $("catTen").value = "";
    $("catLoai").value = "Hằng ngày";
    $("catMoTa").value = "";
    $("catCanChupAnh").checked = false;
    $("catHienThi").value = "Co";
  } else {
    var cat = state.categories.find(function (c) { return normLower(c.maViec) === normLower(maViec); });
    if (!cat) return;
    $("catMaViec").value = cat.maViec;
    $("catMaViec").readOnly = true;
    $("catTen").value = cat.tenCongViec;
    $("catLoai").value = cat.loaiViec || "Hằng ngày";
    $("catMoTa").value = cat.moTa || "";
    $("catCanChupAnh").checked = !!cat.canChupAnh;
    $("catHienThi").value = cat.hienThi || "Co";
  }
  openModal("categoryModal");
}

async function handleSaveCategory(event) {
  event.preventDefault();
  var isNew = $("categoryIsNew").value === "true";
  try {
    var data = await apiWithLoading("saveCategory", {
      maNV: state.user.maNV,
      maViec: $("catMaViec").value.trim(),
      tenCongViec: $("catTen").value.trim(),
      loaiViec: $("catLoai").value,
      moTa: $("catMoTa").value.trim(),
      canChupAnh: $("catCanChupAnh").checked,
      hienThi: $("catHienThi").value,
      isNew: isNew
    });
    closeModal("categoryModal");
    showToast(data.message || "Da luu danh muc.", "success");
    var catData = await api("getCategories", { maNV: state.user.maNV });
    state.categories = catData.categories || [];
    renderCategories();
    await loadReportsToday();
    renderTasks();
  } catch (err) {
    showToast(err.message || "Luu danh muc that bai.", "error");
  }
}

async function handleToggleCategory(maViec, currentHienThi) {
  var cat = state.categories.find(function (c) { return normLower(c.maViec) === normLower(maViec); });
  if (!cat) return;
  var next = normLower(currentHienThi) === "co" ? "Khong" : "Co";
  try {
    await apiWithLoading("saveCategory", {
      maNV: state.user.maNV,
      maViec: cat.maViec,
      tenCongViec: cat.tenCongViec,
      loaiViec: cat.loaiViec,
      moTa: cat.moTa || "",
      canChupAnh: !!cat.canChupAnh,
      hienThi: next,
      isNew: false
    });
    showToast(next === "Co" ? "Da hien lai cong viec." : "Da an cong viec.", "success");
    var catData = await api("getCategories", { maNV: state.user.maNV });
    state.categories = catData.categories || [];
    renderCategories();
    await loadReportsToday();
    renderTasks();
  } catch (err) {
    showToast(err.message || "Doi trang thai that bai.", "error");
  }
}

async function handleDeleteCategory(maViec) {
  if (!confirm("Xoa han danh muc '" + maViec + "'?\nBao cao cu da nop se khong bi xoa, chi xoa dong danh muc nay.")) return;
  try {
    var data = await apiWithLoading("deleteCategory", { maNV: state.user.maNV, maViec: maViec });
    showToast(data.message || "Da xoa danh muc.", "success");
    var catData = await api("getCategories", { maNV: state.user.maNV });
    state.categories = catData.categories || [];
    renderCategories();
    await loadReportsToday();
    renderTasks();
  } catch (err) {
    showToast(err.message || "Xoa danh muc that bai.", "error");
  }
}

// ===================== QUAN LY NHAN VIEN =====================

function renderEmployees() {
  var listEl = $("employeeList");
  if (!state.employees.length) {
    listEl.innerHTML = '<div class="empty">Chưa có nhân viên nào.</div>';
    return;
  }
  listEl.innerHTML = state.employees.map(function (emp) {
    var active = normLower(emp.trangThai) === "dang_lam";
    return '<article class="job-card">' +
      '<div class="job-head"><div><h3>' + escapeHtml(emp.tenNV) + '</h3>' +
      '<div class="job-code">' + escapeHtml(emp.maNV) + ' • ' + escapeHtml(emp.email || "") + '</div></div>' +
      '<div style="text-align:right;"><span class="badge ' + (normLower(emp.vaiTro) === "quan_ly" ? "manager" : "") + '">' + escapeHtml(emp.vaiTro || "") + '</span>' +
      '<div style="height:6px;"></div><span class="badge ' + (active ? "done" : "pending") + '">' + escapeHtml(emp.trangThai || "") + '</span></div></div>' +
      '<div class="btn-row">' +
      '<button class="btn-outline btn-small" type="button" data-edit-emp="' + escapeHtml(emp.maNV) + '">✏️ Sửa / đổi mật khẩu</button>' +
      '<button class="btn-danger btn-small" type="button" data-delete-emp="' + escapeHtml(emp.maNV) + '">🗑️ Xóa</button>' +
      '</div></article>';
  }).join("");
  listEl.querySelectorAll("[data-edit-emp]").forEach(function (btn) {
    btn.addEventListener("click", function () { openEmployeeModal(btn.getAttribute("data-edit-emp")); });
  });
  listEl.querySelectorAll("[data-delete-emp]").forEach(function (btn) {
    btn.addEventListener("click", function () { handleDeleteEmployee(btn.getAttribute("data-delete-emp")); });
  });
}

function openEmployeeModal(maNV) {
  var isNew = !maNV;
  $("employeeModalTitle").textContent = isNew ? "Thêm nhân viên" : "Sửa nhân viên";
  $("empIsNew").value = isNew ? "true" : "false";
  $("empPasswordHint").textContent = isNew ? "(bắt buộc với nhân viên mới)" : "(để trống nếu không đổi mật khẩu)";
  if (isNew) {
    $("empMaNV").value = "";
    $("empMaNV").readOnly = false;
    $("empTenNV").value = "";
    $("empEmail").value = "";
    $("empVaiTro").value = "Nhan_Vien";
    $("empTrangThai").value = "Dang_Lam";
    $("empPassword").value = "";
  } else {
    var emp = state.employees.find(function (e) { return normLower(e.maNV) === normLower(maNV); });
    if (!emp) return;
    $("empMaNV").value = emp.maNV;
    $("empMaNV").readOnly = true;
    $("empTenNV").value = emp.tenNV;
    $("empEmail").value = emp.email || "";
    $("empVaiTro").value = emp.vaiTro || "Nhan_Vien";
    $("empTrangThai").value = emp.trangThai || "Dang_Lam";
    $("empPassword").value = "";
  }
  openModal("employeeModal");
}

async function handleSaveEmployee(event) {
  event.preventDefault();
  var isNew = $("empIsNew").value === "true";
  try {
    var data = await apiWithLoading("saveEmployee", {
      maNV: state.user.maNV,
      employeeMaNV: $("empMaNV").value.trim(),
      tenNV: $("empTenNV").value.trim(),
      email: $("empEmail").value.trim(),
      vaiTro: $("empVaiTro").value,
      trangThai: $("empTrangThai").value,
      password: $("empPassword").value.trim(),
      isNew: isNew
    });
    closeModal("employeeModal");
    showToast(data.message || "Da luu nhan vien.", "success");
    var empData = await api("getEmployees", { maNV: state.user.maNV });
    state.employees = empData.employees || [];
    renderEmployees();
    renderEmployeeFilter();
  } catch (err) {
    showToast(err.message || "Luu nhan vien that bai.", "error");
  }
}

async function handleDeleteEmployee(maNV) {
  if (!confirm("Xoa nhan vien '" + maNV + "'?\nBao cao cu cua nhan vien nay se khong bi xoa.")) return;
  try {
    var data = await apiWithLoading("deleteEmployee", { maNV: state.user.maNV, employeeMaNV: maNV });
    showToast(data.message || "Da xoa nhan vien.", "success");
    var empData = await api("getEmployees", { maNV: state.user.maNV });
    state.employees = empData.employees || [];
    renderEmployees();
    renderEmployeeFilter();
  } catch (err) {
    showToast(err.message || "Xoa nhan vien that bai.", "error");
  }
}

// ===================== GAN SU KIEN + KHOI DONG =====================

function bindEvents() {
  $("loginForm").addEventListener("submit", handleLogin);
  $("logoutBtn").addEventListener("click", handleLogout);
  $("reloadTasksBtn").addEventListener("click", async function () {
    await loadInitData();
    showToast("Da tai lai danh sach.", "success");
  });
  document.querySelectorAll("#mainTabs .tab-btn").forEach(function (btn) {
    btn.addEventListener("click", function () { switchView(btn.getAttribute("data-view")); });
  });
  $("filterBtn").addEventListener("click", loadReports);
  $("filterDate").addEventListener("change", loadReports);
  $("filterEmployee").addEventListener("change", loadReports);
  $("reloadHistoryBtn").addEventListener("click", loadHistory);

  document.querySelectorAll("[data-close]").forEach(function (btn) {
    btn.addEventListener("click", function () { closeModal(btn.getAttribute("data-close")); });
  });
  document.querySelectorAll(".modal-backdrop").forEach(function (backdrop) {
    backdrop.addEventListener("click", function (event) {
      if (event.target === backdrop) backdrop.classList.remove("open");
    });
  });

  $("reportForm").addEventListener("submit", handleSubmitReport);
  $("takePhotoBtn").addEventListener("click", function () { $("photoInputCamera").click(); });
  $("pickPhotoBtn").addEventListener("click", function () { $("photoInputPick").click(); });
  $("photoInputCamera").addEventListener("change", function (event) {
    addPhotosFromFiles(event.target.files, "new");
    event.target.value = "";
  });
  $("photoInputPick").addEventListener("change", function (event) {
    addPhotosFromFiles(event.target.files, "new");
    event.target.value = "";
  });

  $("editForm").addEventListener("submit", handleEditReport);
  $("editPickPhotoBtn").addEventListener("click", function () { $("editPhotoInput").click(); });
  $("editPhotoInput").addEventListener("change", function (event) {
    addPhotosFromFiles(event.target.files, "edit");
    event.target.value = "";
  });

  $("addCategoryBtn").addEventListener("click", function () { openCategoryModal(null); });
  $("categoryForm").addEventListener("submit", handleSaveCategory);

  $("addEmployeeBtn").addEventListener("click", function () { openEmployeeModal(null); });
  $("employeeForm").addEventListener("submit", handleSaveEmployee);
}

document.addEventListener("DOMContentLoaded", function () {
  if (SCRIPT_URL) {
    $("scriptUrlLabel").textContent = "SCRIPT_URL: " + SCRIPT_URL;
  } else {
    $("scriptUrlLabel").textContent = "SCRIPT_URL chưa cấu hình — mở file app.js, điền URL Web App ở dòng đầu tiên.";
  }
  bindEvents();
  var saved = loadSavedUser();
  if (saved && saved.maNV) {
    state.user = saved;
    renderAuth();
    loadInitData();
  } else {
    renderAuth();
  }
});
