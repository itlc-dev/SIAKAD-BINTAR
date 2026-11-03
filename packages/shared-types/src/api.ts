export interface ApiMeta { page: number; limit: number; total: number; total_pages: number }
export interface ApiFieldError { field: string; message: string }
export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T | null;
  meta: ApiMeta | null;
  errors: ApiFieldError[] | null;
}
