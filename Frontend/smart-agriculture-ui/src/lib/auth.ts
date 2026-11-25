import type { AuthPayload, User } from '../types'

const REFRESH_KEY = 'smartfarm.refresh'

export function decodeToken(token: string): User {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    const permissions = payload.permission ?? payload.permissions ?? []
    return {
      id: payload.nameid ?? payload.sub ?? payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier'],
      username: payload.unique_name ?? payload.name ?? payload['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'] ?? 'Người dùng',
      email: payload.email,
      role: payload.role ?? payload['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ?? 'Farmer',
      permissions: Array.isArray(permissions) ? permissions : [permissions],
    }
  } catch {
    return { username: 'Người dùng', role: 'Farmer', permissions: [] }
  }
}

export const storedRefreshToken = () => sessionStorage.getItem(REFRESH_KEY)
export function saveAuth(payload: AuthPayload) {
  sessionStorage.setItem(REFRESH_KEY, payload.refreshToken)
  return decodeToken(payload.accessToken)
}
export function clearAuth() { sessionStorage.removeItem(REFRESH_KEY) }
