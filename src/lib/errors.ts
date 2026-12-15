export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details: unknown[] = [],
  ) {
    super(message);
  }
}

export const unauthorized = () => new AppError(401, "UNAUTHENTICATED", "Vui lòng đăng nhập để tiếp tục.");
export const forbidden = (message = "Anh/chị không có quyền thực hiện thao tác này.", code = "PERMISSION_DENIED") =>
  new AppError(403, code, message);
export const scopeDenied = () =>
  new AppError(403, "DEPARTMENT_SCOPE_DENIED", "Anh/chị không được phân quyền đối với bộ phận này.");
export const notFound = (what = "Dữ liệu") => new AppError(404, "NOT_FOUND", `${what} không tồn tại hoặc không được phép xem.`);
export const conflict = (code: string, message: string, details: unknown[] = []) => new AppError(409, code, message, details);
export const invalid = (code: string, message: string, details: unknown[] = []) => new AppError(422, code, message, details);
