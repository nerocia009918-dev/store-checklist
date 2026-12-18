# PROJECT_CONTEXT — Store Checklist & Photo Report

## 1. Mục tiêu & Nguyên tắc thiết kế
- **Mục tiêu:** Web app checklist & báo cáo hình ảnh hằng ngày cho cửa hàng (6–8 nhân viên), thay thế/tương thích ngược hoàn toàn với dữ liệu AppSheet cũ.
- **Chi phí vận hành:** 0đ (Frontend Vercel + GitHub, Backend Google Apps Script, Database Google Sheets, Lưu trữ ảnh Google Drive).
- **Trải nghiệm:** Tối ưu cho điện thoại (iPhone/Safari & Android), nén ảnh phía trình duyệt bằng `<canvas>` (max width `1280px`, JPEG quality `0.75`).
- **Quy tắc báo cáo:** 1 lần nộp = 1 công việc = 1 dòng trong `Bao_Cao_Hang_Ngay`. Nộp trùng cùng người + cùng việc + cùng ngày sẽ ghi đè dòng cũ (giữ nguyên `ID_Bao_Cao`, chỉ cập nhật giờ, ghi chú và ảnh) và ghi log vào `Lich_Su_Thay_Doi`.

## 2. Cấu hình Hệ thống & Liên kết (Live)
- **Google Sheets ID:** `1m0FrKkWosjok07l7AKDmoPWVcyhZY2cl2PXZ_QLfEAM` (tên file: `Data_Checklist_Cua_Hang`)
- **Google Drive Folder ID:** `1Yo7jLlKNWjWruirjX3mQSScDbEGxz08a` (tên thư mục: `Bao_Cao_Hang_Ngay_Images`)
- **Apps Script Deployment ID:** `AKfycbyJheBItUuYNfbGpRAUG_EpLzqIGD82MBBmya14EOfcGi-EK6ZbrSdDhKygaq3ksKJ6bQ`
- **Apps Script Web App URL (`SCRIPT_URL` trong `app.js`):**
  `https://script.google.com/macros/s/AKfycbyJheBItUuYNfbGpRAUG_EpLzqIGD82MBBmya14EOfcGi-EK6ZbrSdDhKygaq3ksKJ6bQ/exec`
- **Timezone:** `Asia/Ho_Chi_Minh`

## 3. Kiến trúc File
- **`Code.gs`** (Google Apps Script — Backend API):
  - Nhận request qua `doPost` (JSON body `{ action, ... }`), trả JSON qua `ContentService` (`MimeType.JSON`).
  - Actions: `login`, `getCategories`, `getEmployees`, `getReports`, `getHistory`, `submitReport`, `updateReport`, `deleteReport`, `saveCategory`, `deleteCategory`, `saveEmployee`, `deleteEmployee`.
- **`index.html`** (Frontend UI + CSS):
  - Gồm màn hình đăng nhập, 5 tab (`Báo cáo`, `Lịch sử`, và 3 tab chỉ `Quan_Ly` thấy: `Danh mục`, `Nhân viên`, `Thay đổi`), các modal nộp/sửa báo cáo, thêm/sửa danh mục và nhân viên.
- **`app.js`** (Frontend Logic):
  - Gọi API bằng `Content-Type: text/plain;charset=utf-8` để tránh CORS preflight.
  - Lưu phiên đăng nhập tại `localStorage` (`store_checklist_user`).
  - Nén ảnh tối đa 8 ảnh/việc (`MAX_IMAGES = 8`).

## 4. Cấu trúc Google Sheets (Exact Schema)
1. **`Nhan_Vien`** (lưu ý thứ tự thực tế cột `Password` ở cột C):
   `Ma_NV | Ten_NV | Password | Email | Vai_Tro | Trang_Thai`
   - `Vai_Tro`: `Quan_Ly` / `Nhan_Vien` (chuẩn hóa `.toLowerCase().trim()` vì sheet có viết `Nhan_vien`).
   - `Trang_Thai`: `Dang_Lam` / `Da_Nghi` (chỉ `Dang_Lam` mới đăng nhập được).
   - Lưu ý mật khẩu có số `0` đầu cần format Plain text hoặc thêm dấu nháy đơn `'`.
