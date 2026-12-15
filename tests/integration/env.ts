/** Chạy trước mỗi tệp kiểm thử: CSDL kpi_test được dựng lại để các tệp không phụ thuộc thứ tự chạy. */
import { resetTestDatabase } from "./reset-db";

await resetTestDatabase();
