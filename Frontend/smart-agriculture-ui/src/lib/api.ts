import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { clearAuth, storedRefreshToken } from './auth'

type RetryConfig = InternalAxiosRequestConfig & { _retried?: boolean }

const baseURL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:5269/api' : '/api')
export const api = axios.create({ baseURL, headers: { 'Content-Type': 'application/json' } })
let accessToken: string | null = null
let refreshInFlight: Promise<string> | null = null
let onSessionExpired: (() => void) | null = null

export const setAccessToken = (token: string | null) => { accessToken = token }
export const getAccessToken = () => accessToken ?? ''
export const setSessionExpiredHandler = (handler: () => void) => { onSessionExpired = handler }
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
  return config
})

api.interceptors.response.use(response => response, async (error: AxiosError) => {
  const original = error.config as RetryConfig | undefined
  if (error.response?.status !== 401 || !original || original._retried || original.url?.includes('/auth/')) throw error
  const refreshToken = storedRefreshToken()
  if (!refreshToken) { clearAuth(); onSessionExpired?.(); throw error }
  original._retried = true
  try {
    if (!refreshInFlight) {
      refreshInFlight = axios.post(`${baseURL}/auth/refresh`, { refreshToken }).then(({ data }) => {
        setAccessToken(data.accessToken)
        sessionStorage.setItem('smartfarm.refresh', data.refreshToken)
        return data.accessToken as string
      }).finally(() => { refreshInFlight = null })
    }
    original.headers.Authorization = `Bearer ${await refreshInFlight}`
    return api(original)
  } catch (refreshError) {
    setAccessToken(null); clearAuth(); onSessionExpired?.()
    throw refreshError
  }
})

export function errorMessage(error: unknown) {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: string; title?: string; errors?: Record<string, string[]> } | string | undefined
    if (typeof data === 'string') return data
    if (data?.message) return data.message
    if (data?.title) return data.title
    if (data?.errors) return Object.values(data.errors).flat().join(' ')
    if (error.response?.status === 403) return 'Bạn không có quyền thực hiện thao tác này.'
    if (!error.response) return 'Không kết nối được API. Kiểm tra backend và địa chỉ API.'
  }
  return 'Đã có lỗi xảy ra. Vui lòng thử lại.'
}

export async function downloadBlob(url: string, fallbackFileName: string) {
  const response = await api.get(url, { responseType: 'blob' })
  const disposition = String(response.headers['content-disposition'] ?? '')
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";\n]+)/i)
  const fileName = match ? decodeURIComponent(match[1].replace(/"/g, '')) : fallbackFileName
  const blobUrl = URL.createObjectURL(response.data)
  const link = document.createElement('a')
  link.href = blobUrl
  link.download = fileName
  link.click()
  URL.revokeObjectURL(blobUrl)
}
