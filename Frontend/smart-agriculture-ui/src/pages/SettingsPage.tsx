import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Bell,
  Check,
  ChevronRight,
  CircleHelp,
  KeyRound,
  Laptop,
  LogOut,
  Moon,
  RefreshCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Trash2,
  UserRound,
  Users,
  Wifi,
} from 'lucide-react'
import { PageHeading, Button, FieldLabel } from '../components/Primitives'
import { useAuth } from '../context/AuthContext'
import { api, errorMessage } from '../lib/api'
import { useLanguage } from '../context/LanguageContext'

type SettingsTab = 'account' | 'appearance' | 'notifications' | 'security' | 'iot' | 'system' | 'users'
type CurrentAccount = { username?: string; email?: string; role?: string; fullName?: string; Username?: string; Email?: string; Role?: string }
type SessionItem = { id: number; createdAt: string; expiresAt: string; revokedAt?: string; isActive: boolean }
type TelegramStatus = { configured: boolean; chatIdMasked?: string; hint?: string }

const tabs: { id: SettingsTab; label: string; icon: typeof UserRound; admin?: boolean }[] = [
  { id: 'account', label: 'Tài khoản', icon: UserRound },
  { id: 'appearance', label: 'Giao diện', icon: Laptop },
  { id: 'notifications', label: 'Thông báo', icon: Bell },
  { id: 'security', label: 'Bảo mật', icon: ShieldCheck },
  { id: 'iot', label: 'IoT', icon: Wifi },
  { id: 'system', label: 'Hệ thống', icon: SlidersHorizontal, admin: true },
  { id: 'users', label: 'Người dùng', icon: Users, admin: true },
]
const notificationDefaults = { iot: true, care: true }
const toDate = (v: string) => new Date(/(Z|[+-]\d\d:\d\d)$/.test(v) ? v : `${v}Z`)

