import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BellRing, CalendarDays, ChevronDown, CircleCheck, CloudSun, Flower2, Leaf, Plus, Sprout, Tractor, Wheat } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { api, errorMessage, getAccessToken } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { Button, Loading, PageHeading } from '../components/Primitives'
import type { Alert, AuditLog, DashboardCare, DashboardHarvest, DashboardOverview, DashboardPests, Farm } from '../types'
import { useLanguage } from '../context/LanguageContext'

function fmt(language: 'vi' | 'en') { return new Intl.NumberFormat(language === 'en' ? 'en-US' : 'vi-VN') }
function dateValue(value: string) { return new Date(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}Z`) }
function friendlyDate(date: Date, language: 'vi' | 'en') { return date.toLocaleDateString(language === 'en' ? 'en-US' : 'vi-VN', { day: 'numeric', month: 'short' }) }
const hubUrl = import.meta.env.VITE_HUB_URL || (import.meta.env.DEV ? 'http://localhost:5269/hubs/farms' : '/hubs/farms')
export function DashboardPage() {
  const { user } = useAuth()
  const { language, t } = useLanguage()
  const numbers = fmt(language)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [overview, setOverview] = useState<DashboardOverview | null>(null)
  const [harvest, setHarvest] = useState<DashboardHarvest | null>(null)
  const [care, setCare] = useState<DashboardCare | null>(null)
  const [pests, setPests] = useState<DashboardPests | null>(null)
  const [alerts, setAlerts] = useState<Alert[]>([])
  const [farms, setFarms] = useState<Farm[]>([])
  const [cropCount, setCropCount] = useState(0)
  const [farmId, setFarmId] = useState('')
  const [audit, setAudit] = useState<AuditLog[]>([])
  const [admin, setAdmin] = useState<{ totalUserCount: number; auditActionsToday: number } | null>(null)
  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'connected' | 'reconnecting' | 'disconnected'>('connecting')
  useEffect(() => {
    let active = true
    setLoading(true); setError('')
    const farmQuery = farmId ? `?farmId=${farmId}` : ''
    const dateQuery = farmId ? `?farmId=${farmId}` : ''
    const requests = [
      api.get<DashboardOverview>(`/dashboard/overview${farmQuery}`),
      api.get<DashboardHarvest>(`/dashboard/harvests${dateQuery}`),
      api.get<DashboardCare>(`/dashboard/care${dateQuery}`),
      api.get<DashboardPests>(`/dashboard/pests${dateQuery}`),
      api.get<Alert[]>('/alerts'),
      api.get<Farm[]>('/farm'),
      api.get('/crop'),
      user?.role === 'Admin' ? api.get('/dashboard/admin') : Promise.resolve({ data: null }),
      user?.role === 'Admin' ? api.get('/auditlog?pageNumber=1&pageSize=5') : Promise.resolve({ data: null }),
    ] as const
    Promise.allSettled(requests).then(results => {
      if (!active) return
      const [o, h, c, p, a, f, crops, ad, logs] = results
      if (o.status === 'fulfilled') setOverview(o.value.data)
      else setError(errorMessage(o.reason))
      if (h.status === 'fulfilled') setHarvest(h.value.data)
      if (c.status === 'fulfilled') setCare(c.value.data)
      if (p.status === 'fulfilled') setPests(p.value.data)
      if (a.status === 'fulfilled') setAlerts(a.value.data)
      if (f.status === 'fulfilled') setFarms(f.value.data)
      if (crops.status === 'fulfilled') setCropCount(Array.isArray(crops.value.data) ? crops.value.data.length : 0)
      if (ad.status === 'fulfilled' && ad.value.data) setAdmin(ad.value.data)
      if (logs.status === 'fulfilled' && logs.value.data) { const d = logs.value.data; setAudit(Array.isArray(d) ? d : d.items ?? []) }
    }).finally(() => active && setLoading(false))
    return () => { active = false }
  }, [farmId, user?.role])
  const farmIds = farms.map(farm => farm.id).join(',')
  useEffect(() => {
    if (!farmIds) { setRealtimeStatus('disconnected'); return }
    const connection = new HubConnectionBuilder()
      .withUrl(hubUrl, { accessTokenFactory: getAccessToken })
      .withAutomaticReconnect().configureLogging(LogLevel.Error).build()
    let disposed = false
    const reloadAlerts = () => { if (!disposed) void api.get<Alert[]>('/alerts').then(({ data }) => { if (!disposed) setAlerts(data) }).catch(() => undefined) }
    const joinFarms = async () => {
      for (const id of farmIds.split(',').map(Number).filter(Number.isFinite)) await connection.invoke('JoinFarm', id)
    }
    connection.on('ReceiveAlert', reloadAlerts)
    connection.onreconnecting(() => { if (!disposed) setRealtimeStatus('reconnecting') })
    connection.onreconnected(async () => {
      try { await joinFarms(); if (!disposed) { setRealtimeStatus('connected'); reloadAlerts() } }
      catch { if (!disposed) setRealtimeStatus('disconnected') }
    })
    connection.onclose(() => { if (!disposed) setRealtimeStatus('disconnected') })
    connection.start().then(async () => {
      if (!disposed) { await joinFarms(); setRealtimeStatus('connected') }
    }).catch(() => { if (!disposed) setRealtimeStatus('disconnected') })
    return () => { disposed = true; connection.off('ReceiveAlert', reloadAlerts); void connection.stop() }
  }, [farmIds])
  const chartData = useMemo(() => harvest?.byMonth?.map(m => ({ month: new Date(m.year, m.month - 1, 1).toLocaleDateString(language === 'en' ? 'en-US' : 'vi-VN', { month: 'short' }), kg: Math.round(m.quantityKg) })) ?? [], [harvest, language])
  const activeAlerts = alerts.filter(a => a.status !== 'Resolved').slice(0, 4)
  const first = user?.username?.split(/[._ -]/)[0] ?? (language === 'en' ? 'there' : 'bạn')
  if (loading && !overview) return <Loading />
  return <div className="dashboard-page">
    <div className={`realtime-indicator ${realtimeStatus}`} role="status" aria-live="polite"><i />{realtimeStatus === 'connected' ? 'Real-time connected' : realtimeStatus === 'reconnecting' ? 'Reconnecting…' : realtimeStatus === 'connecting' ? 'Connecting…' : 'Real-time disconnected'}</div>
    <PageHeading eyebrow={new Date().toLocaleDateString(language === 'en' ? 'en-US' : 'vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toLocaleUpperCase()} title={<>{language === 'en' ? `Hello ${first}, ` : `Chào ${first}, `}<span className="heading-accent">{language === 'en' ? 'how is the season going?' : 'mùa vụ thế nào?'}</span></>} description={t('Đây là những gì đang diễn ra tại nông trại của bạn.')} action={<div className="heading-actions"><label className="select-wrap"><CalendarDays size={16} /><select aria-label={t('Khoảng thời gian')}><option>{t('12 tháng gần nhất')}</option></select><ChevronDown size={14} /></label>{user?.role === 'Admin' && <label className="select-wrap"><Tractor size={16} /><select value={farmId} onChange={e => setFarmId(e.target.value)}><option value="">{t('Tất cả nông trại')}</option>{farms.map(f => <option value={f.id} key={f.id}>{f.name}</option>)}</select><ChevronDown size={14} /></label>}<Button onClick={() => window.location.assign('/plantings')}><Plus size={16} />{t('Tạo vụ mùa')}</Button></div>} />
    {error && <div className="notice notice-error">{error}</div>}
    <div className="greeting-banner"><div className="banner-copy"><div className="banner-kicker"><span className="sun-dot" /> {t('TỔNG QUAN NÔNG TRẠI')}</div><h2>{language === 'en' ? <>A good day to<br /><em>care for your crops.</em></> : <>Một ngày tốt lành để<br /><em>chăm sóc mùa màng.</em></>}</h2><p>{t('Theo dõi tiến độ và giữ mọi thứ phát triển đúng nhịp.')}</p><Link to="/care" className="banner-link">{t('Xem lịch chăm sóc')} <ArrowRight size={16} /></Link></div><div className="banner-art"><div className="sun-disc" /><div className="hill hill-back" /><div className="hill hill-front" /><div className="crop crop-a"><i /><i /><i /><i /></div><div className="crop crop-b"><i /><i /><i /></div><div className="crop crop-c"><i /><i /><i /><i /></div><span className="art-label">GROW WITH CARE</span></div><div className="banner-stamp"><Sprout size={17} /><span>SEASON<br /><b>2026</b></span></div></div>
    <div className="section-title-row"><div><h2>{t('Toàn cảnh hôm nay')}</h2><p>{language === 'en' ? `Farm data · ${pests?.activeCount ?? 0} active pest incidents` : `Các chỉ số cập nhật từ dữ liệu nông trại · ${pests?.activeCount ?? 0} sự cố sâu bệnh đang mở`}</p></div><button className="text-link" onClick={() => window.location.reload()}>{t('Làm mới')} <ArrowRight size={15} /></button></div>
    <div className="stats-grid">
      <StatCard label="Nông trại" value={overview?.farmCount ?? 0} suffix="khu vực" icon={<Tractor />} tone="sage" trend="" to="/farms" />
      <StatCard label="Thửa ruộng" value={overview?.fieldCount ?? 0} suffix="thửa đang quản lý" icon={<Leaf />} tone="peach" to="/fields" />
      <StatCard label="Cây trồng" value={cropCount} suffix="giống trong danh mục" icon={<Flower2 />} tone="blue" to="/crops" />
      <StatCard label="Vụ đang trồng" value={overview?.plantingCount ?? 0} suffix="vụ mùa" icon={<Sprout />} tone="yellow" to="/plantings" />
      <StatCard label="Sản lượng thu hoạch" value={numbers.format(harvest?.totalQuantityKg ?? 0)} suffix="kg trong kỳ" icon={<Wheat />} tone="blue" trend="" to="/harvests" />
    </div>
    <div className="dashboard-grid"><section className="panel harvest-panel"><div className="panel-heading"><div><span className="panel-kicker">{t('SẢN LƯỢNG THỰC TẾ')}</span><h3>{t('Thu hoạch theo thời gian')}</h3></div><div className="chart-total"><strong>{numbers.format(harvest?.totalQuantityKg ?? 0)} <small>kg</small></strong><span><Wheat size={13} /> {harvest?.harvestCount ?? 0} {t('lần thu')}</span></div></div><div className="chart-area">{chartData.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}><defs><linearGradient id="greenFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#4d7e59" stopOpacity={0.2} /><stop offset="100%" stopColor="#4d7e59" stopOpacity={0.01} /></linearGradient></defs><CartesianGrid stroke="#e9eee7" vertical={false} /><XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#9aa39a', fontSize: 11 }} dy={10} /><YAxis axisLine={false} tickLine={false} tick={{ fill: '#9aa39a', fontSize: 11 }} /><Tooltip formatter={v => [`${numbers.format(Number(v))} kg`, t('Sản lượng')]} contentStyle={{ border: '1px solid #e8ece6', borderRadius: 10, fontSize: 12 }} /><Area type="monotone" dataKey="kg" stroke="#477653" strokeWidth={2.5} fill="url(#greenFill)" activeDot={{ r: 5, fill: '#477653', stroke: '#fff', strokeWidth: 3 }} /></AreaChart></ResponsiveContainer> : <div className="chart-empty"><Wheat size={22} /><span>{t('Chưa có dữ liệu thu hoạch trong khoảng thời gian này.')}</span></div>}</div><div className="chart-footer"><span><i className="legend-dot" />{t('Sản lượng (kg)')}</span><Link to="/harvests">{t('Xem chi tiết')} <ArrowRight size={14} /></Link></div></section>
      <section className="panel status-panel"><div className="panel-heading"><div><span className="panel-kicker">{t('TRẠNG THÁI MÙA VỤ')}</span><h3>{t('Đang phát triển')}</h3></div><span className="icon-soft"><Sprout size={17} /></span></div><div className="status-total"><strong>{overview?.plantingCount ?? 0}</strong><span>{t('vụ trồng tất cả')}</span></div><div className="status-list">{overview?.plantingsByStatus?.length ? overview.plantingsByStatus.map((row, i) => <div className="status-line" key={row.name}><span className={`status-swatch swatch-${i % 4}`} /><span>{t(row.name)}</span><b>{row.count}</b><div className="mini-track"><i style={{ width: `${overview.plantingCount ? Math.max(8, row.count / overview.plantingCount * 100) : 0}%` }} /></div></div>) : <div className="soft-empty">{t('Chưa có vụ mùa nào được ghi nhận.')}</div>}</div><Link className="panel-bottom-link" to="/plantings">{t('Quản lý vụ mùa')} <ArrowRight size={14} /></Link></section>
    </div>
    <div className="dashboard-grid lower-grid"><section className="panel care-panel"><div className="panel-heading"><div><span className="panel-kicker">{t('NHỊP CHĂM SÓC')}</span><h3>{t('Chăm sóc cây trồng')}</h3></div><span className="icon-soft icon-peach"><CloudSun size={17} /></span></div><div className="care-numbers"><div><strong>{care?.overdueCount ?? 0}</strong><span>{t('Việc quá hạn')}</span><i className="number-orange"><ArrowUpRight size={13} /> {t('cần xử lý')}</i></div><div><strong>{care?.upcomingNext7DaysCount ?? 0}</strong><span>{t('Sắp tới 7 ngày')}</span><i><CalendarDays size={13} /> {t('theo lịch')}</i></div></div><div className="completion-row"><div><span>{t('Tỷ lệ hoàn thành')}</span><b>{Math.round(care?.completionRatePercent ?? 0)}%</b></div><div className="completion-track"><i style={{ width: `${Math.min(100, care?.completionRatePercent ?? 0)}%` }} /></div></div><Link className="panel-bottom-link" to="/care">{t('Mở lịch chăm sóc')} <ArrowRight size={14} /></Link></section><section className="panel alerts-panel"><div className="panel-heading"><div><span className="panel-kicker">{t('CẦN CHÚ Ý')}</span><h3>{t('Cảnh báo gần đây')} <span className="alert-count">{activeAlerts.length}</span></h3></div><BellRing size={18} className="muted-icon" /></div>{activeAlerts.length ? <div className="alert-list">{activeAlerts.map(alert => <div className="alert-row" key={alert.id}><span className={`alert-symbol ${alert.severity.toLowerCase()}`}><Activity size={15} /></span><div><strong>{alert.message}</strong><small>{friendlyDate(dateValue(alert.triggeredAtUtc), language)} · {t('Thửa')} #{alert.fieldId}</small></div><span className={`pill ${alert.status.toLowerCase()}`}>{t(alert.status === 'New' ? 'Mới' : alert.status === 'Seen' ? 'Đã xem' : 'Đã xử lý')}</span></div>)}</div> : <div className="alert-empty"><CircleCheck size={20} /><span>{t('Chưa có cảnh báo cần xử lý')}</span></div>}<Link className="panel-bottom-link" to="/alerts">{t('Xem tất cả cảnh báo')} <ArrowRight size={14} /></Link></section></div>
    {user?.role === 'Admin' && <div className="dashboard-grid admin-grid"><section className="panel admin-summary"><div className="panel-heading"><div><span className="panel-kicker">{t('QUẢN TRỊ')}</span><h3>{t('Sức khỏe hệ thống')}</h3></div><span className="icon-soft"><Activity size={17} /></span></div><div className="admin-metrics"><div><span>{t('Người dùng')}</span><strong>{admin?.totalUserCount ?? 0}</strong></div><div><span>{t('Hoạt động hôm nay')}</span><strong>{admin?.auditActionsToday ?? 0}</strong></div></div></section><section className="panel recent-panel"><div className="panel-heading"><div><span className="panel-kicker">{t('DẤU VẾT HỆ THỐNG')}</span><h3>{t('Hoạt động gần đây')}</h3></div><Link to="/audit" className="small-link">{t('Tất cả')} <ArrowRight size={13} /></Link></div>{audit.length ? audit.slice(0, 4).map(item => <div className="activity-row" key={item.id}><span className="activity-avatar">{item.username.slice(0, 1).toUpperCase()}</span><div><strong>{item.username} <span>{t(item.action === 'CREATE' ? 'đã tạo' : item.action === 'UPDATE' ? 'đã cập nhật' : 'đã xóa')} {item.entityName}</span></strong><small>{friendlyDate(dateValue(item.timestamp), language)} · #{item.entityId}</small></div><span className="activity-tag">{t(item.role)}</span></div>) : <div className="soft-empty">{t('Chưa có hoạt động nào.')}</div>}</section></div>}
    <div className="dashboard-footnote"><span><i className="status-dot" /> {t('Kết nối dữ liệu trực tiếp')}</span><span>{t('Cập nhật lúc')} {new Date().toLocaleTimeString(language === 'en' ? 'en-US' : 'vi-VN', { hour: '2-digit', minute: '2-digit' })}</span></div>
  </div>
}
function StatCard({ label, value, suffix, icon, tone, trend, to }: { label: string; value: string | number; suffix: string; icon: ReactNode; tone: string; trend?: string; to: string }) {
  const { t } = useLanguage()
  return <Link to={to} className="stat-card"><div className="stat-top"><span>{t(label)}</span><span className={`stat-icon ${tone}`}>{icon}</span></div><div className="stat-value">{value}</div><div className="stat-foot"><span>{t(suffix)}</span>{trend && <i>{trend.startsWith('+') ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{trend}</i>}</div></Link>
}
