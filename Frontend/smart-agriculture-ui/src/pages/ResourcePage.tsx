import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Building2, CalendarDays, Check, ChevronDown, CircleCheck, Clipboard, Download, Droplets, ExternalLink, Eye, FileSpreadsheet, FileText, Leaf, MapPin, Pencil, QrCode, Search, ShieldAlert, Sprout, Trash2, Wheat, Wifi, X } from 'lucide-react'
import QRCode from 'qrcode'
import { api, downloadBlob, errorMessage } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { AddButton, Button, Empty, FieldLabel, Loading, Modal, PageHeading } from '../components/Primitives'
import type { Crop, Farm, Field, Planting } from '../types'
import { useLanguage } from '../context/LanguageContext'
import { FarmLocationPicker } from './FarmLocationPicker'
import { FieldPolygonPicker } from './FieldPolygonPicker'

type SchemaField = { key: string; label: string; type?: 'text' | 'number' | 'date' | 'textarea' | 'select'; required?: boolean; options?: { label: string; value: string | number }[]; source?: 'farms' | 'fields' | 'crops' | 'plantings' | 'users'; hidden?: boolean; updateOnly?: boolean; createOnly?: boolean }
type Column = { key: string; label: string; format?: (value: unknown, row: Row) => string | ReactNode }
type Row = Record<string, any> & { id?: number }
type Resource = { title: string; eyebrow: string; detail: string; endpoint: string; read: string; create?: string; update?: string; remove?: string; fields: SchemaField[]; columns: Column[]; empty?: string; readOnly?: boolean }