2. **`Danh_Muc_Viec`**:
   `Ma_Viec | Ten_Cong_Viec | Loai_Viec | Mo_Ta | Can_Chup_Anh | Hien_Thi`
   - `Loai_Viec`: `Hằng ngày` / `Đột xuất`.
   - `Can_Chup_Anh`: boolean `TRUE`/`FALSE` (nếu `TRUE` bắt buộc ít nhất 1 ảnh).
   - `Hien_Thi`: `Co` / `Khong`.
3. **`Bao_Cao_Hang_Ngay`**:
   `ID_Bao_Cao | Ngay | Thoi_Gian_Hoan_Thanh | Nguoi_Thuc_Hien | Cong_Viec | Da_Lam | Hinh_Anh_1..Hinh_Anh_8 | Ghi_Chu`
   - `ID_Bao_Cao`: `[Ma_NV]-[ddmmyyyy]-[HHmmss]` (giờ VN).
   - Ảnh cũ AppSheet dạng `Bao_Cao_Hang_Ngay_Images/ten_file.jpg` được resolve sang `https://lh3.googleusercontent.com/d/{fileId}`.
   - Ảnh mới upload trực tiếp và lưu URL `https://lh3.googleusercontent.com/d/{fileId}`.
   - Tự động chèn `Hinh_Anh_7`, `Hinh_Anh_8` trước `Ghi_Chu` nếu chưa có.
4. **`Lich_Su_Thay_Doi`** (Apps Script tự tạo):
   `Thoi_Gian | Ngay | Nguoi_Thay_Doi | Ma_NV | ID_Bao_Cao | Ma_Viec | Loai_Thay_Doi | Noi_Dung_Cu | Noi_Dung_Moi`

## 5. Phân quyền (RBAC)
- **`Nhan_Vien`:** Đăng nhập, xem & nộp báo cáo công việc (tự động ghi đè nếu trùng ngày), xem lịch sử báo cáo toàn cửa hàng.
- **`Quan_Ly`:** Toàn quyền của nhân viên + sửa/xóa báo cáo (xóa ảnh gốc bằng `setTrashed(true)` trên Drive), thêm/sửa/ẩn/xóa danh mục việc, thêm/sửa/đổi mật khẩu/xóa nhân viên (không tự xóa chính mình), xem tab `Thay đổi`.

## 6. Trạng thái Triển khai & Các lỗi đã xử lý
- **Đã hoàn thành:** Deploy Apps Script + GitHub + Vercel; đăng nhập mobile thành công; upload ảnh Drive & ghi dòng `Bao_Cao_Hang_Ngay` thành công (`admin`, `tan.nd.2`).
- **Đã sửa (index.html):** Lỗi ô `Ngày` và `Nhân viên` đè nhau trên Safari mobile -> chuyển `.filters` sang 1 cột dọc trên mobile, thêm `min-width: 0` và `-webkit-appearance: none`.
- **Đang chờ cập nhật (Code.gs qua Muse):**
  - Thêm `normDateVN()` & `normTimeVN()` để xử lý đối tượng `Date` do Google Sheets trả về (nguyên nhân tab `Lịch sử` không hiển thị báo cáo ngày `18/12/2026`).
  - Sửa `actionSaveEmployee` dùng `headerMap` thay vì mảng cứng khi thêm mới nhân viên (khớp vị trí cột `Password` ở cột C).

## 7. Quy trình cập nhật (Deployment Checklist)
- **Khi sửa `Code.gs`:** Dán code mới vào Apps Script → Save → `Deploy > Manage deployments > Edit > Version: New version > Deploy` (giữ nguyên URL `/exec`).
- **Khi sửa `index.html` hoặc `app.js`:** Commit/Upload đè lên GitHub repo → Vercel tự build & cập nhật sau 10–15 giây.
