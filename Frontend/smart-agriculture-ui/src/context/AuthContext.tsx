import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, setAccessToken, setSessionExpiredHandler } from '../lib/api'
import { clearAuth, saveAuth, storedRefreshToken } from '../lib/auth'
import type { AuthPayload, User } from '../types'

type AuthValue = { user: User | null; loading: boolean; login: (username: string, password: string) => Promise<void>; logout: () => Promise<void>; can: (permission: string) => boolean }
const AuthContext = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const expire = useCallback(() => { setUser(null); setAccessToken(null); clearAuth() }, [])
  useEffect(() => { setSessionExpiredHandler(expire); return () => setSessionExpiredHandler(() => {}) }, [expire])

  useEffect(() => {
    const token = storedRefreshToken()
    if (!token) { setLoading(false); return }
    api.post<AuthPayload>('/auth/refresh', { refreshToken: token })
      .then(({ data }) => { setAccessToken(data.accessToken); setUser(saveAuth(data)) })
      .catch(expire).finally(() => setLoading(false))
  }, [expire])

  const login = useCallback(async (username: string, password: string) => {
    const { data } = await api.post<AuthPayload>('/auth/login', { username, password })
    setAccessToken(data.accessToken)
    setUser(saveAuth(data))
  }, [])
  const logout = useCallback(async () => {
    const refreshToken = storedRefreshToken()
    try { if (refreshToken) await api.post('/auth/logout', { refreshToken }) } finally { expire() }
  }, [expire])
  const value = useMemo(() => ({ user, loading, login, logout, can: (permission: string) => !!user && user.permissions.includes(permission) }), [user, loading, login, logout])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
export function useAuth() { const ctx = useContext(AuthContext); if (!ctx) throw new Error('AuthProvider is missing'); return ctx }