const catalog: Record<string, Resource> = {
  farms: { title: 'Nông trại', eyebrow: 'KHÔNG GIAN CANH TÁC', detail: 'Quản lý các nông trại và thông tin khu vực sản xuất.', endpoint: '/farm', read: 'Farm.Read', create: 'Farm.Create', update: 'Farm.Update', remove: 'Farm.Delete', fields: [{ key: 'name', label: 'Tên nông trại', required: true }, { key: 'address', label: 'Địa chỉ thực tế', required: true }, { key: 'area', label: 'Diện tích (ha)', type: 'number', required: true }, { key: 'ownerId', label: 'Chủ sở hữu', type: 'select', source: 'users', hidden: true }], columns: [{ key: 'name', label: 'Tên nông trại' }, { key: 'address', label: 'Địa chỉ', format: (v, r) => String(v || r.location || '—') }, { key: 'latitude', label: 'Vĩ độ' }, { key: 'longitude', label: 'Kinh độ' }, { key: 'area', label: 'Diện tích', format: v => `${v ?? 0} ha` }, { key: 'owner', label: 'Chủ sở hữu', format: (_, r) => r.owner?.fullName || r.owner?.username || `#${r.ownerId}` }, { key: 'fields', label: 'Thửa', format: v => Array.isArray(v) ? v.length : 0 }] },
  fields: { title: 'Thửa ruộng', eyebrow: 'BẢN ĐỒ CANH TÁC', detail: 'Theo dõi diện tích, loại đất và nông trại sở hữu từng thửa.', endpoint: '/field', read: 'Field.Read', create: 'Field.Create', update: 'Field.Update', remove: 'Field.Delete', fields: [{ key: 'name', label: 'Tên thửa ruộng', required: true }, { key: 'farmId', label: 'Nông trại', type: 'select', source: 'farms', required: true }, { key: 'soilType', label: 'Loại đất' }, { key: 'area', label: 'Diện tích (ha)', type: 'number', required: true }, { key: 'boundaryGeoJson', label: 'Vẽ ranh giới bản đồ (tự tính ha)' }, { key: 'description', label: 'Mô tả', type: 'textarea' }], columns: [{ key: 'name', label: 'Tên thửa' }, { key: 'farmId', label: 'Nông trại', format: (_, r) => r.farm?.name || `Nông trại #${r.farmId}` }, { key: 'soilType', label: 'Loại đất' }, { key: 'area', label: 'Diện tích', format: v => `${v ?? 0} ha` }, { key: 'description', label: 'Ghi chú', format: v => String(v || '—') }] },
  crops: { title: 'Cây trồng', eyebrow: 'THƯ VIỆN GIỐNG CÂY', detail: 'Danh mục cây trồng và thông tin chu kỳ sinh trưởng.', endpoint: '/crop', read: 'Crop.Read', create: 'Crop.Create', update: 'Crop.Update', remove: 'Crop.Delete', fields: [{ key: 'name', label: 'Tên cây trồng', required: true }, { key: 'category', label: 'Nhóm cây' }, { key: 'growthDays', label: 'Chu kỳ (ngày)', type: 'number', required: true }, { key: 'description', label: 'Mô tả', type: 'textarea' }], columns: [{ key: 'name', label: 'Cây trồng' }, { key: 'category', label: 'Nhóm' }, { key: 'growthDays', label: 'Chu kỳ', format: v => `${v} ngày` }, { key: 'description', label: 'Mô tả' }] },
  plantings: { title: 'Vụ mùa', eyebrow: 'KẾ HOẠCH MÙA VỤ', detail: 'Theo dõi cây trồng, thửa ruộng và tiến độ của từng vụ.', endpoint: '/planting', read: 'Planting.Read', create: 'Planting.Create', update: 'Planting.Update', remove: 'Planting.Delete', fields: [{ key: 'fieldId', label: 'Thửa ruộng', type: 'select', source: 'fields', required: true }, { key: 'cropId', label: 'Cây trồng', type: 'select', source: 'crops', required: true }, { key: 'plantingDate', label: 'Ngày gieo trồng', type: 'date', required: true }, { key: 'expectedHarvestDate', label: 'Ngày thu hoạch dự kiến', type: 'date' }, { key: 'status', label: 'Trạng thái', type: 'select', options: ['Growing', 'Harvested', 'Completed', 'Cancelled'].map(x => ({ label: statusLabel(x), value: x })) }], columns: [{ key: 'cropId', label: 'Cây trồng', format: (_, r) => String(r.cropName ?? `Cây #${r.cropId}`) }, { key: 'fieldId', label: 'Thửa ruộng', format: (_, r) => String(r.fieldName ?? `Thửa #${r.fieldId}`) }, { key: 'plantingDate', label: 'Ngày gieo', format: dateFmt }, { key: 'expectedHarvestDate', label: 'Dự kiến thu hoạch', format: dateFmt }, { key: 'status', label: 'Trạng thái', format: v => <span className="pill neutral">{statusLabel(String(v))}</span> }] },
  harvests: { title: 'Thu hoạch', eyebrow: 'SẢN LƯỢNG & CHẤT LƯỢNG', detail: 'Ghi nhận sản lượng thực tế theo từng vụ trồng.', endpoint: '/harvest', read: 'Harvest.Read', create: 'Harvest.Create', update: 'Harvest.Update', remove: 'Harvest.Delete', fields: [{ key: 'plantingId', label: 'Vụ mùa', type: 'select', source: 'plantings', required: true }, { key: 'harvestDate', label: 'Ngày thu hoạch', type: 'date', required: true }, { key: 'quantityKg', label: 'Sản lượng (kg)', type: 'number', required: true }, { key: 'quality', label: 'Chất lượng' }, { key: 'notes', label: 'Ghi chú', type: 'textarea' }], columns: [{ key: 'plantingId', label: 'Vụ mùa', format: (_, r) => String(r.plantingLabel ?? `#${r.plantingId}`) }, { key: 'harvestDate', label: 'Ngày thu hoạch', format: dateFmt }, { key: 'quantityKg', label: 'Sản lượng', format: v => `${v} kg` }, { key: 'quality', label: 'Phân loại' }, { key: 'notes', label: 'Ghi chú' }] },
  care: { title: 'Lịch chăm sóc', eyebrow: 'NHỊP ĐIỆU MÙA VỤ', detail: 'Lên lịch tưới nước, bón phân và các công việc chăm sóc.', endpoint: '/careSchedule', read: 'CareSchedule.Read', create: 'CareSchedule.Create', update: 'CareSchedule.Update', remove: 'CareSchedule.Delete', fields: [{ key: 'plantingId', label: 'Vụ mùa', type: 'select', source: 'plantings', required: true }, { key: 'taskType', label: 'Công việc', type: 'select', required: true, options: ['Tưới nước', 'Bón phân', 'Phun thuốc', 'Làm cỏ', 'Tỉa cành'].map(x => ({ label: x, value: x })) }, { key: 'scheduledDate', label: 'Ngày thực hiện', type: 'date', required: true }, { key: 'status', label: 'Trạng thái', type: 'select', required: true, updateOnly: true, options: ['Chờ làm', 'Đã làm', 'Bỏ qua'].map(x => ({ label: statusLabel(x), value: x })) }, { key: 'notes', label: 'Ghi chú', type: 'textarea' }], columns: [{ key: 'taskType', label: 'Công việc' }, { key: 'plantingId', label: 'Vụ mùa', format: (_, r) => String(r.plantingLabel ?? `#${r.plantingId}`) }, { key: 'scheduledDate', label: 'Ngày dự kiến', format: dateFmt }, { key: 'status', label: 'Trạng thái', format: v => <span className={`pill ${careStatusKind(v)}`}>{statusLabel(String(v))}</span> }, { key: 'completedAt', label: 'Hoàn thành lúc', format: dateTimeFmt }, { key: 'notes', label: 'Ghi chú' }] },
  pests: { title: 'Sâu bệnh', eyebrow: 'SỨC KHỎE CÂY TRỒNG', detail: 'Ghi nhận và theo dõi xử lý các sự cố sâu bệnh trên đồng ruộng.', endpoint: '/pestIncident', read: 'PestIncident.Read', create: 'PestIncident.Create', update: 'PestIncident.Update', remove: 'PestIncident.Delete', fields: [{ key: 'plantingId', label: 'Vụ mùa', type: 'select', source: 'plantings', required: true }, { key: 'pestName', label: 'Tên sâu bệnh', required: true }, { key: 'severity', label: 'Mức độ', type: 'select', required: true, options: ['Thấp', 'Trung bình', 'Cao'].map(x => ({ label: x, value: x })) }, { key: 'detectedDate', label: 'Ngày phát hiện', type: 'date', required: true }, { key: 'treatment', label: 'Biện pháp xử lý', type: 'textarea' }, { key: 'status', label: 'Tiến độ', type: 'select', required: true, updateOnly: true, options: ['Open', 'Treated', 'Resolved'].map(x => ({ label: statusLabel(x), value: x })) }, { key: 'resolutionDate', label: 'Ngày khỏi bệnh', type: 'date', updateOnly: true }, { key: 'notes', label: 'Ghi chú', type: 'textarea' }], columns: [{ key: 'pestName', label: 'Sâu bệnh' }, { key: 'plantingId', label: 'Vụ mùa', format: v => `#${v}` }, { key: 'severity', label: 'Mức độ', format: v => <span className={`pill ${String(v).toLowerCase()}`}>{statusLabel(String(v))}</span> }, { key: 'detectedDate', label: 'Ngày phát hiện', format: dateFmt }, { key: 'status', label: 'Tiến độ', format: v => statusLabel(String(v)) }, { key: 'treatment', label: 'Xử lý' }] },
  sensors: { title: 'Thiết bị cảm biến', eyebrow: 'GIÁM SÁT IOT', detail: 'Quản lý cảm biến được gắn với thửa ruộng và trạng thái kết nối.', endpoint: '/sensor-devices', read: 'SensorDevice.Read', create: 'SensorDevice.Create', update: 'SensorDevice.Update', remove: 'SensorDevice.Delete', fields: [{ key: 'fieldId', label: 'Thửa ruộng', type: 'select', source: 'fields', required: true }, { key: 'name', label: 'Tên thiết bị', required: true }], columns: [{ key: 'name', label: 'Thiết bị' }, { key: 'deviceCode', label: 'Mã thiết bị', format: v => <code className="inline-code">{String(v ?? '')}</code> }, { key: 'fieldId', label: 'Thửa ruộng', format: (_, r) => `Thửa #${r.fieldId}` }, { key: 'lastSeenAt', label: 'Tín hiệu gần nhất', format: dateFmt }, { key: 'isActive', label: 'Trạng thái', format: v => <span className={`pill ${v ? 'active' : 'neutral'}`}><i className="pill-dot" />{v ? 'Đang hoạt động' : 'Đã thu hồi'}</span> }] },
  alerts: { title: 'Cảnh báo', eyebrow: 'TRUNG TÂM THÔNG BÁO', detail: 'Theo dõi các cảnh báo từ cảm biến và tình trạng xử lý.', endpoint: '/alerts', read: 'Alert.Read', update: 'Alert.Update', remove: 'Alert.Delete', readOnly: true, fields: [], columns: [{ key: 'severity', label: 'Mức độ', format: v => <span className={`pill ${String(v).toLowerCase()}`}>{statusLabel(String(v))}</span> }, { key: 'message', label: 'Nội dung' }, { key: 'fieldId', label: 'Thửa ruộng', format: v => `Thửa #${v}` }, { key: 'triggeredAtUtc', label: 'Thời điểm', format: dateFmt }, { key: 'status', label: 'Trạng thái', format: v => <span className={`pill ${String(v).toLowerCase()}`}>{statusLabel(String(v))}</span> }] },
  users: { title: 'Người dùng', eyebrow: 'QUẢN TRỊ TRUY CẬP', detail: 'Danh sách tài khoản và vai trò trong hệ thống.', endpoint: '/users?pageNumber=1&pageSize=50', read: 'User.Read', remove: 'User.Delete', readOnly: true, fields: [], columns: [{ key: 'username', label: 'Tài khoản' }, { key: 'fullName', label: 'Họ và tên' }, { key: 'email', label: 'Email' }, { key: 'role', label: 'Vai trò', format: v => <span className="pill neutral">{String(v) === 'Admin' ? 'Quản trị viên' : 'Nông hộ'}</span> }, { key: 'createdAt', label: 'Ngày tạo', format: dateFmt }] },
  audit: { title: 'Nhật ký hoạt động', eyebrow: 'MINH BẠCH HỆ THỐNG', detail: 'Lịch sử thay đổi giúp truy vết thao tác trên dữ liệu.', endpoint: '/auditlog?pageNumber=1&pageSize=50', read: 'AdminOnly', readOnly: true, fields: [], columns: [{ key: 'timestamp', label: 'Thời gian', format: dateFmt }, { key: 'username', label: 'Người dùng' }, { key: 'action', label: 'Thao tác', format: v => <span className={`audit-action ${String(v).toLowerCase()}`}>{String(v ?? '')}</span> }, { key: 'entityName', label: 'Đối tượng' }, { key: 'entityId', label: 'Mã bản ghi' }, { key: 'role', label: 'Vai trò' }] },
}

