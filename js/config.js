// サーバー（worker/）を公開したら、そのアドレスを入れる。例：https://kosei-check-api.xxxx.workers.dev
export const API_BASE_DEFAULT = 'https://kosei-check-api.sadakanemotoi.workers.dev';

// 試験用：localStorage の kosei-api で上書きできる
export function apiBase() {
  try { return localStorage.getItem('kosei-api') || API_BASE_DEFAULT; } catch { return API_BASE_DEFAULT; }
}
