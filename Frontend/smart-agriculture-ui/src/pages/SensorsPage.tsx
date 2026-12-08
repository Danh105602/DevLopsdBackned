import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { Activity, AlertTriangle, ArrowDown, ArrowUp, Clipboard, Cpu, Plus, RefreshCw, Signal, Sun, Thermometer, Wifi, X } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, errorMessage, getAccessToken } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { Button, Empty, FieldLabel, Loading, Modal, PageHeading } from '../components/Primitives'
import type { Farm, Field, MetricPoint, SensorDevice } from '../types'

type Rule = { id: number; fieldId: number; metric: string; lowerThreshold?: number; upperThreshold?: number; consecutiveReadings: number; cooldownMinutes: number; severity: string; isEnabled: boolean }
const metrics = [
  { key: 'Temperature', field: 'temperatureAverage', label: 'Nhiệt độ', unit: '°C', color: '#da885a' },
  { key: 'AirHumidity', field: 'airHumidityAverage', label: 'Độ ẩm không khí', unit: '%', color: '#4e83a0' },
  { key: 'SoilMoisture', field: 'soilMoistureAverage', label: 'Độ ẩm đất', unit: '%', color: '#65886a' },
  { key: 'PH', field: 'pHAverage', label: 'Độ pH', unit: 'pH', color: '#a080a3' },
  { key: 'LightLux', field: 'lightLuxAverage', label: 'Cường độ ánh sáng', unit: 'lux', color: '#d4a33f' },
]
const hubUrl = import.meta.env.VITE_HUB_URL || (import.meta.env.DEV ? 'http://localhost:5269/hubs/farms' : '/hubs/farms')
const toDate = (value: string) => new Date(/(Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}Z`)
const metricName = (value: string) => ({ Temperature: 'Nhiệt độ', AirHumidity: 'Độ ẩm không khí', SoilMoisture: 'Độ ẩm đất', PH: 'Độ pH', LightLux: 'Cường độ ánh sáng', DeviceOffline: 'Mất tín hiệu' } as Record<string, string>)[value] ?? value

export function SensorsPage() {
  const { user, can } = useAuth()
  const [devices, setDevices] = useState<SensorDevice[]>([])
  const [farms, setFarms] = useState<Farm[]>([])
  const [fields, setFields] = useState<Field[]>([])
  const [rules, setRules] = useState<Rule[]>([])
  const [points, setPoints] = useState<MetricPoint[]>([])
  const [deviceId, setDeviceId] = useState<number | null>(null)
  const [metricKey, setMetricKey] = useState(metrics[0].key)
  const [bucket, setBucket] = useState<'hour' | 'day'>('hour')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deviceModal, setDeviceModal] = useState(false)
  const [ruleModal, setRuleModal] = useState(false)
  const [deviceName, setDeviceName] = useState('')
  const [fieldId, setFieldId] = useState('')
  const [ruleForm, setRuleForm] = useState({ fieldId: '', metric: 'Temperature', lower: '', upper: '', severity: 'Normal', consecutive: 2 })
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [realtimeStatus, setRealtimeStatus] = useState<'connecting' | 'connected' | 'reconnecting' | 'disconnected'>('connecting')
  const selected = devices.find(item => item.id === deviceId)
  const selectedField = fields.find(item => item.id === selected?.fieldId)
  const selectedMetric = metrics.find(item => item.key === metricKey) ?? metrics[0]
  const farmIds = farms.map(farm => farm.id).join(',')
  const chartData = useMemo(() => points.map(point => ({ ...point, time: toDate(point.bucketStart).toLocaleString('vi-VN', { day: '2-digit', month: 'short', hour: bucket === 'hour' ? '2-digit' : undefined }) })), [points, bucket])

  const load = useCallback(async () => {
    const results = await Promise.allSettled([
      api.get<SensorDevice[]>('/sensor-devices'), api.get<Farm[]>('/farm'),
      api.get<Field[]>('/field'), api.get<Rule[]>('/alert-rules'),
    ] as const)
    const [devicesResult, farmsResult, fieldsResult, rulesResult] = results
    if (devicesResult.status === 'fulfilled') {
      const list = devicesResult.value.data
      setDevices(list)
      setDeviceId(current => current && list.some(item => item.id === current) ? current : list[0]?.id ?? null)
    } else setError(errorMessage(devicesResult.reason))
    if (farmsResult.status === 'fulfilled') setFarms(farmsResult.value.data)
    if (fieldsResult.status === 'fulfilled') setFields(fieldsResult.value.data)
    if (rulesResult.status === 'fulfilled') setRules(rulesResult.value.data)
  }, [])
  const loadHistory = useCallback(async () => {
    if (!deviceId) { setPoints([]); return }
    setLoading(true)
    try {
      const to = new Date(), from = new Date(to.getTime() - 7 * 86400000)
      const { data } = await api.get<MetricPoint[]>(`/sensor-devices/${deviceId}/readings`, { params: { from: from.toISOString(), to: to.toISOString(), bucket } })
      setPoints(data)
    } catch (e) { setError(errorMessage(e)); setPoints([]) } finally { setLoading(false) }
  }, [deviceId, bucket])
  const deviceIdRef = useRef(deviceId)
  const loadHistoryRef = useRef(loadHistory)
  const loadRef = useRef(load)
  deviceIdRef.current = deviceId
  loadHistoryRef.current = loadHistory
  loadRef.current = load

  useEffect(() => { void load().finally(() => setLoading(false)) }, [load])
  useEffect(() => { void loadHistory() }, [loadHistory])
  useEffect(() => {
    if (!farmIds) { setRealtimeStatus('disconnected'); return }
    const connection = new HubConnectionBuilder()
      .withUrl(hubUrl, { accessTokenFactory: getAccessToken })
      .withAutomaticReconnect().configureLogging(LogLevel.Error).build()
    let disposed = false
    const onReadings = (batch: Array<{ sensorDeviceId: number }>) => {
      if (!disposed && batch.some(item => item.sensorDeviceId === deviceIdRef.current)) void loadHistoryRef.current()
    }
    const onAlerts = () => { if (!disposed) void loadRef.current() }
    const joinFarms = async () => {
      for (const id of farmIds.split(',').map(Number).filter(Number.isFinite)) await connection.invoke('JoinFarm', id)
    }
    connection.on('ReceiveSensorReading', onReadings); connection.on('ReceiveAlert', onAlerts); connection.on('PumpStates', onAlerts)
    connection.onreconnecting(() => { if (!disposed) setRealtimeStatus('reconnecting') })
    connection.onreconnected(async () => {
      try { await joinFarms(); if (!disposed) setRealtimeStatus('connected') }
      catch { if (!disposed) setRealtimeStatus('disconnected') }
    })
    connection.onclose(() => { if (!disposed) setRealtimeStatus('disconnected') })
    connection.start().then(async () => {
      if (!disposed) { await joinFarms(); setRealtimeStatus('connected') }
    }).catch(() => { if (!disposed) setRealtimeStatus('disconnected') })
    return () => { disposed = true; connection.off('ReceiveSensorReading', onReadings); connection.off('ReceiveAlert', onAlerts); connection.off('PumpStates', onAlerts); void connection.stop() }
  }, [farmIds])

  async function createDevice(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      const { data } = await api.post<SensorDevice>('/sensor-devices', { fieldId: Number(fieldId), name: deviceName })
      setDeviceModal(false); setSecret(data.apiKey ?? ''); setDeviceName(''); await load()
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  async function createRule(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    const payload = {
      fieldId: Number(ruleForm.fieldId), metric: ruleForm.metric,
      lowerThreshold: ruleForm.lower === '' ? null : Number(ruleForm.lower),
      upperThreshold: ruleForm.upper === '' ? null : Number(ruleForm.upper),
      severity: ruleForm.severity, consecutiveReadings: Number(ruleForm.consecutive), cooldownMinutes: 180,
    }
    try { await api.post('/alert-rules', payload); setRuleModal(false); await load() }
    catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  async function deviceAction(id: number, action: 'rotate-key' | 'revoke') {
    try { const { data } = await api.post(`/sensor-devices/${id}/${action}`); if (data.apiKey) setSecret(data.apiKey); await load() }
    catch (e) { setError(errorMessage(e)) }
  }
  async function toggleRule(item: Rule) {
    try {
      await api.put(`/alert-rules/${item.id}`, { lowerThreshold: item.lowerThreshold ?? null, upperThreshold: item.upperThreshold ?? null, severity: item.severity, consecutiveReadings: item.consecutiveReadings, cooldownMinutes: item.cooldownMinutes, isEnabled: !item.isEnabled })
      await load()
    } catch (e) { setError(errorMessage(e)) }
  }

  async function updateIrrigation(patch: Partial<Pick<SensorDevice, 'irrigationMode' | 'soilMoistureStartThresholdPercent' | 'pumpMaxRunSeconds' | 'pumpCooldownSeconds'>>) {
    if (!selected) return
    try {
      await api.put(`/sensor-devices/${selected.id}/irrigation`, { mode: patch.irrigationMode ?? selected.irrigationMode, soilMoistureStartThresholdPercent: patch.soilMoistureStartThresholdPercent ?? selected.soilMoistureStartThresholdPercent, pumpMaxRunSeconds: patch.pumpMaxRunSeconds ?? selected.pumpMaxRunSeconds, pumpCooldownSeconds: patch.pumpCooldownSeconds ?? selected.pumpCooldownSeconds })
      await load()
    } catch (e) { setError(errorMessage(e)) }
  }
  async function pumpAction(action: 'start' | 'stop' | 'emergency-stop' | 'reset-emergency-stop') {
    if (!selected) return
    try {
      if (action === 'start' || action === 'stop') await api.put(`/sensor-devices/${selected.id}/pump`, action === 'start', { headers: { 'Content-Type': 'application/json' } })
      else await api.post(`/sensor-devices/${selected.id}/pump/${action}`)
      await load()
    } catch (e) { setError(errorMessage(e)) }
  }

  if (loading && !devices.length) return <Loading />
  return <div className="sensors-page">
    <div className={`realtime-indicator ${realtimeStatus}`} role="status" aria-live="polite"><i />{realtimeStatus === 'connected' ? 'Real-time connected' : realtimeStatus === 'reconnecting' ? 'Reconnecting…' : realtimeStatus === 'connecting' ? 'Connecting…' : 'Real-time disconnected'}</div>
    <PageHeading eyebrow="GIÁM SÁT THỜI GIAN THỰC" title="Trạm cảm biến" description="Theo dõi điều kiện môi trường và ngưỡng cảnh báo theo thửa ruộng." action={<div className="heading-actions">{can('AlertRuleCreate') && <Button variant="secondary" onClick={() => { setRuleForm({ ...ruleForm, fieldId: String(selected?.fieldId ?? fields[0]?.id ?? '') }); setRuleModal(true) }}>Cài ngưỡng</Button>}{user?.role === 'Admin' && <Button onClick={() => setDeviceModal(true)}><Plus size={16} />Cấp thiết bị</Button>}</div>} />
    {error && <div className="notice notice-error"><AlertTriangle size={16} />{error}<button onClick={() => setError('')}><X size={15} /></button></div>}
    <div className="sensor-overview"><div className="sensor-overview-icon"><Cpu size={21} /></div><div><span>THIẾT BỊ ĐANG QUẢN LÝ</span><strong>{devices.length} <small>thiết bị</small></strong></div><i className="overview-separator" /><div className="sensor-overview-icon connected"><Signal size={20} /></div><div><span>ĐANG HOẠT ĐỘNG</span><strong>{devices.filter(item => item.isActive).length} <small>thiết bị</small></strong></div><div className="overview-right"><span className="live-indicator"><i /> SIGNALR LIVE</span></div></div>
    <div className="sensor-layout">
      <section className="panel sensor-chart-panel">
        <div className="panel-heading sensor-chart-heading"><div><span className="panel-kicker">{selected?.name ?? 'CHỌN THIẾT BỊ'}</span><h3>{selectedMetric.label} <small>{selectedMetric.unit}</small></h3></div><div className="chart-controls"><label className="select-wrap"><select value={deviceId ?? ''} onChange={e => setDeviceId(Number(e.target.value))}><option value="" disabled>Chọn thiết bị</option>{devices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><button className="icon-button" onClick={() => void loadHistory()} title="Làm mới"><RefreshCw size={15} /></button></div></div>
        <div className="metric-tabs">{metrics.map(item => <button className={metricKey === item.key ? 'selected' : ''} key={item.key} onClick={() => setMetricKey(item.key)}>{item.key === 'LightLux' ? <Sun size={14} /> : <Thermometer size={14} />}{item.label}</button>)}</div>
        {loading ? <Loading /> : chartData.length ? <div className="sensor-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 15, right: 14, left: -20, bottom: 0 }}><defs><linearGradient id="metricFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={selectedMetric.color} stopOpacity={0.22} /><stop offset="100%" stopColor={selectedMetric.color} stopOpacity={0.01} /></linearGradient></defs><CartesianGrid stroke="#e9eee7" vertical={false} /><XAxis dataKey="time" axisLine={false} tickLine={false} tick={{ fill: '#9aa39a', fontSize: 10 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: '#9aa39a', fontSize: 10 }} /><Tooltip formatter={value => [`${Number(value).toFixed(1)} ${selectedMetric.unit}`, selectedMetric.label]} contentStyle={{ border: '1px solid #e8ece6', borderRadius: 10, fontSize: 12 }} /><Area type="monotone" dataKey={selectedMetric.field} stroke={selectedMetric.color} strokeWidth={2.4} fill="url(#metricFill)" connectNulls /></AreaChart></ResponsiveContainer></div> : <div className="sensor-empty"><Empty title={devices.length ? 'Chưa có số đo trong 7 ngày qua' : 'Chưa có thiết bị cảm biến'} detail="Khi thiết bị gửi dữ liệu, biểu đồ sẽ cập nhật tại đây." /></div>}
        <div className="sensor-chart-bottom"><span><i className="legend-dot" />Trung bình theo</span><div><button className={bucket === 'hour' ? 'active' : ''} onClick={() => setBucket('hour')}>Giờ</button><button className={bucket === 'day' ? 'active' : ''} onClick={() => setBucket('day')}>Ngày</button></div></div>
      </section>
      <section className="panel selected-device-panel"><div className="panel-heading"><div><span className="panel-kicker">THIẾT BỊ ĐANG CHỌN</span><h3>Trạng thái kết nối</h3></div><Wifi size={18} className="muted-icon" /></div>{selected ? <><div className="device-identity"><span className="device-identity-icon"><Cpu size={21} /></span><div><strong>{selected.name}</strong><small>{selected.deviceCode}</small></div></div><div className="device-status-card"><span className={`connection-icon ${selected.isActive ? 'on' : 'off'}`}><Signal size={16} /></span><div><b>{selected.isActive ? 'Đang hoạt động' : 'Đã thu hồi'}</b><small>{selected.lastSeenAt ? `Tín hiệu cuối · ${toDate(selected.lastSeenAt).toLocaleString('vi-VN')}` : 'Chưa ghi nhận tín hiệu'}</small></div><i className={`connection-dot ${selected.isActive ? '' : 'off'}`} /></div><div className="device-info-lines"><div><span>Thửa ruộng</span><b>{selectedField?.name ?? `#${selected.fieldId}`}</b></div><div><span>Nông trại</span><b>{farms.find(farm => farm.id === selectedField?.farmId)?.name ?? '—'}</b></div><div><span>Ngày cấp</span><b>{toDate(selected.createdAt).toLocaleDateString('vi-VN')}</b></div></div>{user?.role === 'Admin' && selected.isActive && <div className="device-actions"><Button variant="secondary" onClick={() => void deviceAction(selected.id, 'rotate-key')}><RefreshCw size={14} />Cấp lại khóa</Button><Button variant="quiet" onClick={() => { if (window.confirm('Thu hồi khóa của thiết bị này?')) void deviceAction(selected.id, 'revoke') }}><X size={14} />Thu hồi</Button></div>}</> : <Empty title="Chưa có thiết bị" detail="Quản trị viên có thể cấp thiết bị cho một thửa ruộng." />}</section>
    </div>
    {selected && <section className="panel rules-panel"><div className="panel-heading"><div><span className="panel-kicker">ĐIỀU KHIỂN TƯỚI</span><h3>{selected.pumpDesiredOn ? 'Máy bơm đang bật' : 'Máy bơm đang tắt'}</h3></div><select value={selected.irrigationMode} onChange={e => void updateIrrigation({ irrigationMode: e.target.value as SensorDevice['irrigationMode'] })}><option value="Manual">Thủ công</option><option value="Automatic">Tự động</option><option value="Smart">Thông minh</option></select></div><div className="form-two"><FieldLabel label="Độ ẩm đất bật bơm (%)"><input type="number" min={0} max={100} step={1} defaultValue={selected.soilMoistureStartThresholdPercent} onBlur={e => { const n = Number(e.currentTarget.value); if (n !== selected.soilMoistureStartThresholdPercent) void updateIrrigation({ soilMoistureStartThresholdPercent: n }) }} /></FieldLabel><FieldLabel label="Giới hạn chạy (giây)"><input type="number" min={10} max={1800} step={10} defaultValue={selected.pumpMaxRunSeconds} onBlur={e => { const n = Number(e.currentTarget.value); if (n !== selected.pumpMaxRunSeconds) void updateIrrigation({ pumpMaxRunSeconds: n }) }} /></FieldLabel><FieldLabel label="Thời gian nghỉ (giây)"><input type="number" min={30} max={86400} step={30} defaultValue={selected.pumpCooldownSeconds} onBlur={e => { const n = Number(e.currentTarget.value); if (n !== selected.pumpCooldownSeconds) void updateIrrigation({ pumpCooldownSeconds: n }) }} /></FieldLabel></div>{selected.pumpLastReason && <p>{selected.pumpLastReason}</p>}{can('SensorIrrigation.Control') && <div className="device-actions">{selected.irrigationMode === 'Manual' && <Button disabled={!selected.isActive || selected.pumpEmergencyStopped} onClick={() => void pumpAction(selected.pumpDesiredOn ? 'stop' : 'start')}>{selected.pumpDesiredOn ? 'Tắt bơm' : 'Bật bơm'}</Button>}{selected.pumpEmergencyStopped ? <Button variant="secondary" onClick={() => void pumpAction('reset-emergency-stop')}>Bỏ dừng khẩn cấp</Button> : <Button variant="quiet" onClick={() => void pumpAction('emergency-stop')}>Dừng khẩn cấp</Button>}</div>}</section>}
    <section className="panel rules-panel"><div className="panel-heading"><div><span className="panel-kicker">TỰ ĐỘNG GIÁM SÁT</span><h3>Ngưỡng cảnh báo <span className="rule-count">{rules.length}</span></h3></div>{can('AlertRuleCreate') && <Button variant="secondary" onClick={() => { setRuleForm({ ...ruleForm, fieldId: String(fields[0]?.id ?? '') }); setRuleModal(true) }}><Plus size={14} />Thêm ngưỡng</Button>}</div>{rules.length ? <div className="rules-list">{rules.map(item => { const unit = item.metric === 'Temperature' ? '°C' : item.metric === 'PH' ? 'pH' : item.metric === 'LightLux' ? 'lux' : item.metric === 'DeviceOffline' ? 'phút' : '%'; return <div className="rule-row" key={item.id}><span className="rule-symbol"><Activity size={15} /></span><div className="rule-copy"><strong>{metricName(item.metric)}</strong><small>Thửa #{item.fieldId} · {item.consecutiveReadings} lần liên tiếp</small></div><div className="rule-condition">{item.lowerThreshold != null && <span><ArrowDown size={13} /> Dưới {item.lowerThreshold} {unit}</span>}{item.upperThreshold != null && <span><ArrowUp size={13} /> Trên {item.upperThreshold} {unit}</span>}</div><span className={`pill ${item.severity.toLowerCase()}`}>{item.severity === 'Urgent' ? 'Khẩn cấp' : 'Thông thường'}</span>{can('AlertRuleUpdate') && <button className={`switch ${item.isEnabled ? 'on' : ''}`} aria-label="Bật hoặc tắt ngưỡng" onClick={() => void toggleRule(item)}><i /></button>}</div> })}</div> : <Empty title="Chưa cấu hình ngưỡng" detail="Tạo ngưỡng để nhận cảnh báo khi thông số vượt giới hạn." />}<p className="sensor-note"><Activity size={14} />Đã hỗ trợ nhiệt độ, độ ẩm không khí, độ ẩm đất, pH và cường độ ánh sáng.</p></section>
    {deviceModal && <Modal title="Cấp thiết bị cảm biến" onClose={() => setDeviceModal(false)} footer={<><Button variant="secondary" onClick={() => setDeviceModal(false)}>Hủy</Button><Button type="submit" form="device-form" disabled={busy}>{busy ? 'Đang cấp...' : 'Cấp thiết bị'}</Button></>}><form id="device-form" className="resource-form" onSubmit={createDevice}><FieldLabel label="Tên thiết bị"><input required maxLength={100} value={deviceName} onChange={e => setDeviceName(e.target.value)} placeholder="Ví dụ: Cảm biến nhà kính 01" /></FieldLabel><FieldLabel label="Thửa ruộng"><select required value={fieldId} onChange={e => setFieldId(e.target.value)}><option value="">Chọn thửa ruộng</option>{fields.map(item => <option key={item.id} value={item.id}>{item.name} · {farms.find(farm => farm.id === item.farmId)?.name ?? `Nông trại #${item.farmId}`}</option>)}</select></FieldLabel></form></Modal>}
    {ruleModal && <Modal title="Cấu hình ngưỡng cảnh báo" onClose={() => setRuleModal(false)} footer={<><Button variant="secondary" onClick={() => setRuleModal(false)}>Hủy</Button><Button type="submit" form="rule-form" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu ngưỡng'}</Button></>}><form id="rule-form" className="resource-form" onSubmit={createRule}><FieldLabel label="Thửa ruộng"><select required value={ruleForm.fieldId} onChange={e => setRuleForm({ ...ruleForm, fieldId: e.target.value })}><option value="">Chọn thửa ruộng</option>{fields.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></FieldLabel><FieldLabel label="Chỉ số"><select value={ruleForm.metric} onChange={e => setRuleForm({ ...ruleForm, metric: e.target.value, lower: '' })}>{[['Temperature', 'Nhiệt độ (°C)'], ['AirHumidity', 'Độ ẩm không khí (%)'], ['SoilMoisture', 'Độ ẩm đất (%)'], ['PH', 'Độ pH'], ['LightLux', 'Ánh sáng (lux)'], ['DeviceOffline', 'Mất tín hiệu (phút)']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></FieldLabel>{ruleForm.metric !== 'DeviceOffline' && <FieldLabel label="Ngưỡng dưới"><input type="number" step="0.1" value={ruleForm.lower} onChange={e => setRuleForm({ ...ruleForm, lower: e.target.value })} placeholder="Không bắt buộc" /></FieldLabel>}<FieldLabel label={ruleForm.metric === 'DeviceOffline' ? 'Không có tín hiệu quá (phút)' : 'Ngưỡng trên'}><input type="number" step="0.1" value={ruleForm.upper} onChange={e => setRuleForm({ ...ruleForm, upper: e.target.value })} placeholder="Không bắt buộc" /></FieldLabel><div className="form-two"><FieldLabel label="Số lần liên tiếp"><input type="number" min={2} max={10} value={ruleForm.consecutive} onChange={e => setRuleForm({ ...ruleForm, consecutive: Number(e.target.value) })} /></FieldLabel><FieldLabel label="Mức độ"><select value={ruleForm.severity} onChange={e => setRuleForm({ ...ruleForm, severity: e.target.value })}><option value="Normal">Thông thường</option><option value="Urgent">Khẩn cấp</option></select></FieldLabel></div></form></Modal>}
    {secret && <Modal title="Khóa thiết bị mới" onClose={() => setSecret('')}><div className="secret-notice"><AlertTriangle size={20} /><div><strong>Lưu khóa này ngay bây giờ</strong><p>Khóa chỉ hiển thị một lần. Cấu hình vào firmware cảm biến và giữ ở nơi an toàn.</p></div></div><div className="secret-key"><code>{secret}</code><button onClick={() => void navigator.clipboard.writeText(secret)}><Clipboard size={15} />Sao chép</button></div></Modal>}
  </div>
}