function dateFmt(v: unknown) { if (!v) return '—'; const s = String(v); const d = new Date(/(Z|[+-]\d\d:\d\d)$/.test(s) ? s : `${s}Z`); return Number.isNaN(d.valueOf()) ? s : d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) }
function dateTimeFmt(v: unknown) { if (!v) return '—'; const s = String(v); const d = new Date(/(Z|[+-]\d\d:\d\d)$/.test(s) ? s : `${s}Z`); return Number.isNaN(d.valueOf()) ? s : d.toLocaleString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }
function statusLabel(value: string) {
  const labels: Record<string, string> = {
    New: 'M\u1edbi', Seen: '\u0110\u00e3 xem', Resolved: '\u0110\u00e3 x\u1eed l\u00fd', Open: '\u0110ang x\u1ea3y ra', Treated: '\u0110\u00e3 x\u1eed l\u00fd',
    Low: 'Th\u1ea5p', Medium: 'Trung b\u00ecnh', High: 'Cao', Growing: '\u0110ang ph\u00e1t tri\u1ec3n', Harvested: '\u0110\u00e3 thu ho\u1ea1ch',
    Completed: 'Ho\u00e0n t\u1ea5t', Cancelled: '\u0110\u00e3 h\u1ee7y', Pending: 'Ch\u1edd l\u00e0m', Skipped: 'B\u1ecf qua', Urgent: 'Kh\u1ea9n c\u1ea5p', Normal: 'Th\u00f4ng th\u01b0\u1eddng',
  }
  return labels[value] ?? value
}function careStatusKind(value: unknown): 'pending' | 'completed' | 'skipped' | 'unknown' {
  const normalized = String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase().trim()
  if (['pending', 'cho lam'].includes(normalized)) return 'pending'
  if (['completed', 'da lam', 'hoan tat'].includes(normalized)) return 'completed'
  if (['skipped', 'bo qua'].includes(normalized)) return 'skipped'
  return 'unknown'
}
function extractRows<T = Row>(data: any): T[] { if (Array.isArray(data)) return data as T[]; return (data?.items ?? data?.data ?? []) as T[] }
function normalize(row: Row): Row { if (!row.id && row.Id) return { ...row, id: row.Id }; return row }
function sourceRows(source: SchemaField['source'], lists: { farms: Farm[]; fields: Field[]; crops: Crop[]; plantings: Planting[]; users: Row[] }) { if (!source) return []; if (source === 'plantings') return lists.plantings.map(item => { const crop = lists.crops.find(row => row.id === item.cropId)?.name ?? `Cây #${item.cropId}`; const field = lists.fields.find(row => row.id === item.fieldId)?.name ?? `Thửa #${item.fieldId}`; return { label: `${crop} · ${field} · Vụ #${item.id}`, value: item.id } }); if (source === 'users') return lists.users.map(item => ({ label: String(item.username ?? `Người dùng #${item.id}`), value: Number(item.id) })); return lists[source].map(item => ({ label: String((item as any).name ?? ''), value: Number(item.id) })) }

