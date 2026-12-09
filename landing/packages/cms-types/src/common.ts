export interface ApiFieldError {
  field: string;
  message: string;
}

export interface ApiMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  meta: ApiMeta | null;
  errors: ApiFieldError[] | null;
}

export interface PaginatedQuery {
  page?: number;
  limit?: number;
  q?: string;
}
