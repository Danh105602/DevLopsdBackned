import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Activity, AlertTriangle, ArrowUpRight, Camera, CircleAlert, ClipboardCheck, FilePlus2, Leaf, LoaderCircle, Plus, Search, ShieldCheck, Sprout, Trash2, Upload, X } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, errorMessage } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { Button, Empty, FieldLabel, Loading, Modal, PageHeading } from '../components/Primitives'
import type { Crop, Farm, Field, Planting } from '../types'

type Incident = {
  id: number; plantingId: number; farmId: number; farmName: string; fieldId: number; fieldName: string; cropId: number; cropName: string
  reportedBy?: string; pestName: string; incidentType: string; identificationStatus: string; severity: string; detectedDate: string
  affectedArea?: number; symptoms: string; treatment: string; status: string; resolutionDate?: string; notes: string; createdAt: string
  treatments: Treatment[]; inspections: Inspection[]; attachments: Attachment[]
}
type Treatment = { id: number; treatmentMethod: string; productName: string; activeIngredient: string; dosage: string; treatedArea?: number; treatmentDate: string; performedBy?: string; notes: string }
type Inspection = { id: number; inspectionDate: string; severity: string; affectedArea?: number; symptoms: string; assessment: string; notes: string; inspectedBy?: string }
type Attachment = { id: number; storedFileId: number; fileName: string; contentType: string; category: string; createdAt: string; downloadUrl: string }
type Stats = { total: number; inProgress: number; controlled: number; critical: number; affectedAreaTotal: number; controlledRatePercent: number; averageTreatmentsPerIncident: number; byMonth: { name: string; count: number }[]; byType: { name: string; count: number }[]; bySeverity: { name: string; count: number }[]; byField: { name: string; count: number; affectedArea?: number }[] }
type CatalogItem = { name: string; category: string; crops: string[]; symptoms: string; prevention: string }
type FormValues = { farmId: string; fieldId: string; plantingId: string; pestName: string; incidentType: string; identificationStatus: string; severity: string; detectedDate: string; affectedArea: string; symptoms: string; notes: string; status: string; resolutionDate: string }

const emptyStats: Stats = { total: 0, inProgress: 0, controlled: 0, critical: 0, affectedAreaTotal: 0, controlledRatePercent: 0, averageTreatmentsPerIncident: 0, byMonth: [], byType: [], bySeverity: [], byField: [] }
const today = () => new Date().toISOString().slice(0, 10)
const typeNames: Record<string, string> = { Pest: 'Sâu hại', Disease: 'Bệnh cây', Nutrition: 'Dinh dưỡng', Environment: 'Môi trường', Other: 'Khác', FungalDisease: 'Bệnh do nấm', BacterialDisease: 'Bệnh do vi khuẩn', ViralDisease: 'Bệnh do virus' }
const statusNames: Record<string, string> = { Open: 'Mới phát hiện', Treated: 'Đang xử lý', Resolved: 'Đã kiểm soát' }
const severityNames: Record<string, string> = { Thấp: 'Nhẹ', 'Trung bình': 'Trung bình', Cao: 'Nặng', 'Nghiêm trọng': 'Nghiêm trọng' }
const severityClass: Record<string, string> = { Thấp: 'severity-low', 'Trung bình': 'severity-medium', Cao: 'severity-high', 'Nghiêm trọng': 'severity-critical' }
const assessmentNames: Record<string, string> = { Improving: 'Đang cải thiện', Unchanged: 'Chưa thay đổi', Worsening: 'Xấu đi', Controlled: 'Đã kiểm soát' }
const colors = ['#79a57e', '#d7b55f', '#d98b4e', '#c95d53']
const fmtDate = (value?: string) => value ? new Date(value).toLocaleDateString('vi-VN') : '—'

