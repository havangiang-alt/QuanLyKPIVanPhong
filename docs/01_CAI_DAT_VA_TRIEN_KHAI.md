# Cài đặt, triển khai, sao lưu

Dành cho người phụ trách kỹ thuật. Chạy mọi lệnh tại thư mục gốc của dự án.

## 1. Cần có

- Docker Desktop (Windows/Mac) hoặc Docker Engine có Compose v2 (Linux).
- Node.js 24 để chạy các lệnh `npm` trên máy (tạo `.env`, sao lưu, kiểm thử).
- Tệp `seed/private/employees_21_from_source.csv` (có sẵn trong bộ tài liệu, chứa dữ liệu cá nhân, không đưa lên Git).

## 2. Chạy lần đầu

```
npm ci
npm run env:init
docker compose up -d --build
```

`env:init` tạo tệp `.env` với mật khẩu ngẫu nhiên. `docker compose up` tự tạo CSDL, chạy migration, nạp 7 nhóm, 88 mã công việc (tất cả chờ lãnh đạo duyệt cho kỳ mới), 21 hồ sơ nhân sự và dữ liệu demo. Chạy lại không tạo trùng, không xóa dữ liệu.

| Bản | Địa chỉ | Dữ liệu |
|---|---|---|
| Chính thức | http://localhost:3100 | Dữ liệu thật, chưa có tài khoản nào |
| Demo | http://localhost:3101 | Giả lập hoàn toàn, có dải màu vàng "DEMO" |

Kiểm tra trạng thái: `docker compose ps` (cột STATUS phải là `healthy`).

## 3. Tạo quản trị viên đầu tiên của bản chính thức

```
docker compose run --rm migrate npm run -s user:create -- --login admin --name "Quản trị hệ thống" --role SYSTEM_ADMIN
```

Lệnh in ra một liên kết dùng một lần (hết hạn sau 72 giờ). Mở liên kết để tự đặt mật khẩu. Các tài khoản còn lại tạo trong màn hình **Tài khoản**.

## 4. Cho máy khác trong công ty truy cập

1. Sửa `APP_URL` trong `.env` thành địa chỉ người dùng sẽ gõ, ví dụ `http://192.168.1.10:3100`. Liên kết kích hoạt dùng địa chỉ này.
2. `docker compose up -d`
3. Mở cổng 3100 trên tường lửa của máy chủ, chỉ cho mạng nội bộ.

Khi dùng qua Internet bắt buộc có HTTPS: đặt một reverse proxy (Caddy, Nginx, IIS) phía trước cổng 3100 và đặt `APP_URL=https://...`. Cookie đăng nhập chỉ bật cờ Secure khi `APP_URL` là `https`. Nên tắt bản demo trên máy chủ thật: `docker compose stop app-demo`.

## 5. Sao lưu và khôi phục

```
npm run backup                                   # bản chính thức
npm run backup -- demo                           # bản demo
npm run restore -- backups/<thư mục>             # khôi phục thử, không đụng dữ liệu đang dùng
```

Mỗi bản sao lưu gồm CSDL, tệp minh chứng/báo cáo đã phát hành và bản kê có mã băm. Lệnh khôi phục luôn tạo CSDL mới rồi đối chiếu số dòng và dữ liệu điểm. Muốn đưa bản khôi phục vào sử dụng:

```
docker compose stop app
npm run restore -- backups/<thư mục> --activate
docker compose start app
```

CSDL cũ không bị xóa, được đổi tên thành `kpi_official_cu_<thời điểm>`.

- Đặt lịch sao lưu hằng ngày bằng Task Scheduler hoặc cron. Phần mềm chưa tự đặt lịch.
- Chép thêm một bản ra máy khác. Thư mục `backups/` chứa dữ liệu cá nhân và không được mã hóa, cần giới hạn người truy cập.
- Giữ riêng một bản `.env`. Mất tệp này sẽ phải đặt lại mật khẩu CSDL.
- Mỗi tháng khôi phục thử một lần.

## 6. Cập nhật phiên bản

```
npm run backup
docker compose up -d --build
```

Migration chỉ thêm cấu trúc, không xóa dữ liệu. **Không chạy `docker compose down -v`**: tham số `-v` xóa toàn bộ dữ liệu.

### Nâng cấp từ bản 5 bộ phận lên 7 nhóm

1. `npm run backup` và `npm run backup -- demo`. Chỉ làm tiếp khi cả hai báo thành công.
2. `npm run restore -- backups/<thư mục>` để chắc chắn bản sao lưu khôi phục được.
3. `docker compose up -d --build`. Migration `0002`, `0003` chạy tự động; dữ liệu và điểm cũ không đổi.
4. Kiểm tra `docker compose ps`, đăng nhập thử, mở lại một báo cáo đã khóa.
5. Cách tính cũ vẫn áp dụng cho tới khi lãnh đạo duyệt "Quy tắc KPI 7 nhóm".

**Lùi lại:** nếu chưa phát sinh dữ liệu mới, dừng ứng dụng rồi chạy:

```
docker compose stop app app-demo jobs jobs-demo
docker compose exec -T db psql -U postgres -d kpi_official -v ON_ERROR_STOP=1 -c "SET ROLE kpi_owner" -f - < drizzle/rollback/kpi7_down.sql
```

Sau đó chạy lại mã nguồn bản cũ. Tập lệnh tự từ chối khi đã có việc, ca, xe, đề xuất hoặc phê duyệt theo quy tắc mới; khi đó dùng bản sao lưu ở bước 1.

### Tác vụ định kỳ

Dịch vụ `jobs` (bản chính thức) và `jobs-demo` chạy 10 phút một lần: tạo việc nháp tuần sau từ thứ Bảy, tự nghiệm thu khi đủ điều kiện, cảnh báo hạn giấy tờ xe. Hai tác vụ đầu chỉ hoạt động sau khi lãnh đạo duyệt thiết lập tương ứng. Chạy tay: `npm run jobs`.

## 7. Chạy không dùng Docker cho ứng dụng (phát triển)

```
docker compose up -d db
npm run db:migrate -- --all
npm run db:seed
npm run db:seed:demo
npm run dev            # bản chính thức, cổng 3100
npm run build && npm run start:demo   # bản demo, cổng 3101
```

Khi đổi giữa cách chạy này và Docker, tệp minh chứng nằm ở hai nơi khác nhau (`storage/` và volume Docker). Nên chọn một cách dùng.

`npm run db:reset:demo` xóa và tạo lại dữ liệu demo. Lệnh từ chối mọi CSDL khác `kpi_demo`.

## 8. Kiểm thử

```
npm run lint
npm run typecheck
npm test                              # công thức, phân quyền, quy trình
npx playwright install chromium --only-shell   # một lần
npm run build && npm run test:e2e     # giao diện
```

Kiểm thử dùng CSDL `kpi_test` riêng và xóa dữ liệu của CSDL đó mỗi lần chạy. Ảnh màn hình và tệp PDF/XLSX/CSV mẫu nằm ở `test-results/anh-man-hinh`.

## 9. Sự cố thường gặp

| Hiện tượng | Cách xử lý |
|---|---|
| `ports are not available` | Cổng 3100/3101/5440 đang bị chiếm. Đổi `APP_PORT`, `DEMO_APP_PORT` hoặc `DB_PORT` trong `.env`, sửa cả `APP_URL` tương ứng |
| Ứng dụng không khởi động | `docker compose logs migrate app` |
| Quên mật khẩu quản trị duy nhất | Tạo quản trị viên khác bằng lệnh ở mục 3, đăng nhập rồi cấp liên kết đặt lại mật khẩu cho tài khoản cũ |
