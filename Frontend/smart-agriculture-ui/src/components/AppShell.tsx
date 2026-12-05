import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { Activity, TrendingUp, Bell, ChevronDown, CircleHelp, CloudSun, Command, LayoutDashboard, Leaf, LogOut, Menu, Search, Settings2, Sprout, Tractor, Users, Wheat, X, UserRound, ShieldCheck, MessageCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'

const links = [
  { label: 'Tổng quan', to: '/', icon: LayoutDashboard, permission: 'Dashboard.Read', group: 'Workspace' },
  { label: 'Nông trại', to: '/farms', icon: Tractor, permission: 'Farm.Read', group: 'Workspace' },
  { label: 'Thửa ruộng', to: '/fields', icon: Leaf, permission: 'Field.Read', group: 'Workspace' },
  { label: 'Cây trồng', to: '/crops', icon: Sprout, permission: 'Crop.Read', group: 'Workspace' },
  { label: 'Vụ mùa', to: '/plantings', icon: Wheat, permission: 'Planting.Read', group: 'Workspace' },
  { label: 'Thu hoạch', to: '/harvests', icon: Wheat, permission: 'Harvest.Read', group: 'Operations' },
  { label: 'Tài chính & dự báo', to: '/finance', icon: TrendingUp, permission: 'Finance.Read', group: 'Operations' },
  { label: 'Lịch chăm sóc', to: '/care', icon: CloudSun, permission: 'CareSchedule.Read', group: 'Operations' },
  { label: 'Sâu bệnh', to: '/pests', icon: Activity, permission: 'PestIncident.Read', group: 'Operations' },
  { label: 'Thiết bị IoT', to: '/sensors', icon: Activity, permission: 'SensorDevice.Read', group: 'Monitoring' },
  { label: 'Cảnh báo', to: '/alerts', icon: Bell, permission: 'Alert.Read', group: 'Monitoring' },
  { label: 'Weather', to: '/weather', icon: CloudSun, permission: 'Farm.Read', group: 'Monitoring' },
  { label: 'Trợ lý cây trồng', to: '/assistant', icon: MessageCircle, permission: 'Dashboard.Read', group: 'Monitoring' },
  { label: 'Người dùng', to: '/users', icon: Users, permission: 'User.Read', group: 'Administration' },
  { label: 'Nhật ký hoạt động', to: '/audit', icon: Command, admin: true, group: 'Administration' },
]
const titles: Record<string, string> = Object.fromEntries(links.map(item => [item.to, item.label]))

export function AppShell() {
  const { user, logout, can } = useAuth()
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const location = useLocation()
  const visible = links.filter(item => item.admin ? user?.role === 'Admin' : can(item.permission!))
  const groups = [...new Set(visible.map(item => item.group))]
  const name = user?.username ?? t('Nông trại của tôi')
  return <div className="app-shell">
    {open && <button aria-label="Đóng menu" className="mobile-scrim" onClick={() => setOpen(false)} />}
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="brand"><span className="brand-mark"><Sprout size={22} /></span><span>smart<span className="brand-light">farm</span><small>AGRICULTURE OS</small></span><button className="mobile-close" onClick={() => setOpen(false)}><X size={18} /></button></div>
      <button className="workspace-switch"><span className="workspace-avatar">SF</span><span><strong>{t('Trang trại xanh')}</strong><small>{t('Gói quản lý nông trại')}</small></span><ChevronDown size={15} /></button>
      <nav className="side-nav">
        {groups.map(group => <div className="nav-group" key={group}><p>{t(group)}</p>{visible.filter(item => item.group === group).map(item => <NavLink end={item.to === '/'} onClick={() => setOpen(false)} to={item.to} key={item.to} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}><item.icon size={18} strokeWidth={1.8} /><span>{t(item.label)}</span>{item.to === '/alerts' && <span className="nav-dot" />}</NavLink>)}</div>)}
      </nav>
      <div className="sidebar-bottom"><NavLink to="/files" className="nav-item" onClick={() => setOpen(false)}><Settings2 size={18} /><span>{t('Tệp & tài liệu')}</span></NavLink><button className="nav-item help-link"><CircleHelp size={18} /><span>{t('Trợ giúp')}</span></button><div className="profile-row"><div className="avatar">{name.slice(0, 1).toUpperCase()}</div><div className="profile-copy"><strong>{name}</strong><small>{t(user?.role === 'Admin' ? 'Quản trị viên' : 'Nông hộ')}</small></div><button aria-label={t('Đăng xuất')} className="icon-button" onClick={() => void logout()}><LogOut size={17} /></button></div></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu icon-button" onClick={() => setOpen(true)}><Menu size={20} /></button><div className="breadcrumbs"><span>{t('Không gian làm việc')}</span><b>/</b><strong>{t(titles[location.pathname] ?? (location.pathname === '/settings' ? 'Cài đặt' : 'Tệp & tài liệu'))}</strong></div><div className="topbar-actions"><label className="search-box"><Search size={16} /><input placeholder={t('Tìm kiếm...')} /><kbd>⌘ K</kbd></label><span className="topbar-divider" /><button className="icon-button notification-button" aria-label={t('Thông báo')}><Bell size={18} /><i /></button><div className="account-menu-wrap"><button className={`top-avatar account-avatar ${accountOpen ? 'open' : ''}`} aria-label={t('Mở menu tài khoản')} aria-expanded={accountOpen} onClick={() => setAccountOpen(value => !value)}>{name.slice(0, 1).toUpperCase()}</button>{accountOpen && <><button className="account-dismiss" aria-label={t('Đóng menu tài khoản')} onClick={() => setAccountOpen(false)} /><div className="account-popover"><div className="account-popover-head"><span className="avatar">{name.slice(0, 1).toUpperCase()}</span><div><strong>{name}</strong><small>{t(user?.role === 'Admin' ? 'Quản trị viên · Admin' : 'Nông hộ · Farmer')}</small></div></div><Link to="/settings?tab=account" onClick={() => setAccountOpen(false)}><UserRound size={16} />{t('Hồ sơ cá nhân')}</Link><Link to="/settings" onClick={() => setAccountOpen(false)}><Settings2 size={16} />{t('Cài đặt')}</Link><Link to="/settings?tab=security" onClick={() => setAccountOpen(false)}><ShieldCheck size={16} />{t('Bảo mật tài khoản')}</Link>{user?.role === 'Admin' && <Link to="/users" onClick={() => setAccountOpen(false)}><Users size={16} />{t('Người dùng')}</Link>}<button onClick={() => { setAccountOpen(false); void logout() }}><LogOut size={16} />{t('Đăng xuất')}</button></div></>}</div></div></header>
      <div className="page-wrap"><Outlet /></div>
    </main>
  </div>
}