export function PestIncidentsPage() {
  const { user, can } = useAuth()
  const isAdmin = user?.role === 'Admin'
  const canCreate = isAdmin || can('PestIncident.Create')
  const canUpdate = isAdmin || can('PestIncident.Update')
  const canDelete = isAdmin || can('PestIncident.Delete')
  const [tab, setTab] = useState<'incidents' | 'statistics' | 'library'>('incidents')
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [farms, setFarms] = useState<Farm[]>([])
  const [fields, setFields] = useState<Field[]>([])
  const [crops, setCrops] = useState<Crop[]>([])
  const [plantings, setPlantings] = useState<Planting[]>([])
  const [stats, setStats] = useState<Stats>(emptyStats)
  const [catalog, setCatalog] = useState<CatalogItem[]>([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ farmId: '', fieldId: '', cropId: '', severity: '', status: '', from: '', to: '' })
  const [librarySearch, setLibrarySearch] = useState('')
  const [libraryCategory, setLibraryCategory] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editItem, setEditItem] = useState<Incident | null>(null)
  const [detail, setDetail] = useState<Incident | null>(null)
  const [workflow, setWorkflow] = useState<'treatment' | 'inspection' | ''>('')
  const [formError, setFormError] = useState('')
  const [formBusy, setFormBusy] = useState(false)
  const [values, setValues] = useState<FormValues>({ farmId: '', fieldId: '', plantingId: '', pestName: '', incidentType: 'Pest', identificationStatus: 'Suspected', severity: 'Trung bình', detectedDate: today(), affectedArea: '', symptoms: '', notes: '', status: 'Open', resolutionDate: '' })

  const query = useMemo(() => ({ search: search || undefined, farmId: filters.farmId || undefined, fieldId: filters.fieldId || undefined, cropId: filters.cropId || undefined, severity: filters.severity || undefined, status: filters.status || undefined, from: filters.from || undefined, to: filters.to || undefined }), [search, filters])
  const loadData = useCallback(async () => {
    setBusy(true); setError('')
    try {
      const [incidentResult, statsResult] = await Promise.all([api.get<Incident[]>('/pestIncident', { params: query }), api.get<Stats>('/pestIncident/statistics', { params: query })])
      setIncidents(incidentResult.data); setStats(statsResult.data)
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }, [query])
  useEffect(() => { void loadData() }, [loadData])
  useEffect(() => {
    Promise.allSettled([api.get('/farm'), api.get('/field'), api.get('/crop'), api.get('/planting')]).then(result => {
      const rows = (i: number) => result[i].status === 'fulfilled' ? ((result[i] as PromiseFulfilledResult<{ data: any }>).value.data?.items ?? (result[i] as PromiseFulfilledResult<{ data: any }>).value.data ?? []) : []
      setFarms(rows(0)); setFields(rows(1)); setCrops(rows(2)); setPlantings(rows(3))
    })
  }, [])
  useEffect(() => {
    if (tab !== 'library') return
    api.get<CatalogItem[]>('/pestIncident/library', { params: { search: librarySearch || undefined, category: libraryCategory || undefined } }).then(({ data }) => setCatalog(data)).catch(e => setError(errorMessage(e)))
  }, [tab, librarySearch, libraryCategory])

  const fieldsForFarm = fields.filter(item => !values.farmId || item.farmId === Number(values.farmId))
  const plantingsForField = plantings.filter(item => !values.fieldId || item.fieldId === Number(values.fieldId))
  const filteredFields = fields.filter(item => !filters.farmId || item.farmId === Number(filters.farmId))
  const filteredCrops = crops
  const title = tab === 'incidents' ? 'Sự cố sâu bệnh' : tab === 'statistics' ? 'Thống kê sâu bệnh' : 'Thư viện nhận biết'

  function startCreate() {
    setEditItem(null); setFormError('')
    setValues({ farmId: '', fieldId: '', plantingId: '', pestName: '', incidentType: 'Pest', identificationStatus: 'Suspected', severity: 'Trung bình', detectedDate: today(), affectedArea: '', symptoms: '', notes: '', status: 'Open', resolutionDate: '' })
    setFormOpen(true)
  }
  function startEdit(item: Incident) {
    setEditItem(item); setFormError('')
    setValues({ farmId: String(item.farmId), fieldId: String(item.fieldId), plantingId: String(item.plantingId), pestName: item.pestName, incidentType: item.incidentType, identificationStatus: item.identificationStatus, severity: item.severity, detectedDate: item.detectedDate.slice(0, 10), affectedArea: item.affectedArea == null ? '' : String(item.affectedArea), symptoms: item.symptoms, notes: item.notes, status: item.status, resolutionDate: item.resolutionDate?.slice(0, 10) ?? '' })
    setFormOpen(true)
  }
  function updateValue<K extends keyof FormValues>(key: K, value: FormValues[K]) { setValues(current => ({ ...current, [key]: value })) }
  async function saveIncident(event: FormEvent) {
    event.preventDefault(); setFormBusy(true); setFormError('')
    const payload = { plantingId: Number(values.plantingId), pestName: values.pestName.trim() || 'Chưa xác định', incidentType: values.incidentType, identificationStatus: values.identificationStatus, severity: values.severity, detectedDate: values.detectedDate, affectedArea: values.affectedArea ? Number(values.affectedArea) : null, symptoms: values.symptoms, notes: values.notes, ...(editItem ? { status: values.status, resolutionDate: values.resolutionDate || null, treatment: editItem.treatment } : {}) }
    try {
      if (editItem) await api.put(`/pestIncident/${editItem.id}`, payload)
      else await api.post('/pestIncident', payload)
      setFormOpen(false); await loadData()
      if (editItem) await refreshDetail(editItem.id)
    } catch (e) { setFormError(errorMessage(e)) } finally { setFormBusy(false) }
  }
  async function refreshDetail(id: number) { try { const { data } = await api.get<Incident>(`/pestIncident/${id}`); setDetail(data) } catch (e) { setError(errorMessage(e)) } }
  async function openDetail(item: Incident) { setWorkflow(''); try { const { data } = await api.get<Incident>(`/pestIncident/${item.id}`); setDetail(data) } catch (e) { setError(errorMessage(e)) } }
  async function addTreatment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!detail) return
    const data = new FormData(event.currentTarget); setFormBusy(true); setFormError('')
    const payload: Record<string, unknown> = Object.fromEntries(data.entries())
    if (payload.treatedArea) payload.treatedArea = Number(payload.treatedArea)
    try { await api.post(`/pestIncident/${detail.id}/treatments`, { ...payload, treatmentDate: payload.treatmentDate }); setWorkflow(''); await refreshDetail(detail.id); await loadData() }
    catch (e) { setFormError(errorMessage(e)) } finally { setFormBusy(false) }
  }
  async function addInspection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!detail) return
    const data = new FormData(event.currentTarget); const payload: Record<string, unknown> = Object.fromEntries(data.entries())
    if (payload.affectedArea) payload.affectedArea = Number(payload.affectedArea)
    setFormBusy(true); setFormError('')
    try { await api.post(`/pestIncident/${detail.id}/inspections`, payload); setWorkflow(''); await refreshDetail(detail.id); await loadData() }
    catch (e) { setFormError(errorMessage(e)) } finally { setFormBusy(false) }
  }
  async function uploadPhotos(event: FormEvent<HTMLInputElement>) {
    if (!detail || !event.currentTarget.files?.length) return
    const file = event.currentTarget.files[0]; const category = workflow === 'inspection' ? 'Inspection' : workflow === 'treatment' ? 'Treatment' : 'Detection'
    const form = new FormData(); form.append('file', file); form.append('category', category)
    setFormBusy(true); setFormError('')
    try { await api.post(`/pestIncident/${detail.id}/attachments`, form, { headers: { 'Content-Type': 'multipart/form-data' } }); await refreshDetail(detail.id) }
    catch (e) { setFormError(errorMessage(e)) } finally { setFormBusy(false); event.currentTarget.value = '' }
  }
  async function deleteIncident(item: Incident) {
    if (!window.confirm(`Xóa sự cố “${item.pestName}” và toàn bộ lịch sử liên quan?`)) return
    try { await api.delete(`/pestIncident/${item.id}`); setDetail(null); await loadData() } catch (e) { setError(errorMessage(e)) }
  }

  return <div className="resource-page pest-page">
    <PageHeading eyebrow="SỨC KHỎE CÂY TRỒNG" title={title} description="Ghi nhận vị trí, mức độ, biện pháp xử lý và diễn biến sau xử lý." action={canCreate && tab === 'incidents' && <Button onClick={startCreate}><Plus size={16} />Thêm sự cố</Button>} />
    {error && <div className="notice notice-error"><CircleAlert size={16} />{error}<button onClick={() => setError('')}><X size={15} /></button></div>}
    <div className="pest-tabs"><button className={tab === 'incidents' ? 'active' : ''} onClick={() => setTab('incidents')}><Activity size={15} />Sự cố</button><button className={tab === 'statistics' ? 'active' : ''} onClick={() => setTab('statistics')}><ArrowUpRight size={15} />Thống kê</button><button className={tab === 'library' ? 'active' : ''} onClick={() => setTab('library')}><Leaf size={15} />Thư viện nhận biết</button></div>

    {tab === 'incidents' && <>
      <div className="pest-kpis"><PestKpi icon={CircleAlert} label="Tổng sự cố" value={stats.total} tone="green" /><PestKpi icon={Activity} label="Đang theo dõi" value={stats.inProgress} tone="amber" /><PestKpi icon={ShieldCheck} label="Đã kiểm soát" value={stats.controlled} tone="blue" /><PestKpi icon={AlertTriangle} label="Nghiêm trọng" value={stats.critical} tone="red" /></div>
      <section className="panel pest-table-panel">
        <div className="pest-filter-bar"><label className="pest-search"><Search size={15} /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Tìm sâu bệnh, triệu chứng..." /></label>
          <select value={filters.farmId} onChange={e => setFilters({ ...filters, farmId: e.target.value, fieldId: '', cropId: '' })}><option value="">Tất cả nông trại</option>{farms.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <select value={filters.fieldId} onChange={e => setFilters({ ...filters, fieldId: e.target.value })}><option value="">Tất cả thửa</option>{filteredFields.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <select value={filters.cropId} onChange={e => setFilters({ ...filters, cropId: e.target.value })}><option value="">Tất cả cây trồng</option>{filteredCrops.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <select value={filters.severity} onChange={e => setFilters({ ...filters, severity: e.target.value })}><option value="">Mọi mức độ</option>{['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'].map(x => <option key={x} value={x}>{severityNames[x]}</option>)}</select>
          <select value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })}><option value="">Mọi trạng thái</option>{Object.entries(statusNames).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select>
          <input aria-label="Từ ngày" type="date" value={filters.from} onChange={e => setFilters({ ...filters, from: e.target.value })} /><input aria-label="Đến ngày" type="date" value={filters.to} onChange={e => setFilters({ ...filters, to: e.target.value })} />
          <button className="pest-clear-filter" onClick={() => { setFilters({ farmId: '', fieldId: '', cropId: '', severity: '', status: '', from: '', to: '' }); setSearch('') }}>Xóa lọc</button>
        </div>
        {busy ? <Loading /> : incidents.length === 0 ? <Empty title="Chưa có sự cố phù hợp" detail="Thử thay đổi bộ lọc hoặc tạo một sự cố mới." /> : <div className="table-scroll"><table className="pest-table"><thead><tr><th>Mã</th><th>Nông trại / Thửa</th><th>Cây trồng</th><th>Sâu bệnh / Loại</th><th>Mức độ</th><th>Phát hiện</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{incidents.map(item => <tr key={item.id}>
          <td><span className="pest-id">PD-{String(item.id).padStart(4, '0')}</span></td><td><strong>{item.farmName || `Farm #${item.farmId}`}</strong><small>{item.fieldName || `Thửa #${item.fieldId}`}</small></td><td>{item.cropName || `Crop #${item.cropId}`}</td>
          <td><strong>{item.pestName}</strong><small>{typeNames[item.incidentType] ?? item.incidentType}{item.identificationStatus !== 'Confirmed' && <span className="pest-unconfirmed"> · {item.identificationStatus === 'Unidentified' ? 'Chưa xác định' : 'Nghi ngờ'}</span>}</small></td>
          <td><SeverityBadge value={item.severity} /></td><td>{fmtDate(item.detectedDate)}</td><td><StatusBadge value={item.status} /></td>
          <td><div className="pest-row-actions"><button title="Xem chi tiết" onClick={() => void openDetail(item)}><Search size={15} /></button>{canUpdate && <button title="Sửa" onClick={() => startEdit(item)}><FilePlus2 size={15} /></button>}{canDelete && <button className="danger" title="Xóa" onClick={() => void deleteIncident(item)}><Trash2 size={15} /></button>}</div></td>
        </tr>)}</tbody></table></div>}
      </section>
    </>}

    {tab === 'statistics' && <div className="pest-stat-view"><div className="pest-kpis"><PestKpi icon={CircleAlert} label="Tổng sự cố" value={stats.total} tone="green" /><PestKpi icon={Activity} label="Đang xử lý" value={stats.inProgress} tone="amber" /><PestKpi icon={ShieldCheck} label="Tỷ lệ kiểm soát" value={`${stats.controlledRatePercent}%`} tone="blue" /><PestKpi icon={Sprout} label="Diện tích ảnh hưởng" value={`${stats.affectedAreaTotal} m²`} tone="red" /></div><div className="pest-chart-grid"><section className="panel pest-chart-panel"><h3>Sự cố theo tháng</h3><p>Số sự cố theo ngày phát hiện</p>{stats.byMonth.length ? <ResponsiveContainer width="100%" height={250}><BarChart data={stats.byMonth}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf0eb" /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis allowDecimals={false} tick={{ fontSize: 10 }} /><Tooltip /><Bar dataKey="count" name="Số sự cố" fill="#719776" radius={[5,5,0,0]} /></BarChart></ResponsiveContainer> : <Empty title="Chưa có dữ liệu" />}</section><section className="panel pest-chart-panel"><h3>Cơ cấu mức độ</h3><p>Mức nghiêm trọng được ưu tiên xử lý</p>{stats.bySeverity.length ? <><ResponsiveContainer width="100%" height={205}><PieChart><Pie data={stats.bySeverity} dataKey="count" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={3}>{stats.bySeverity.map((entry, i) => <Cell key={entry.name} fill={colors[['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'].indexOf(entry.name)] ?? colors[i % colors.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer><div className="pest-chart-legend">{stats.bySeverity.map((x, i) => <span key={x.name}><i style={{ background: colors[['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'].indexOf(x.name)] ?? colors[i % colors.length] }} />{severityNames[x.name] ?? x.name}: {x.count}</span>)}</div></> : <Empty title="Chưa có dữ liệu" />}</section></div><section className="panel pest-fields-rank"><h3>Thửa có nhiều sự cố</h3>{stats.byField.slice(0, 8).map((x, i) => <div key={x.name} className="pest-rank-row"><span>{i + 1}</span><strong>{x.name}</strong><small>{x.affectedArea ?? 0} m² bị ảnh hưởng</small><b>{x.count}</b></div>)}</section><p className="pest-safe-note">Thống kê được tính từ dữ liệu của bạn; Farmer chỉ xem các Farm thuộc quyền quản lý.</p></div>}

    {tab === 'library' && <section className="panel pest-library-panel"><div className="pest-library-tools"><label className="pest-search"><Search size={15} /><input value={librarySearch} onChange={e => setLibrarySearch(e.target.value)} placeholder="Tìm tên hoặc cây trồng..." /></label><select value={libraryCategory} onChange={e => setLibraryCategory(e.target.value)}><option value="">Tất cả nhóm</option><option value="Pest">Sâu hại</option><option value="FungalDisease">Bệnh do nấm</option><option value="BacterialDisease">Bệnh do vi khuẩn</option><option value="ViralDisease">Bệnh do virus</option><option value="Nutrition">Dinh dưỡng</option></select></div><p className="pest-library-caution">Dấu hiệu tham khảo, không thay thế chẩn đoán chuyên môn. Xác nhận nguyên nhân trước khi chọn biện pháp xử lý.</p><div className="pest-library-grid">{catalog.map(item => <article key={item.name} className="pest-library-card"><span>{typeNames[item.category] ?? item.category}</span><h3>{item.name}</h3><p><b>Cây thường gặp:</b> {item.crops.join(', ')}</p><p><b>Dấu hiệu:</b> {item.symptoms}</p><p><b>Phòng ngừa:</b> {item.prevention}</p></article>)}</div>{catalog.length === 0 && <Empty title="Không tìm thấy mục phù hợp" />}</section>}

    {formOpen && <Modal title={editItem ? 'Cập nhật sự cố' : 'Ghi nhận sự cố mới'} onClose={() => setFormOpen(false)} footer={<><Button variant="secondary" onClick={() => setFormOpen(false)}>Hủy</Button><Button form="pest-root-form" type="submit" disabled={formBusy}>{formBusy ? 'Đang lưu...' : 'Lưu sự cố'}</Button></>}><form id="pest-root-form" onSubmit={saveIncident} className="resource-form pest-form">
      <FieldLabel label="Nông trại"><select required disabled={!!editItem} value={values.farmId} onChange={e => { updateValue('farmId', e.target.value); updateValue('fieldId', ''); updateValue('plantingId', '') }}><option value="">Chọn nông trại</option>{farms.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></FieldLabel>
      <FieldLabel label="Thửa ruộng"><select required disabled={!!editItem || !values.farmId} value={values.fieldId} onChange={e => { updateValue('fieldId', e.target.value); updateValue('plantingId', '') }}><option value="">Chọn thửa ruộng</option>{fieldsForFarm.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></FieldLabel>
      <FieldLabel label="Vụ trồng"><select required disabled={!!editItem || !values.fieldId} value={values.plantingId} onChange={e => updateValue('plantingId', e.target.value)}><option value="">Chọn vụ trồng</option>{plantingsForField.map(x => <option key={x.id} value={x.id}>{crops.find(c => c.id === x.cropId)?.name ?? `Crop #${x.cropId}`} · Vụ #{x.id}</option>)}</select></FieldLabel>
      {values.plantingId && <div className="pest-form-hint">Cây trồng: <b>{crops.find(c => c.id === plantings.find(p => p.id === Number(values.plantingId))?.cropId)?.name ?? 'Chưa có thông tin'}</b></div>}
      <FieldLabel label="Nhóm sự cố"><select value={values.incidentType} onChange={e => updateValue('incidentType', e.target.value)}><option value="Pest">Sâu hại</option><option value="Disease">Bệnh cây</option><option value="Nutrition">Dinh dưỡng</option><option value="Environment">Môi trường</option><option value="Other">Khác</option></select></FieldLabel>
      <FieldLabel label="Tên sâu bệnh / dấu hiệu"><input maxLength={100} required placeholder="Ghi 'Chưa xác định' nếu chưa rõ nguyên nhân" value={values.pestName} onChange={e => updateValue('pestName', e.target.value)} /></FieldLabel>
      <FieldLabel label="Xác định"><select value={values.identificationStatus} onChange={e => updateValue('identificationStatus', e.target.value)}><option value="Unidentified">Chưa xác định</option><option value="Suspected">Nghi ngờ</option><option value="Confirmed">Đã xác nhận</option></select></FieldLabel>
      <FieldLabel label="Mức độ"><select value={values.severity} onChange={e => updateValue('severity', e.target.value)}>{['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'].map(x => <option key={x} value={x}>{severityNames[x]}</option>)}</select></FieldLabel>
      <FieldLabel label="Ngày phát hiện"><input required type="date" max={today()} value={values.detectedDate} onChange={e => updateValue('detectedDate', e.target.value)} /></FieldLabel>
      <FieldLabel label="Diện tích ảnh hưởng (m²)"><input type="number" min="0" step="0.01" value={values.affectedArea} onChange={e => updateValue('affectedArea', e.target.value)} placeholder="Chưa ước tính" /></FieldLabel>
      <FieldLabel label="Triệu chứng"><textarea maxLength={1000} rows={3} value={values.symptoms} onChange={e => updateValue('symptoms', e.target.value)} placeholder="Mô tả dấu hiệu quan sát được" /></FieldLabel>
      <FieldLabel label="Ghi chú"><textarea maxLength={1000} rows={3} value={values.notes} onChange={e => updateValue('notes', e.target.value)} /></FieldLabel>
      {editItem && <><FieldLabel label="Trạng thái"><select value={values.status} onChange={e => updateValue('status', e.target.value)}>{Object.entries(statusNames).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></FieldLabel>{values.status === 'Resolved' && <FieldLabel label="Ngày kiểm soát"><input type="date" required value={values.resolutionDate} onChange={e => updateValue('resolutionDate', e.target.value)} /></FieldLabel>}</>}
      {editItem && <div className="pest-form-hint">Vị trí và vụ trồng được giữ nguyên để bảo toàn truy vết.</div>}
      {formError && <div className="form-error">{formError}</div>}
    </form></Modal>}

    {detail && <Modal title={`PD-${String(detail.id).padStart(4, '0')} · ${detail.pestName}`} onClose={() => { setDetail(null); setWorkflow(''); setFormError('') }}><div className="pest-detail">
      <div className="pest-detail-summary"><div><small>NÔNG TRẠI</small><strong>{detail.farmName}</strong></div><div><small>THỬA RUỘNG</small><strong>{detail.fieldName}</strong></div><div><small>CÂY TRỒNG</small><strong>{detail.cropName}</strong></div><div><small>BÁO CÁO BỞI</small><strong>{detail.reportedBy ?? '—'}</strong></div></div>
      <div className="pest-detail-tags"><SeverityBadge value={detail.severity} /><StatusBadge value={detail.status} /><span>{typeNames[detail.incidentType] ?? detail.incidentType} · {detail.identificationStatus === 'Confirmed' ? 'Đã xác nhận' : detail.identificationStatus === 'Unidentified' ? 'Chưa xác định' : 'Nghi ngờ'}</span></div>
      <div className="pest-detail-grid"><InfoBox label="Phát hiện" value={fmtDate(detail.detectedDate)} /><InfoBox label="Diện tích ảnh hưởng" value={detail.affectedArea == null ? 'Chưa ước tính' : `${detail.affectedArea} m²`} /><InfoBox label="Đã kiểm soát" value={fmtDate(detail.resolutionDate)} /><InfoBox label="Số lần xử lý" value={String(detail.treatments.length)} /></div>
      {detail.symptoms && <div className="pest-detail-copy"><b>Triệu chứng</b><p>{detail.symptoms}</p></div>}
      <div className="pest-history-head"><h3>Lịch sử diễn biến</h3>{canUpdate && detail.status !== 'Resolved' && <div><Button variant="secondary" onClick={() => { setWorkflow(workflow === 'treatment' ? '' : 'treatment'); setFormError('') }}><Activity size={14} />Thêm xử lý</Button><Button variant="secondary" onClick={() => { setWorkflow(workflow === 'inspection' ? '' : 'inspection'); setFormError('') }}><ClipboardCheck size={14} />Kiểm tra lại</Button></div>}</div>
      {workflow === 'treatment' && <form className="pest-workflow-form" onSubmit={addTreatment}><h4>Ghi nhận lần xử lý</h4><FieldLabel label="Phương pháp"><select name="treatmentMethod" required><option value="Manual">Thủ công</option><option value="Biological">Sinh học</option><option value="Chemical">Hóa học</option><option value="Cultivation">Canh tác</option><option value="Other">Khác</option></select></FieldLabel><FieldLabel label="Ngày thực hiện"><input required name="treatmentDate" type="date" min={detail.detectedDate.slice(0,10)} max={today()} defaultValue={today()} /></FieldLabel><FieldLabel label="Vật tư / chế phẩm"><input name="productName" maxLength={150} placeholder="Không bắt buộc" /></FieldLabel><FieldLabel label="Hoạt chất (nếu có)"><input name="activeIngredient" maxLength={100} /></FieldLabel><FieldLabel label="Liều lượng theo nhãn (nếu áp dụng)"><input name="dosage" maxLength={50} placeholder="Ghi theo nhãn sản phẩm" /></FieldLabel><FieldLabel label="Diện tích đã xử lý (m²)"><input name="treatedArea" type="number" min="0" step="0.01" /></FieldLabel><FieldLabel label="Ghi chú"><textarea name="notes" maxLength={1000} rows={2} /></FieldLabel><div className="pest-form-hint">Hệ thống lưu thông tin bạn nhập, không tự đề xuất liều lượng thuốc.</div><Button disabled={formBusy} type="submit">{formBusy ? 'Đang lưu...' : 'Lưu lần xử lý'}</Button></form>}
      {workflow === 'inspection' && <form className="pest-workflow-form" onSubmit={addInspection}><h4>Đánh giá sau xử lý</h4><FieldLabel label="Ngày kiểm tra"><input name="inspectionDate" type="date" required min={detail.detectedDate.slice(0,10)} max={today()} defaultValue={today()} /></FieldLabel><FieldLabel label="Mức độ hiện tại"><select name="severity" defaultValue={detail.severity}>{['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'].map(x => <option key={x} value={x}>{severityNames[x]}</option>)}</select></FieldLabel><FieldLabel label="Diện tích còn ảnh hưởng (m²)"><input name="affectedArea" type="number" min="0" step="0.01" defaultValue={detail.affectedArea ?? ''} /></FieldLabel><FieldLabel label="Đánh giá"><select name="assessment"><option value="Improving">Đang cải thiện</option><option value="Unchanged">Chưa thay đổi</option><option value="Worsening">Xấu đi</option><option value="Controlled">Đã kiểm soát</option></select></FieldLabel><FieldLabel label="Triệu chứng hiện tại"><textarea name="symptoms" maxLength={1000} rows={2} /></FieldLabel><FieldLabel label="Ghi chú"><textarea name="notes" maxLength={1000} rows={2} /></FieldLabel><Button disabled={formBusy} type="submit">{formBusy ? 'Đang lưu...' : 'Lưu kiểm tra'}</Button></form>}
      {formError && <div className="form-error">{formError}</div>}
      <div className="pest-timeline">{[{ date: detail.detectedDate, heading: 'Phát hiện sự cố', text: `${severityNames[detail.severity] ?? detail.severity}${detail.affectedArea == null ? '' : ` · ${detail.affectedArea} m²`} · ${detail.reportedBy ?? 'Người dùng'}`, key: 'root' }, ...detail.treatments.map(x => ({ date: x.treatmentDate, heading: `Đã xử lý · ${methodName(x.treatmentMethod)}`, text: [x.productName, x.dosage && `Liều: ${x.dosage}`, x.treatedArea != null && `${x.treatedArea} m²`, x.performedBy && `Người làm: ${x.performedBy}`, x.notes].filter(Boolean).join(' · '), key: `t${x.id}` })), ...detail.inspections.map(x => ({ date: x.inspectionDate, heading: `Kiểm tra · ${assessmentNames[x.assessment] ?? x.assessment}`, text: [severityNames[x.severity] ?? x.severity, x.affectedArea != null && `${x.affectedArea} m² còn ảnh hưởng`, x.inspectedBy && `Người kiểm tra: ${x.inspectedBy}`, x.notes].filter(Boolean).join(' · '), key: `i${x.id}` }))].sort((a,b) => a.date.localeCompare(b.date)).map(entry => <div className="pest-timeline-entry" key={entry.key}><i /><div><small>{fmtDate(entry.date)}</small><strong>{entry.heading}</strong><p>{entry.text}</p></div></div>)}</div>
      <div className="pest-photos-head"><h3>Ảnh hiện trường</h3><label className="pest-upload-button"><Upload size={14} />Tải ảnh<input type="file" accept="image/jpeg,image/png,image/webp" onInput={uploadPhotos} disabled={formBusy} /></label></div><p className="pest-form-hint">JPG, PNG hoặc WebP, tối đa 5 MB mỗi ảnh.</p><div className="pest-photo-grid">{detail.attachments.map(photo => <SecureImage key={photo.id} photo={photo} />)}</div>{detail.attachments.length === 0 && <div className="pest-no-photos"><Camera size={16} />Chưa có ảnh đính kèm</div>}
      <div className="pest-detail-actions">{canUpdate && <Button variant="secondary" onClick={() => startEdit(detail)}>Chỉnh sửa thông tin</Button>}{canDelete && <Button variant="danger" onClick={() => void deleteIncident(detail)}><Trash2 size={14} />Xóa sự cố</Button>}</div>
    </div></Modal>}
  </div>
}

function PestKpi({ icon: Icon, label, value, tone }: { icon: typeof Activity; label: string; value: string | number; tone: string }) { return <div className="pest-kpi"><span className={`pest-kpi-icon ${tone}`}><Icon size={17} /></span><div><small>{label}</small><strong>{value}</strong></div></div> }
function SeverityBadge({ value }: { value: string }) { return <span className={`severity-badge ${severityClass[value] ?? 'severity-medium'}`}><i />{severityNames[value] ?? value}</span> }
function StatusBadge({ value }: { value: string }) { return <span className={`pest-status status-${value.toLowerCase()}`}>{statusNames[value] ?? value}</span> }
function InfoBox({ label, value }: { label: string; value: string }) { return <div><small>{label}</small><strong>{value}</strong></div> }
function methodName(value: string) { return ({ Manual: 'Thủ công', Biological: 'Sinh học', Chemical: 'Hóa học', Cultivation: 'Canh tác', Other: 'Khác' } as Record<string,string>)[value] ?? value }

function SecureImage({ photo }: { photo: Attachment }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let objectUrl = ''
    api.get(photo.downloadUrl, { responseType: 'blob' }).then(({ data }) => { objectUrl = URL.createObjectURL(data); setSrc(objectUrl) }).catch(() => setSrc(''))
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [photo.downloadUrl])
  return <figure className="pest-photo">{src ? <img src={src} alt={photo.fileName} /> : <span><LoaderCircle size={20} /></span>}<figcaption>{photo.category === 'Detection' ? 'Phát hiện' : photo.category === 'Treatment' ? 'Xử lý' : 'Kiểm tra'} · {fmtDate(photo.createdAt)}</figcaption></figure>
}