export function ResourcePage({ name }: { name: string }) {
  const resource = catalog[name]
  const { user, can } = useAuth()
  const { t, tr } = useLanguage()
  const [rows, setRows] = useState<Row[]>([])
  const [lists, setLists] = useState({ farms: [] as Farm[], fields: [] as Field[], crops: [] as Crop[], plantings: [] as Planting[], users: [] as Row[] })
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editRow, setEditRow] = useState<Row | null>(null)
  const [detailRow, setDetailRow] = useState<Row | null>(null)
  const [qrModal, setQrModal] = useState<{ id: number; title: string; url: string; dataUrl: string } | null>(null)
  const [exporting, setExporting] = useState(false)
  const [secret, setSecret] = useState('')
  const [values, setValues] = useState<Record<string, any>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [busyActionId, setBusyActionId] = useState<number | null>(null)
  const reload = useCallback(async () => {
    setLoading(true); setError('')
    try { const { data } = await api.get(resource.endpoint); setRows(extractRows(data).map(normalize)) }
    catch (e) { setError(errorMessage(e)) } finally { setLoading(false) }
  }, [resource.endpoint])
  useEffect(() => { void reload() }, [reload])
  useEffect(() => {
    const calls: Promise<any>[] = [api.get('/farm'), api.get('/field'), api.get('/crop'), api.get('/planting')]
    if (user?.role === 'Admin') calls.push(api.get('/users?pageNumber=1&pageSize=100'))
    Promise.allSettled(calls).then(results => setLists(prev => ({ ...prev,
      farms: results[0].status === 'fulfilled' ? extractRows<Farm>(results[0].value.data) : prev.farms,
      fields: results[1].status === 'fulfilled' ? extractRows<Field>(results[1].value.data) : prev.fields,
      crops: results[2].status === 'fulfilled' ? extractRows<Crop>(results[2].value.data) : prev.crops,
      plantings: results[3].status === 'fulfilled' ? extractRows<Planting>(results[3].value.data) : prev.plantings,
      users: results[4]?.status === 'fulfilled' ? extractRows(results[4].value.data) : prev.users,
    })))
  }, [user?.role])
  if (!resource) return <div className="notice notice-error">Không tìm thấy trang.</div>
  const permission = (p?: string) => !!p && (p === 'AdminOnly' ? user?.role === 'Admin' : can(p))
  const canCreate = permission(resource.create)
  const canUpdate = permission(resource.update)
  const canDelete = permission(resource.remove)
  const plantingLabel = (id: number) => {
    const planting = lists.plantings.find(item => item.id === id)
    if (!planting) return `#${id}`
    const crop = lists.crops.find(item => item.id === planting.cropId)?.name ?? `Cây #${planting.cropId}`
    const field = lists.fields.find(item => item.id === planting.fieldId)?.name ?? `Thửa #${planting.fieldId}`
    return `${crop} · ${field}`
  }
  const enrichedRows = rows.map(row => {
    if (name === 'farms') {
      const farmFields = lists.fields.filter(field => Number(field.farmId) === Number(row.id))
      const fieldIds = new Set(farmFields.map(field => Number(field.id)))
      const plantingCount = lists.plantings.filter(planting => fieldIds.has(Number(planting.fieldId))).length
      return { ...row, fieldCount: farmFields.length, plantingCount }
    }
    if (name === 'fields') {
      const farm = lists.farms.find(item => Number(item.id) === Number(row.farmId))
      const plantingCount = lists.plantings.filter(planting => Number(planting.fieldId) === Number(row.id)).length
      return { ...row, farmName: farm?.name ?? `Farm #${row.farmId}`, plantingCount }
    }
    if (name === 'crops') {
      const plantingCount = lists.plantings.filter(planting => Number(planting.cropId) === Number(row.id)).length
      return { ...row, plantingCount }
    }
    if (name === 'plantings') {
      const crop = lists.crops.find(item => item.id === row.cropId)
      const field = lists.fields.find(item => item.id === row.fieldId)
      return { ...row, cropName: crop?.name ?? `Cây #${row.cropId}`, fieldName: field?.name ?? `Thửa #${row.fieldId}`, farmName: lists.farms.find(item => item.id === field?.farmId)?.name }
    }
    if (name === 'harvests' || name === 'care') return { ...row, plantingLabel: plantingLabel(row.plantingId) }
    return row
  })
  const filtered = enrichedRows.filter(row => JSON.stringify(row).toLocaleLowerCase().includes(search.toLocaleLowerCase()))
  const startCreate = () => { setEditRow(null); setValues(initialValues(resource, user?.id)); setError(''); setFormOpen(true) }
  const startEdit = (row: Row) => { setEditRow(row); setValues({ ...Object.fromEntries(resource.fields.map(f => [f.key, dateInput(row[f.key])])), ...(name === 'farms' ? { latitude: row.latitude, longitude: row.longitude, placeId: row.placeId } : {}) }); setError(''); setFormOpen(true) }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    const payload = { ...values }
    for (const field of resource.fields) if ((!editRow && field.updateOnly) || (editRow && field.createOnly)) delete payload[field.key]
    if (user?.role === 'Farmer' && name === 'farms') payload.ownerId = Number(user.id)
    for (const field of resource.fields) if (field.type === 'number' || field.type === 'select') payload[field.key] = payload[field.key] === '' ? null : Number.isNaN(Number(payload[field.key])) ? payload[field.key] : Number(payload[field.key])
    try {
      const { data } = editRow ? await api.put(`${resource.endpoint}/${editRow.id}`, payload) : await api.post(resource.endpoint, payload)
      setFormOpen(false)
      if (data?.apiKey) setSecret(data.apiKey)
      await reload()
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  async function remove(row: Row) {
    const label = row.name || row.pestName || row.message || row.username || `#${row.id}`
    if (!window.confirm(`Bạn có chắc muốn xóa hoặc thu hồi “${label}”?`)) return
    try { await api.delete(`${resource.endpoint.split('?')[0]}/${row.id}`); await reload() } catch (e) { setError(errorMessage(e)) }
  }
  async function action(row: Row, operation: 'complete' | 'seen' | 'resolve' | 'rotate' | 'revoke') {
    setBusyActionId(Number(row.id))
    setError('')
    try {
      const url = operation === 'complete' ? `/careSchedule/${row.id}/complete` : operation === 'seen' ? `/alerts/${row.id}/seen` : operation === 'resolve' ? `/alerts/${row.id}/resolve` : operation === 'rotate' ? `/sensor-devices/${row.id}/rotate-key` : `/sensor-devices/${row.id}/revoke`
      const { data } = await api.post(url)
      if (data?.apiKey) setSecret(data.apiKey)
      if (operation === 'complete') setRows(current => current.map(item => item.id === row.id ? { ...item, ...data } : item))
      await reload()
    } catch (e) { setError(errorMessage(e)) } finally { setBusyActionId(null) }
  }
  const rowActions = (row: Row) => <div className="row-actions">
    {name === 'care' && careStatusKind(row.status) === 'pending' && permission(resource.update) && <button aria-label={t('Đánh dấu hoàn thành')} className="row-action success" title={t('Đánh dấu hoàn thành')} disabled={busyActionId === row.id} onClick={() => void action(row, 'complete')}><CircleCheck size={16} /></button>}
    {name === 'alerts' && row.status === 'New' && permission(resource.update) && <button aria-label={t('Đánh dấu đã xem')} className="row-action success" title={t('Đánh dấu đã xem')} onClick={() => void action(row, 'seen')}><Eye size={16} /></button>}
    {name === 'alerts' && user?.role === 'Admin' && row.status !== 'Resolved' && <button aria-label={t('Xử lý cảnh báo')} className="row-action success" title={t('Xử lý cảnh báo')} onClick={() => void action(row, 'resolve')}><Check size={16} /></button>}
    {name === 'sensors' && user?.role === 'Admin' && row.isActive && <button aria-label={t('Xoay khóa')} className="row-action" title={t('Cấp lại khóa')} onClick={() => void action(row, 'rotate')}><Wifi size={16} /></button>}
    {name === 'sensors' && user?.role === 'Admin' && row.isActive && <button aria-label={t('Thu hồi khóa')} className="row-action danger" title={t('Thu hồi khóa')} onClick={() => void action(row, 'revoke')}><X size={16} /></button>}
    <button aria-label={t('Xem chi tiết')} className="row-action" onClick={() => setDetailRow(row)}><Eye size={16} /></button>
    {canUpdate && !resource.readOnly && <button aria-label={t('Chỉnh sửa')} className="row-action" onClick={() => startEdit(row)}><Pencil size={15} /></button>}
    {canDelete && <button aria-label={t('Xóa')} className="row-action danger" onClick={() => void remove(row)}><Trash2 size={15} /></button>}
  </div>
  const quantityTotal = rows.reduce((sum, row) => sum + Number(row.quantityKg ?? 0), 0)
  const completedCount = rows.filter(row => name === 'care' ? careStatusKind(row.status) === 'completed' : row.status === 'Completed').length
  const pendingCount = rows.filter(row => careStatusKind(row.status) === 'pending').length
  const todayIso = new Date().toISOString().slice(0, 10)
  const overdueCount = rows.filter(row => row.isOverdue || (careStatusKind(row.status) === 'pending' && row.scheduledDate && String(row.scheduledDate).slice(0, 10) < todayIso)).length
  const totalArea = rows.reduce((sum, row) => sum + Number(row.area ?? 0), 0)
  const averageGrowthDays = rows.length ? Math.round(rows.reduce((sum, row) => sum + Number(row.growthDays ?? 0), 0) / rows.length) : 0
  const progressFor = (row: Row) => {
    if (row.status === 'Harvested' || row.status === 'Completed') return 100
    if (!row.expectedHarvestDate) return 0
    const start = new Date(row.plantingDate).getTime(), end = new Date(row.expectedHarvestDate).getTime(), now = Date.now()
    return end <= start ? 0 : Math.min(99, Math.max(0, Math.round((now - start) / (end - start) * 100)))
  }
  const stats = name === 'farms' ? [
    { label: 'Nông trại', value: rows.length, icon: Building2, tone: 'sage' },
    { label: 'Diện tích', value: `${totalArea.toLocaleString('vi-VN')} ha`, icon: MapPin, tone: 'blue' },
    { label: 'Thửa ruộng', value: lists.fields.length, icon: Leaf, tone: 'peach' },
  ] : name === 'fields' ? [
    { label: 'Thửa ruộng', value: rows.length, icon: MapPin, tone: 'sage' },
    { label: 'Diện tích', value: `${totalArea.toLocaleString('vi-VN')} ha`, icon: Building2, tone: 'blue' },
    { label: 'Nông trại', value: new Set(rows.map(row => row.farmId)).size, icon: Leaf, tone: 'peach' },
  ] : name === 'crops' ? [
    { label: 'Cây trồng', value: rows.length, icon: Sprout, tone: 'sage' },
    { label: 'Nhóm cây', value: new Set(rows.map(row => row.category).filter(Boolean)).size, icon: Leaf, tone: 'blue' },
    { label: 'Chu kỳ trung bình', value: `${averageGrowthDays} ngày`, icon: CalendarDays, tone: 'peach' },
  ] : name === 'plantings' ? [
    { label: 'Tổng vụ mùa', value: rows.length, icon: Sprout, tone: 'sage' },
    { label: 'Đang phát triển', value: rows.filter(row => row.status === 'Growing').length, icon: Leaf, tone: 'blue' },
    { label: 'Đã thu hoạch', value: rows.filter(row => row.status === 'Harvested' || row.status === 'Completed').length, icon: Wheat, tone: 'peach' },
  ] : name === 'harvests' ? [
    { label: 'Tổng sản lượng', value: `${quantityTotal.toLocaleString('vi-VN')} kg`, icon: Wheat, tone: 'sage' },
    { label: 'Số lần thu', value: rows.length, icon: CalendarDays, tone: 'blue' },
    { label: 'Trung bình mỗi lần', value: `${rows.length ? Math.round(quantityTotal / rows.length).toLocaleString('vi-VN') : 0} kg`, icon: Sprout, tone: 'peach' },
  ] : name === 'care' ? [
    { label: 'Chờ thực hiện', value: pendingCount, icon: CalendarDays, tone: 'blue' },
    { label: 'Quá hạn', value: overdueCount, icon: CircleCheck, tone: 'peach' },
    { label: 'Đã hoàn thành', value: completedCount, icon: Check, tone: 'sage' },
  ] : []
  const operationCards = () => filtered.map(row => {
    if (name === 'farms') return <article className="operation-card catalog-card farm-card" key={row.id}>
      <div className="operation-card-head"><span className="operation-icon sage"><Building2 size={20} /></span><div className="operation-card-title"><small>{t('Nông trại')}</small><h3>{row.name}</h3></div><span className="catalog-count-pill">{row.fieldCount} {t('thửa')}</span></div>
      <div className="catalog-primary-value"><MapPin size={17} /><strong>{Number(row.area ?? 0).toLocaleString('vi-VN')} ha</strong><span>{t('Diện tích')}</span></div>
      <div className="catalog-meta-grid"><div><small>{t('Vị trí')}</small><strong>{row.location || '—'}</strong></div><div><small>{t('Chủ sở hữu')}</small><strong>{row.owner?.fullName || row.owner?.username || `#${row.ownerId ?? row.id}`}</strong></div><div><small>{t('Vụ mùa')}</small><strong>{row.plantingCount}</strong></div></div>
      <div className="operation-card-actions">{rowActions(row)}</div>
    </article>
    if (name === 'fields') return <article className="operation-card catalog-card field-card" key={row.id}>
      <div className="operation-card-head"><span className="operation-icon blue"><MapPin size={20} /></span><div className="operation-card-title"><small>{t('Thửa ruộng')}</small><h3>{row.name}</h3></div><span className="catalog-count-pill">{Number(row.area ?? 0).toLocaleString('vi-VN')} ha</span></div>
      <div className="operation-location"><Building2 size={15} /><strong>{row.farmName}</strong>{row.boundaryGeoJson && <span className="pill active polygon-badge">{tr('Đã vẽ bản đồ', 'Polygon mapped')}</span>}</div>
      <div className="catalog-meta-grid"><div><small>{t('Loại đất')}</small><strong>{row.soilType || '—'}</strong></div><div><small>{t('Vụ mùa')}</small><strong>{row.plantingCount}</strong></div></div>
      {row.description && <p className="operation-notes catalog-description">{row.description}</p>}
      <div className="operation-card-actions">{rowActions(row)}</div>
    </article>
    if (name === 'crops') return <article className="operation-card catalog-card crop-card" key={row.id}>
      <div className="operation-card-head"><span className="operation-icon sage"><Sprout size={20} /></span><div className="operation-card-title"><small>{t('Cây trồng')}</small><h3>{row.name}</h3></div><span className="catalog-count-pill">{row.plantingCount} {t('vụ')}</span></div>
      <div className="catalog-primary-value"><CalendarDays size={17} /><strong>{row.growthDays ?? 0} {t('ngày')}</strong><span>{t('Chu kỳ (ngày)')}</span></div>
      <div className="catalog-meta-grid"><div><small>{t('Nhóm cây')}</small><strong>{row.category || '—'}</strong></div></div>
      {row.description && <p className="operation-notes catalog-description">{row.description}</p>}
      <div className="operation-card-actions">{rowActions(row)}</div>
    </article>
    if (name === 'plantings') {
      const progress = progressFor(row)
      return <article className="operation-card planting-card" key={row.id}>
        <div className="operation-card-head"><span className="operation-icon sage"><Sprout size={20} /></span><div className="operation-card-title"><small>{t('Cây trồng')}</small><h3>{row.cropName}</h3></div><span className={`pill ${String(row.status).toLowerCase()}`}>{t(statusLabel(String(row.status)))}</span></div>
        <div className="operation-location"><MapPin size={15} /><strong>{row.fieldName}</strong>{row.farmName && <span>· {row.farmName}</span>}</div>
        <div className="planting-progress"><div><span>{t('Tiến độ ước tính')}</span><b>{row.expectedHarvestDate ? `${progress}%` : t('Chưa có ngày dự kiến')}</b></div><div className="completion-track"><i style={{ width: `${progress}%` }} /></div></div>
        <div className="operation-dates"><div><small>{t('Ngày gieo trồng')}</small><strong>{dateFmt(row.plantingDate)}</strong></div><div><small>{t('Dự kiến thu hoạch')}</small><strong>{dateFmt(row.expectedHarvestDate)}</strong></div></div>
        <div className="operation-card-actions">{rowActions(row)}</div>
      </article>
    }
    if (name === 'harvests') return <article className="operation-card harvest-card" key={row.id}>
      <div className="operation-card-head"><span className="operation-icon blue"><Wheat size={20} /></span><div className="operation-card-title"><small>{t('Lần thu hoạch')} · {dateFmt(row.harvestDate)}</small><h3>{row.plantingLabel}</h3></div><button type="button" className="qr-chip-btn" title={tr('Mã QR truy xuất nguồn gốc', 'Traceability QR Code')} onClick={() => { const url = `${window.location.origin}/trace/${row.id}`; void QRCode.toDataURL(url, { width: 320, margin: 2, color: { dark: '#233b2a', light: '#ffffff' } }).then(dataUrl => setQrModal({ id: Number(row.id), title: String(row.plantingLabel || `SF-H${String(row.id).padStart(5, '0')}`), url, dataUrl })) }}><QrCode size={15} /><span>QR</span></button></div>
      <div className="harvest-quantity">{Number(row.quantityKg ?? 0).toLocaleString('vi-VN')} <span>kg</span></div>
      <div className="harvest-quality"><span>{t('Chất lượng')}</span><strong>{row.quality || '—'}</strong></div>
      {row.notes && <p className="operation-notes">{row.notes}</p>}
      <div className="operation-card-actions">{rowActions(row)}</div>
    </article>
    const TaskIcon = /tưới|watering/i.test(String(row.taskType)) ? Droplets : /bón|fertiliz/i.test(String(row.taskType)) ? Sprout : /cỏ|weeding/i.test(String(row.taskType)) ? Leaf : Wheat
    const isCompleted = careStatusKind(row.status) === 'completed'
    const isSkipped = careStatusKind(row.status) === 'skipped'
    return <article className={`operation-card care-card ${row.isOverdue ? 'care-overdue' : ''} ${isCompleted ? 'care-completed' : ''}`} key={row.id}>
      <div className="operation-card-head"><span className={`operation-icon ${row.isOverdue ? 'peach' : isCompleted ? 'sage' : 'blue'}`}><TaskIcon size={19} /></span><div className="operation-card-title"><small>{t('Chăm sóc vụ mùa')}</small><h3>{t(String(row.taskType))}</h3></div><span className={`pill ${careStatusKind(row.status)}`}>{t(statusLabel(String(row.status)))}</span></div>
      <div className="operation-location"><Sprout size={15} /><strong>{row.plantingLabel}</strong></div>
      <div className="care-date-line"><CalendarDays size={15} /><span>{t('Ngày thực hiện')}:</span><strong>{dateFmt(row.scheduledDate)}</strong>{row.isOverdue && <em>{t('Quá hạn')}</em>}</div>
      {row.completedAt && <div className="care-completed-at"><CircleCheck size={15} />{t('Hoàn tất lúc')} {dateTimeFmt(row.completedAt)}</div>}
      {row.notes && <p className="operation-notes">{row.notes}</p>}
      <div className="operation-card-actions"><div className="row-actions">{!isCompleted && !isSkipped && permission(resource.update) && <Button className="care-complete-button" disabled={busyActionId === row.id} onClick={() => void action(row, 'complete')}><CircleCheck size={16} />{busyActionId === row.id ? t('Đang cập nhật...') : t('Đánh dấu đã chăm sóc xong')}</Button>}<button aria-label={t('Xem chi tiết')} className="row-action" onClick={() => setDetailRow(row)}><Eye size={16} /></button>{canUpdate && <button aria-label={t('Chỉnh sửa')} className="row-action" onClick={() => startEdit(row)}><Pencil size={15} /></button>}{canDelete && <button aria-label={t('Xóa')} className="row-action danger" onClick={() => void remove(row)}><Trash2 size={15} /></button>}</div></div>
    </article>
  })
  return <div className="resource-page">
    <PageHeading eyebrow={t(resource.eyebrow)} title={t(resource.title)} description={t(resource.detail)} action={<div className="heading-actions">{name === 'harvests' && <Button variant="secondary" disabled={exporting} onClick={() => { setExporting(true); void downloadBlob('/reports/harvests/export', 'SmartFarm_ThuHoach.xlsx').catch(e => setError(errorMessage(e))).finally(() => setExporting(false)) }}><FileSpreadsheet size={15} />{exporting ? tr('Đang xuất...', 'Exporting...') : tr('Xuất Excel', 'Export Excel')}</Button>}{canCreate && <AddButton onClick={startCreate}>{t(name === 'sensors' ? 'Cấp thiết bị' : 'Thêm bản ghi')}</AddButton>}</div>} />
    {error && <div className="notice notice-error"><ShieldAlert size={16} />{error}<button onClick={() => setError('')}><X size={15} /></button></div>}
    {stats.length > 0 && <div className="operation-summary-grid">{stats.map(stat => <div className="operation-summary panel" key={stat.label}><span className={`operation-summary-icon ${stat.tone}`}><stat.icon size={18} /></span><div><small>{t(stat.label)}</small><strong>{stat.value}</strong></div></div>)}</div>}
    {loading ? <section className="panel"><Loading /></section> : filtered.length === 0 ? <section className="panel"><Empty title={t(rows.length ? 'Không tìm thấy kết quả' : resource.empty ?? 'Chưa có dữ liệu')} detail={t(rows.length ? 'Thử một từ khóa khác.' : canCreate ? 'Tạo bản ghi đầu tiên để bắt đầu theo dõi.' : 'Khi có dữ liệu, thông tin sẽ hiển thị tại đây.')} /></section> : (name === 'plantings' || name === 'harvests' || name === 'care') ? <>
      <section className="panel table-panel operation-toolbar"><div className="table-toolbar"><div className="record-count"><strong>{filtered.length}</strong><span>{t('bản ghi')}</span></div><label className="table-search"><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Tìm trong danh sách...')} /></label></div></section>
      <div className={`operations-grid operations-${name}`}>{operationCards()}</div>
      <div className="table-footer"><span>{t('Hiển thị')} <b>{filtered.length}</b> {t('trên')} <b>{rows.length}</b> {t('bản ghi')}</span><span className="live-label"><i /> {t('Dữ liệu trực tiếp')}</span></div>
    </> : (name === 'farms' || name === 'fields' || name === 'crops') ? <>
      <section className="panel table-panel operation-toolbar"><div className="table-toolbar"><div className="record-count"><strong>{filtered.length}</strong><span>{t('bản ghi')}</span></div><label className="table-search"><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Tìm trong danh sách...')} /></label></div></section>
      <div className={`operations-grid operations-${name}`}>{operationCards()}</div>
      <div className="table-footer"><span>{t('Hiển thị')} <b>{filtered.length}</b> {t('trên')} <b>{rows.length}</b> {t('bản ghi')}</span><span className="live-label"><i /> {t('Dữ liệu trực tiếp')}</span></div>
    </> : <section className="panel table-panel"><div className="table-toolbar"><div className="record-count"><strong>{rows.length}</strong><span>{t('bản ghi')}</span></div><div className="table-tools"><label className="table-search"><Search size={16} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder={t('Tìm trong danh sách...')} /></label><button className="filter-button"><ChevronDown size={15} />{t('Bộ lọc')}</button></div></div><div className="table-scroll"><table><thead><tr>{resource.columns.map(col => <th key={col.key}>{t(col.label)}</th>)}<th className="actions-head">{t('Thao tác')}</th></tr></thead><tbody>{filtered.map(row => <tr key={row.id ?? JSON.stringify(row)}>{resource.columns.map(col => <td key={col.key}>{col.format ? col.format(row[col.key], row) : row[col.key] ?? '—'}</td>)}<td>{rowActions(row)}</td></tr>)}</tbody></table></div><div className="table-footer"><span>{t('Hiển thị')} <b>{filtered.length}</b> {t('trên')} <b>{rows.length}</b> {t('bản ghi')}</span><span className="live-label"><i /> {t('Dữ liệu trực tiếp')}</span></div></section>}
    {formOpen && <Modal title={`${t(editRow ? 'Cập nhật' : 'Thêm')} ${t(resource.title.toLocaleLowerCase())}`} onClose={() => setFormOpen(false)} footer={<><Button variant="secondary" onClick={() => setFormOpen(false)}>{t('Hủy')}</Button><Button form="resource-form" type="submit" disabled={busy}>{t(busy ? 'Đang lưu...' : 'Lưu thông tin')}</Button></>}><form id="resource-form" onSubmit={save} className="resource-form">{resource.fields.filter(f => !(f.hidden && user?.role !== 'Admin') && !(f.updateOnly && !editRow) && !(f.createOnly && editRow)).map(field => <FieldLabel label={t(field.label)} key={field.key} className={(name === 'farms' && field.key === 'address') || (name === 'fields' && field.key === 'boundaryGeoJson') ? 'farm-location-field' : undefined}>{name === 'farms' && field.key === 'address' ? <FarmLocationPicker value={values.address ?? values.location ?? ''} latitude={values.latitude} longitude={values.longitude} placeId={values.placeId} onChange={location => setValues(current => ({ ...current, ...location, location: location.address }))} required={field.required} /> : name === 'fields' && field.key === 'boundaryGeoJson' ? (() => { const f = lists.farms.find(item => Number(item.id) === Number(values.farmId)); const farmCenter = f?.latitude != null && f?.longitude != null ? { latitude: f.latitude, longitude: f.longitude } : null; return <FieldPolygonPicker value={values.boundaryGeoJson ?? null} farmCenter={farmCenter} onChange={({ boundaryGeoJson, areaHectares }) => setValues(current => ({ ...current, boundaryGeoJson, ...(areaHectares != null ? { area: areaHectares } : {}) }))} /> })() : field.type === 'select' ? <select required={field.required} value={values[field.key] ?? ''} onChange={e => setValues({ ...values, [field.key]: e.target.value })}><option value="">{t('Chọn')} {t(field.label.toLowerCase())}</option>{(field.options ?? sourceRows(field.source, lists)).map(option => <option value={option.value} key={option.value}>{t(option.label)}</option>)}</select> : field.type === 'textarea' ? <textarea required={field.required} value={values[field.key] ?? ''} onChange={e => setValues({ ...values, [field.key]: e.target.value })} rows={3} /> : <input required={field.required} type={field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text'} step={field.key === 'area' || field.key === 'quantityKg' ? '0.01' : undefined} value={values[field.key] ?? ''} onChange={e => setValues({ ...values, [field.key]: e.target.value })} />}</FieldLabel>)}{error && <div className="form-error">{error}</div>}</form></Modal>}
    {detailRow && <Modal title={`${t('Chi tiết')} ${t(resource.title.toLowerCase())}`} onClose={() => setDetailRow(null)}><div className="detail-grid">{resource.columns.map(col => <div key={col.key}><span>{t(col.label)}</span><strong>{col.format ? col.format(detailRow[col.key], detailRow) : String(detailRow[col.key] ?? '—')}</strong></div>)}{detailRow.oldValues && <AuditDiff oldValues={detailRow.oldValues} newValues={detailRow.newValues} />}</div></Modal>}
    {secret && <Modal title="Khóa thiết bị mới" onClose={() => setSecret('')}><div className="secret-notice"><ShieldAlert size={20} /><div><strong>Lưu khóa này ngay bây giờ</strong><p>Khóa chỉ được hiển thị một lần. Hãy lưu vào thiết bị cảm biến an toàn.</p></div></div><div className="secret-key"><code>{secret}</code><button onClick={() => void navigator.clipboard.writeText(secret)}><Clipboard size={16} /> Sao chép</button></div></Modal>}
    {qrModal && <Modal title={tr(`Mã QR truy xuất · SF-H${String(qrModal.id).padStart(5, '0')}`, `Traceability QR · SF-H${String(qrModal.id).padStart(5, '0')}`)} onClose={() => setQrModal(null)} footer={<><Button variant="secondary" onClick={() => void navigator.clipboard.writeText(qrModal.url)}><Clipboard size={14} />{tr('Chép link', 'Copy link')}</Button><a href={qrModal.dataUrl} download={`SmartFarm_QR_SF-H${String(qrModal.id).padStart(5, '0')}.png`} className="button button-secondary"><Download size={14} />{tr('Tải PNG', 'Download PNG')}</a><a href={qrModal.url} target="_blank" rel="noreferrer" className="button button-primary"><ExternalLink size={14} />{tr('Mở trang truy xuất', 'Open passport')}</a></>}><div className="qr-modal-body"><img src={qrModal.dataUrl} alt={qrModal.title} className="qr-modal-img" /><strong>{qrModal.title}</strong><p>{tr('Quét mã QR bằng điện thoại để xem công khai nguồn gốc nông trại, nhật ký chăm sóc và thu hoạch mà không cần đăng nhập.', 'Scan with a phone camera to view public farm origin, care logs, and harvest details without signing in.')}</p><code className="qr-modal-url">{qrModal.url}</code></div></Modal>}
  </div>
}

function initialValues(resource: Resource, userId?: string) { const values: Record<string, any> = {}; for (const f of resource.fields) values[f.key] = f.key === 'ownerId' && userId ? userId : f.type === 'date' ? new Date().toISOString().slice(0, 10) : ''; return values }
function dateInput(value: unknown) { if (!value || typeof value !== 'string') return value ?? ''; return value.slice(0, 10) }
function AuditDiff({ oldValues, newValues }: { oldValues?: string; newValues?: string }) {
  const old = safeJson(oldValues), next = safeJson(newValues)
  const keys = [...new Set([...Object.keys(old), ...Object.keys(next)])].filter(k => old[k] !== next[k])
  if (!keys.length) return <div className="audit-empty"><FileText size={16} />Không có dữ liệu so sánh.</div>
  return <div className="audit-diff"><h4>Chi tiết thay đổi</h4><div className="diff-head"><span>Trường</span><span>Giá trị cũ</span><span>Giá trị mới</span></div>{keys.map(key => <div className="diff-row" key={key}><b>{fieldLabel(key)}</b><span>{display(old[key])}</span><span>{display(next[key])}</span></div>)}</div>
}
function safeJson(value?: string) { try { return value ? JSON.parse(value) : {} } catch { return {} } }
function fieldLabel(key: string) { return ({ Name: 'Tên', Location: 'Địa điểm', Area: 'Diện tích', OwnerId: 'Chủ sở hữu', FieldId: 'Thửa ruộng', CropId: 'Cây trồng', Status: 'Trạng thái', Role: 'Vai trò', Email: 'Email' } as Record<string, string>)[key] ?? key }
function display(value: unknown) { return value == null ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value) }
