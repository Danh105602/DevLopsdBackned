import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Bell, Check, ChevronRight, CircleHelp, Laptop, Moon, ShieldCheck, SlidersHorizontal, Sun, UserRound, Users, Wifi } from 'lucide-react'
import { PageHeading, Button } from '../components/Primitives'
import { useAuth } from '../context/AuthContext'
import { api } from '../lib/api'
import { useLanguage } from '../context/LanguageContext'

type SettingsTab = 'account' | 'appearance' | 'notifications' | 'security' | 'iot' | 'system' | 'users'
type CurrentAccount = { username?: string; email?: string; role?: string; fullName?: string; Username?: string; Email?: string; Role?: string }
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

export function SettingsPage() {
  const { user, logout } = useAuth()
  const { t, language, setLanguage } = useLanguage()
  const [params, setParams] = useSearchParams()
  const isAdmin = user?.role === 'Admin'
  const availableTabs = tabs.filter(tab => !tab.admin || isAdmin)
  const requestedTab = params.get('tab') as SettingsTab | null
  const activeTab = availableTabs.some(tab => tab.id === requestedTab) ? requestedTab! : 'account'
  const [account, setAccount] = useState<CurrentAccount>({})
  const [theme, setTheme] = useState<'light' | 'dark'>(() => localStorage.getItem('smartfarm.theme') === 'dark' ? 'dark' : 'light')
  const [notifications, setNotifications] = useState(notificationDefaults)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    api.get<CurrentAccount>('/users/me').then(({ data }) => setAccount(data)).catch(() => undefined)
    try {
      const stored = localStorage.getItem('smartfarm.notification-preferences')
      if (stored) setNotifications({ ...notificationDefaults, ...JSON.parse(stored) })
    } catch { /* Ignore invalid local preferences. */ }
  }, [])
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

  const username = account.username ?? account.Username ?? user?.username ?? '—'
  const email = account.email ?? account.Email ?? user?.email ?? t('Chưa có email trong thông tin phiên')
  const role = account.role ?? account.Role ?? user?.role ?? 'Farmer'

  return <div className="settings-page">
    <PageHeading eyebrow={t('Tùy chỉnh không gian làm việc')} title={t('Cài đặt')} description={t('Quản lý tài khoản và tùy chọn sử dụng SmartFarm.')} />
    <div className="settings-layout">
      <nav className="settings-nav" aria-label={t('Nhóm cài đặt')}>{availableTabs.map(tab => <button key={tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => setParams({ tab: tab.id })}><tab.icon size={17} /><span>{t(tab.label)}</span><ChevronRight size={15} /></button>)}</nav>
      <section className="settings-content">
        {activeTab === 'account' && <>
          <SettingsSection title="Hồ sơ cá nhân" description="Thông tin tài khoản đang đăng nhập.">
            <div className="settings-profile"><span className="settings-avatar">{username.slice(0, 1).toUpperCase()}</span><div><strong>{account.fullName ?? username}</strong><small>{t(role === 'Admin' ? 'Quản trị viên · Admin' : 'Nông hộ · Farmer')}</small></div></div>
            <div className="settings-info-grid"><Info label={t('Tên đăng nhập')} value={username} /><Info label={t('Email')} value={email} /><Info label={t('Vai trò')} value={t(role === 'Admin' ? 'Quản trị viên' : 'Farmer')} /></div>
            <Notice>Chỉnh sửa hồ sơ và ảnh đại diện chưa được backend hỗ trợ.</Notice>
          </SettingsSection>
        </>}
        {activeTab === 'appearance' && <SettingsSection title="Giao diện" description="Tùy chỉnh cách SmartFarm hiển thị trên thiết bị này.">
          <SettingRow icon={Sun} title="Sáng" detail="Giao diện sáng mặc định"><input type="radio" name="theme" checked={theme === 'light'} onChange={() => setTheme('light')} /></SettingRow>
          <SettingRow icon={Moon} title="Tối" detail="Lưu lựa chọn trong trình duyệt hiện tại"><input type="radio" name="theme" checked={theme === 'dark'} onChange={() => setTheme('dark')} /></SettingRow>
          <div className="setting-language"><div><strong>{t('Ngôn ngữ')}</strong><small>{t('Ngôn ngữ hiện có')}</small></div><select className="language-select" value={language} onChange={event => setLanguage(event.target.value as 'vi' | 'en')} aria-label={t('Ngôn ngữ')}><option value="vi">Tiếng Việt</option><option value="en">English</option></select></div>
        </SettingsSection>}
        {activeTab === 'notifications' && <SettingsSection title="Thông báo cá nhân" description="Lưu tùy chọn trên trình duyệt này.">
          <SettingRow icon={Bell} title="Cảnh báo IoT" detail="Ưu tiên theo dõi cảnh báo cảm biến"><Toggle checked={notifications.iot} onChange={value => saveNotifications({ ...notifications, iot: value })} /></SettingRow>
          <SettingRow icon={CircleHelp} title="Lịch chăm sóc" detail="Ưu tiên theo dõi việc đến hạn và quá hạn"><Toggle checked={notifications.care} onChange={value => saveNotifications({ ...notifications, care: value })} /></SettingRow>
          <Notice>Các tùy chọn được lưu trên thiết bị. Hệ thống hiện chưa gửi thông báo đẩy; cảnh báo vẫn xem tại mục Cảnh báo.</Notice>
          {saved && <div className="settings-saved"><Check size={15} />{t('Đã lưu tùy chọn')}</div>}
        </SettingsSection>}
        {activeTab === 'security' && <SettingsSection title="Bảo mật tài khoản" description="Phiên đăng nhập được bảo vệ bằng access token và refresh token.">
          <div className="settings-info-grid"><Info label={t('Tài khoản')} value={username} /><Info label={t('Thời hạn refresh token')} value={language === 'en' ? '7 days' : '7 ngày'} /><Info label={t('Access token')} value={language === 'en' ? '15 minutes, refreshed automatically while active' : '15 phút, tự làm mới khi đang sử dụng'} /></div>
          <Notice>Chức năng đổi mật khẩu và quản lý các phiên đăng nhập chưa có API. Đăng xuất tại menu chữ cái tài khoản để kết thúc phiên hiện tại.</Notice>
          <Button variant="secondary" onClick={() => void logout()}><ShieldCheck size={15} />{t('Đăng xuất phiên này')}</Button>
        </SettingsSection>}
        {activeTab === 'iot' && <SettingsSection title="Cài đặt IoT" description={isAdmin ? 'Quản lý thiết bị và ngưỡng cảnh báo toàn hệ thống.' : 'Quản lý cảm biến và ngưỡng trong phạm vi trang trại của bạn.'}>
          <div className="settings-link-card"><span className="settings-row-icon"><Wifi size={18} /></span><div><strong>{t('Thiết bị & ngưỡng cảnh báo')}</strong><small>{t('Xem cảm biến, lịch sử số đo và cấu hình AlertRule.')}</small></div><Link to="/sensors">{t('Mở trang IoT')} <ChevronRight size={15} /></Link></div>
        </SettingsSection>}
        {activeTab === 'system' && isAdmin && <SettingsSection title="Hệ thống" description="Thiết lập dùng chung cho toàn ứng dụng.">
          <div className="settings-info-grid"><Info label={t('Tên ứng dụng')} value="SmartFarm" /><Info label={t('Đơn vị sản lượng')} value="kg" /><Info label={t('Múi giờ hiển thị')} value="Asia/Ho_Chi_Minh (UTC+7)" /></div>
          <Notice>Đổi tên ứng dụng, logo và đơn vị đo cần API cấu hình hệ thống; hiện các giá trị này đang cố định.</Notice>
        </SettingsSection>}
        {activeTab === 'users' && isAdmin && <SettingsSection title="Quản lý người dùng" description="Chỉ Admin được xem và quản lý tài khoản hệ thống.">
          <div className="settings-link-card"><span className="settings-row-icon"><Users size={18} /></span><div><strong>{t('Tài khoản người dùng')}</strong><small>{t('Xem danh sách, vai trò và trạng thái người dùng.')}</small></div><Link to="/users">{t('Mở quản lý')} <ChevronRight size={15} /></Link></div>
        </SettingsSection>}
      </section>
    </div>
  </div>
}

function SettingsSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const { t } = useLanguage()
  return <div className="panel settings-panel"><div className="settings-panel-heading"><div><h2>{t(title)}</h2><p>{t(description)}</p></div></div><div className="settings-panel-body">{children}</div></div>
}
function Info({ label, value }: { label: string; value: string }) { const { t } = useLanguage(); return <div className="settings-info"><span>{t(label)}</span><strong>{value}</strong></div> }
function Notice({ children }: { children: ReactNode }) { const { t } = useLanguage(); return <p className="settings-notice">{typeof children === 'string' ? t(children) : children}</p> }
function SettingRow({ icon: Icon, title, detail, children }: { icon: typeof Sun; title: string; detail: string; children: ReactNode }) { const { t } = useLanguage(); return <div className="settings-row"><span className="settings-row-icon"><Icon size={17} /></span><div><strong>{t(title)}</strong><small>{t(detail)}</small></div>{children}</div> }
function Toggle({ checked, onChange }: { checked: boolean; onChange: (value: boolean) => void }) { const { t } = useLanguage(); return <button type="button" role="switch" aria-checked={checked} aria-label={t('Bật hoặc tắt tùy chọn')} className={`settings-toggle ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)}><i /></button> }
