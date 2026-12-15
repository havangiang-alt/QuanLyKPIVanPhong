# Ứng dụng quản lý KPI - Khối văn phòng

Web App giao việc, nghiệm thu và tính KPI cho 7 nhóm thuộc Trưởng phòng Hành chính: Hành chính, Nhân sự, Lái xe, Lễ tân, Tạp vụ, Bảo vệ, Nhà bếp.

- Giao việc theo tuần (chuyển tiếp, theo kế hoạch, phát sinh), đề xuất của nhân viên, điều phối tải việc.
- Nghiệm thu 100/70/50/0% theo tiêu chí, điểm tính bằng số thập phân chính xác, chống cộng trùng.
- KPI tháng, phê duyệt và khóa kỳ, báo cáo PDF/Excel/CSV có phiên bản, Kế toán xác nhận từng bản.
- Lịch ca và bàn giao hai bên, lịch xe có kiểm tra an toàn, kiểm tra chất lượng.
- Phân quyền kiểm tra tại máy chủ cho 6 vai trò: Quản trị, Lãnh đạo, Trưởng phòng Hành chính, Phụ trách nhóm, Kế toán, Nhân viên.

Công nghệ: Next.js 16, TypeScript, PostgreSQL 16, Drizzle ORM, Docker Compose.

## Chạy thử nhanh

Cần [Docker Desktop](https://www.docker.com/products/docker-desktop/) và [Node.js 24](https://nodejs.org/).

```
git clone https://github.com/havangiang-alt/QuanLyKPIVanPhong.git
cd QuanLyKPIVanPhong
npm ci
npm run env:init
docker compose up -d --build
```

| Bản | Địa chỉ | Ghi chú |
|---|---|---|
| Chính thức | http://localhost:3100 | Chưa có tài khoản, xem mục dưới để tạo quản trị viên đầu tiên |
| Demo | http://localhost:3101 | Dữ liệu giả lập 2 tháng, mật khẩu chung là `DEMO_PASSWORD` trong tệp `.env` |

Tài khoản demo: `admin.demo`, `lanhdao.demo`, `truongphong.hc`, `ketoan.demo`, `phutrach.hc`, `phutrach.lt`, `phutrach.bep`, `phutrach.bv`, `nhanvien.hc1`, `nhanvien.ns1`, `nhanvien.lx1`, `nhanvien.lt1`, `nhanvien.tv1`, `nhanvien.bep1`, `nhanvien.bv1`…

Tạo quản trị viên đầu tiên cho bản chính thức (lệnh in ra liên kết đặt mật khẩu dùng một lần):

```
docker compose run --rm migrate npm run -s user:create -- --login admin --name "Quản trị hệ thống" --role SYSTEM_ADMIN
```

Danh sách nhân sự thật không có trong kho mã. Nhập tại màn hình **Nhân sự** bằng tệp CSV, hoặc đặt tệp vào `seed/private/` (thư mục này không được đưa lên Git).

## Tài liệu

- [Cài đặt, nâng cấp, sao lưu, khôi phục](docs/01_CAI_DAT_VA_TRIEN_KHAI.md)
- [Hướng dẫn sử dụng](docs/02_HUONG_DAN_SU_DUNG.md) và [phần mới của bản 7 nhóm](docs/02_HUONG_DAN_SU_DUNG_7_NHOM.md)
- [Tiến độ và các quyết định đang chờ](docs/KPI7_IMPLEMENTATION_STATUS.md), [quyết định kỹ thuật](docs/KPI7_ADR.md)
- [Kết quả kiểm thử UAT](docs/04_KET_QUA_UAT_7_NHOM.md)
- Hồ sơ phân tích thiết kế gốc: `docs/kpi-7groups-upgrade/`

## Kiểm thử

```
npm run typecheck && npm run lint
npm test                    # cần CSDL kpi_test (có sẵn khi chạy docker compose)
npm run build && npm run test:e2e
```

## Lưu ý bảo mật

- Không đưa tệp `.env`, `seed/private/`, `backups/`, `storage/` lên Git.
- Khi mở ra Internet phải đặt HTTPS phía trước (Caddy, Nginx…) và đặt `APP_URL=https://...`. Nên tắt bản demo trên máy chủ thật.
- Không chạy `docker compose down -v`: tham số `-v` xóa toàn bộ dữ liệu.