export function SettingsPage() {
  const { user, logout } = useAuth()
  const { t, tr, language, setLanguage } = useLanguage()
  const locale = language === 'en' ? 'en-US' : 'vi-VN'
  const [params, setParams] = useSearchParams()
  const isAdmin = user?.role === 'Admin'
  const availableTabs = tabs.filter(tab => !tab.admin || isAdmin)
  const requestedTab = params.get('tab') as SettingsTab | null
  const activeTab = availableTabs.some(tab => tab.id === requestedTab) ? requestedTab! : 'account'

  const [account, setAccount] = useState<CurrentAccount>({})
  const [theme, setTheme] = useState<'light' | 'dark'>(() => (localStorage.getItem('smartfarm.theme') === 'dark' ? 'dark' : 'light'))
  const [notifications, setNotifications] = useState(notificationDefaults)
  const [saved, setSaved] = useState(false)

  // Telegram notification state
  const [telegram, setTelegram] = useState<TelegramStatus | null>(null)
  const [telegramBusy, setTelegramBusy] = useState(false)
  const [telegramFeedback, setTelegramFeedback] = useState<{ ok: boolean; text: string } | null>(null)

  // Security: Change password + Sessions
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '', revokeOthers: true })
  const [pwBusy, setPwBusy] = useState(false)
  const [pwFeedback, setPwFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [sessions, setSessions] = useState<SessionItem[]>([])
  const [sessionsLoading, setSessionsLoading] = useState(false)

  const loadSessions = useCallback(async () => {
    setSessionsLoading(true)
    try {
      const { data } = await api.get<SessionItem[]>('/auth/sessions')
      setSessions(Array.isArray(data) ? data : [])
    } catch {
      setSessions([])
    } finally {
      setSessionsLoading(false)
    }
  }, [])

  useEffect(() => {
    api.get<CurrentAccount>('/users/me').then(({ data }) => setAccount(data)).catch(() => undefined)
    api.get<TelegramStatus>('/notifications/telegram/status').then(({ data }) => setTelegram(data)).catch(() => undefined)
    try {
      const stored = localStorage.getItem('smartfarm.notification-preferences')
      if (stored) setNotifications({ ...notificationDefaults, ...JSON.parse(stored) })
    } catch {
      /* Ignore invalid local preferences. */
    }
  }, [])

  useEffect(() => {
    if (activeTab === 'security') void loadSessions()
  }, [activeTab, loadSessions])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('smartfarm.theme', theme)
  }, [theme])

  function saveNotifications(next: typeof notificationDefaults) {
    setNotifications(next)
    localStorage.setItem('smartfarm.notification-preferences', JSON.stringify(next))
    setSaved(true)
    window.setTimeout(() => setSaved(false), 1800)
  }

  async function sendTelegramTest() {
    setTelegramBusy(true)
    setTelegramFeedback(null)
    try {
      const { data } = await api.post<{ sent: boolean; message: string }>('/notifications/telegram/test')
      setTelegramFeedback({ ok: data.sent, text: data.message })
    } catch (e) {
      setTelegramFeedback({ ok: false, text: errorMessage(e) })
    } finally {
      setTelegramBusy(false)
    }
  }

  async function submitPasswordChange(event: FormEvent) {
    event.preventDefault()
    setPwFeedback(null)
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setPwFeedback({ ok: false, text: tr('Mật khẩu xác nhận không khớp.', 'Confirmation password does not match.') })
      return
    }
    setPwBusy(true)
    try {
      const { data } = await api.post<{ message: string }>('/auth/change-password', {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
        revokeOtherSessions: pwForm.revokeOthers,
      })
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '', revokeOthers: true })
      setPwFeedback({ ok: true, text: data.message || tr('Đổi mật khẩu thành công.', 'Password updated successfully.') })
      void loadSessions()
    } catch (e) {
      setPwFeedback({ ok: false, text: errorMessage(e) })
    } finally {
      setPwBusy(false)
    }
  }

  async function revokeOneSession(id: number) {
    try {
      await api.delete(`/auth/sessions/${id}`)
      await loadSessions()
    } catch (e) {
      setPwFeedback({ ok: false, text: errorMessage(e) })
    }
  }

  async function revokeAllSessions() {
    if (!window.confirm(tr('Thu hồi toàn bộ phiên đăng nhập trên mọi thiết bị?', 'Revoke all active sessions on every device?'))) return
    try {
      const { data } = await api.post<{ message: string }>('/auth/sessions/revoke-all')
      setPwFeedback({ ok: true, text: data.message })
      await loadSessions()
    } catch (e) {
      setPwFeedback({ ok: false, text: errorMessage(e) })
    }
  }

  const username = account.username ?? account.Username ?? user?.username ?? '—'
  const email = account.email ?? account.Email ?? user?.email ?? t('Chưa có email trong thông tin phiên')
  const role = account.role ?? account.Role ?? user?.role ?? 'Farmer'

  return (
    <div className="settings-page">
      <PageHeading eyebrow={t('Tùy chỉnh không gian làm việc')} title={t('Cài đặt')} description={t('Quản lý tài khoản và tùy chọn sử dụng SmartFarm.')} />
      <div className="settings-layout">
        <nav className="settings-nav" aria-label={t('Nhóm cài đặt')}>
          {availableTabs.map(tab => (
            <button key={tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => setParams({ tab: tab.id })}>
              <tab.icon size={17} />
              <span>{t(tab.label)}</span>
              <ChevronRight size={15} />
            </button>
          ))}
        </nav>
        <section className="settings-content">
          {activeTab === 'account' && (
            <SettingsSection title="Hồ sơ cá nhân" description="Thông tin tài khoản đang đăng nhập.">
              <div className="settings-profile">
                <span className="settings-avatar">{username.slice(0, 1).toUpperCase()}</span>
                <div>
                  <strong>{account.fullName ?? username}</strong>
                  <small>{t(role === 'Admin' ? 'Quản trị viên · Admin' : 'Nông hộ · Farmer')}</small>
                </div>
              </div>
              <div className="settings-info-grid">
                <Info label={t('Tên đăng nhập')} value={username} />
                <Info label={t('Email')} value={email} />
                <Info label={t('Vai trò')} value={t(role === 'Admin' ? 'Quản trị viên' : 'Nông hộ')} />
              </div>
            </SettingsSection>
          )}

          {activeTab === 'appearance' && (
            <SettingsSection title="Giao diện" description="Tùy chỉnh cách SmartFarm hiển thị trên thiết bị này.">
              <SettingRow icon={Sun} title="Sáng" detail="Giao diện sáng mặc định">
                <input type="radio" name="theme" checked={theme === 'light'} onChange={() => setTheme('light')} />
              </SettingRow>
              <SettingRow icon={Moon} title="Tối" detail="Lưu lựa chọn trong trình duyệt hiện tại">
                <input type="radio" name="theme" checked={theme === 'dark'} onChange={() => setTheme('dark')} />
              </SettingRow>
              <div className="setting-language">
                <div>
                  <strong>{t('Ngôn ngữ')}</strong>
                  <small>{t('Ngôn ngữ hiện có')}</small>
                </div>
                <select className="language-select" value={language} onChange={event => setLanguage(event.target.value as 'vi' | 'en')} aria-label={t('Ngôn ngữ')}>
                  <option value="vi">Tiếng Việt</option>
                  <option value="en">English</option>
                </select>
              </div>
            </SettingsSection>
          )}

          {activeTab === 'notifications' && (
            <SettingsSection title="Thông báo cá nhân" description="Cấu hình kênh cảnh báo trình duyệt và Telegram Bot.">
              <SettingRow icon={Bell} title="Cảnh báo IoT" detail="Ưu tiên theo dõi cảnh báo cảm biến">
                <Toggle checked={notifications.iot} onChange={value => saveNotifications({ ...notifications, iot: value })} />
              </SettingRow>
              <SettingRow icon={CircleHelp} title="Lịch chăm sóc" detail="Ưu tiên theo dõi việc đến hạn và quá hạn">
                <Toggle checked={notifications.care} onChange={value => saveNotifications({ ...notifications, care: value })} />
              </SettingRow>
              {saved && (
                <div className="settings-saved">
                  <Check size={15} />
                  {t('Đã lưu tùy chọn')}
                </div>
              )}

              <div className="telegram-card">
                <div className="telegram-card-head">
                  <div>
                    <strong>{tr('Kênh thông báo Telegram Bot (Realtime Push)', 'Telegram Bot Push Alerts')}</strong>
                    <small>
                      {tr(
                        'Tự động gửi tin nhắn ngay tới Telegram khi có cảnh báo IoT khẩn cấp, mất tín hiệu cảm biến hoặc dừng máy bơm khẩn cấp.',
                        'Automatically sends Telegram messages on urgent IoT alerts, offline sensors, or pump emergency stops.',
                      )}
                    </small>
                  </div>
                  <span className={`pill ${telegram?.configured ? 'active' : 'neutral'}`}>
                    {telegram?.configured ? tr('Đã kết nối', 'Connected') : tr('Chưa cấu hình', 'Not configured')}
                  </span>
                </div>
                {telegram?.configured ? (
                  <p className="telegram-meta">
                    Chat ID: <code>{telegram.chatIdMasked}</code>
                  </p>
                ) : (
                  <p className="telegram-meta">
                    {tr(
                      'Thiết lập 2 biến môi trường Telegram__BotToken và Telegram__ChatId trên Render để kích hoạt.',
                      'Set Telegram__BotToken and Telegram__ChatId environment variables on Render to enable.',
                    )}
                  </p>
                )}
                {isAdmin && (
                  <div className="telegram-actions">
                    <Button variant="secondary" disabled={telegramBusy || !telegram?.configured} onClick={() => void sendTelegramTest()}>
                      <Send size={14} />
                      {telegramBusy ? tr('Đang gửi...', 'Sending...') : tr('Gửi tin nhắn thử Telegram', 'Send Telegram test message')}
                    </Button>
                  </div>
                )}
                {telegramFeedback && (
                  <div className={`notice ${telegramFeedback.ok ? 'iot-notice-success' : 'notice-error'}`}>{telegramFeedback.text}</div>
                )}
              </div>
            </SettingsSection>
          )}

          {activeTab === 'security' && (
            <SettingsSection title="Bảo mật tài khoản" description="Đổi mật khẩu và quản lý các phiên đăng nhập đang hoạt động.">
              <div className="settings-info-grid">
                <Info label={t('Tài khoản')} value={username} />
                <Info label={t('Thời hạn refresh token')} value={language === 'en' ? '7 days' : '7 ngày'} />
                <Info label={t('Access token')} value={language === 'en' ? '15 minutes, auto-refreshed' : '15 phút, tự làm mới'} />
              </div>

              <form className="security-pw-form" onSubmit={submitPasswordChange}>
                <h4>
                  <KeyRound size={15} />
                  {tr('Đổi mật khẩu', 'Change password')}
                </h4>
                <div className="security-pw-grid">
                  <FieldLabel label={tr('Mật khẩu hiện tại', 'Current password')}>
                    <input
                      type="password"
                      required
                      value={pwForm.currentPassword}
                      onChange={e => setPwForm(p => ({ ...p, currentPassword: e.target.value }))}
                    />
                  </FieldLabel>
                  <FieldLabel label={tr('Mật khẩu mới (tối thiểu 6 ký tự)', 'New password (min 6 chars)')}>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={pwForm.newPassword}
                      onChange={e => setPwForm(p => ({ ...p, newPassword: e.target.value }))}
                    />
                  </FieldLabel>
                  <FieldLabel label={tr('Xác nhận mật khẩu mới', 'Confirm new password')}>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={pwForm.confirmPassword}
                      onChange={e => setPwForm(p => ({ ...p, confirmPassword: e.target.value }))}
                    />
                  </FieldLabel>
                </div>
                <label className="security-checkbox">
                  <input
                    type="checkbox"
                    checked={pwForm.revokeOthers}
                    onChange={e => setPwForm(p => ({ ...p, revokeOthers: e.target.checked }))}
                  />
                  <span>{tr('Thu hồi các phiên đăng nhập cũ sau khi đổi mật khẩu', 'Revoke existing sessions after changing password')}</span>
                </label>
                {pwFeedback && <div className={`notice ${pwFeedback.ok ? 'iot-notice-success' : 'notice-error'}`}>{pwFeedback.text}</div>}
                <div className="security-actions">
                  <Button type="submit" disabled={pwBusy}>
                    {pwBusy ? t('Đang lưu...') : tr('Cập nhật mật khẩu', 'Update password')}
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => void logout()}>
                    <LogOut size={14} />
                    {t('Đăng xuất phiên này')}
                  </Button>
                </div>
              </form>

              <div className="sessions-section">
                <div className="sessions-head">
                  <div>
                    <h4>{tr('Phiên đăng nhập gần đây', 'Recent login sessions')}</h4>
                    <small>{tr('Quản lý Refresh Token đang hoạt động của tài khoản.', 'Manage active refresh token sessions for this account.')}</small>
                  </div>
                  <div className="sessions-tools">
                    <Button variant="secondary" onClick={() => void loadSessions()} disabled={sessionsLoading}>
                      <RefreshCw size={13} />
                    </Button>
                    <Button variant="quiet" onClick={() => void revokeAllSessions()}>
                      {tr('Thu hồi tất cả', 'Revoke all')}
                    </Button>
                  </div>
                </div>
                <div className="sessions-list">
                  {sessions.map(item => (
                    <div className="session-row" key={item.id}>
                      <div>
                        <strong>
                          {tr(`Phiên #${item.id}`, `Session #${item.id}`)}{' '}
                          <span className={`pill ${item.isActive ? 'active' : 'neutral'}`}>
                            {item.isActive ? tr('Đang hoạt động', 'Active') : tr('Đã thu hồi / Hết hạn', 'Revoked / Expired')}
                          </span>
                        </strong>
                        <small>
                          {tr('Tạo lúc:', 'Created:')} {toDate(item.createdAt).toLocaleString(locale)} · {tr('Hết hạn:', 'Expires:')}{' '}
                          {toDate(item.expiresAt).toLocaleDateString(locale)}
                        </small>
                      </div>
                      {item.isActive && (
                        <button type="button" className="row-action danger" title={tr('Thu hồi phiên', 'Revoke session')} onClick={() => void revokeOneSession(item.id)}>
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                  {!sessionsLoading && sessions.length === 0 && (
                    <p className="settings-notice">{tr('Chưa ghi nhận phiên nào.', 'No sessions recorded.')}</p>
                  )}
                </div>
              </div>
            </SettingsSection>
          )}

          {activeTab === 'iot' && (
            <SettingsSection
              title="Cài đặt IoT"
              description={isAdmin ? 'Quản lý thiết bị và ngưỡng cảnh báo toàn hệ thống.' : 'Quản lý cảm biến và ngưỡng trong phạm vi trang trại của bạn.'}
            >
              <div className="settings-link-card">
                <span className="settings-row-icon">
                  <Wifi size={18} />
                </span>
                <div>
                  <strong>{t('Thiết bị & ngưỡng cảnh báo')}</strong>
                  <small>{t('Xem cảm biến, lịch sử số đo và cấu hình AlertRule.')}</small>
                </div>
                <Link to="/sensors">
                  {t('Mở trang IoT')} <ChevronRight size={15} />
                </Link>
              </div>
            </SettingsSection>
          )}

          {activeTab === 'system' && isAdmin && (
            <SettingsSection title="Hệ thống" description="Thiết lập dùng chung cho toàn ứng dụng.">
              <div className="settings-info-grid">
                <Info label={t('Tên ứng dụng')} value="SmartFarm" />
                <Info label={t('Đơn vị sản lượng')} value="kg" />
                <Info label={t('Múi giờ hiển thị')} value="Asia/Ho_Chi_Minh (UTC+7)" />
              </div>
              <Notice>Đổi tên ứng dụng, logo và đơn vị đo cần API cấu hình hệ thống; hiện các giá trị này đang cố định.</Notice>
            </SettingsSection>
          )}

          {activeTab === 'users' && isAdmin && (
            <SettingsSection title="Quản lý người dùng" description="Chỉ Admin được xem và quản lý tài khoản hệ thống.">
              <div className="settings-link-card">
                <span className="settings-row-icon">
                  <Users size={18} />
                </span>
                <div>
                  <strong>{t('Tài khoản người dùng')}</strong>
                  <small>{t('Xem danh sách, vai trò và trạng thái người dùng.')}</small>
                </div>
                <Link to="/users">
                  {t('Mở quản lý')} <ChevronRight size={15} />
                </Link>
              </div>
            </SettingsSection>
          )}
        </section>
      </div>
    </div>
  )
}

function SettingsSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const { t } = useLanguage()
  return (
    <div className="panel settings-panel">
      <div className="settings-panel-heading">
        <div>
          <h2>{t(title)}</h2>
          <p>{t(description)}</p>
        </div>
      </div>
      <div className="settings-panel-body">{children}</div>
    </div>
  )
}
function Info({ label, value }: { label: string; value: string }) {
  const { t } = useLanguage()
  return (
    <div className="settings-info">
      <span>{t(label)}</span>
      <strong>{value}</strong>
    </div>
  )
}
function Notice({ children }: { children: ReactNode }) {
  const { t } = useLanguage()
  return <p className="settings-notice">{typeof children === 'string' ? t(children) : children}</p>
}
function SettingRow({ icon: Icon, title, detail, children }: { icon: typeof Sun; title: string; detail: string; children: ReactNode }) {
  const { t } = useLanguage()
  return (
    <div className="settings-row">
      <span className="settings-row-icon">
        <Icon size={17} />
      </span>
      <div>
        <strong>{t(title)}</strong>
        <small>{t(detail)}</small>
      </div>
      {children}
    </div>
  )
}
function Toggle({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) {
  const { t } = useLanguage()
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={t('Bật hoặc tắt tùy chọn')} className={`settings-toggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}>
      <i />
    </button>
  )
}
