import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CalendarClock,
  Camera,
  CheckCircle2,
  CircleAlert,
  ClipboardCheck,
  CloudRain,
  Coins,
  Droplets,
  FilePlus2,
  Leaf,
  LoaderCircle,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sprout,
  Thermometer,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api, errorMessage } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { Button, Empty, FieldLabel, Loading, Modal, PageHeading } from '../components/Primitives'
import { FALLBACK_IPM_HANDBOOK, foldVietnamese, normalizeCatalogItem, type CatalogItem } from '../data/ipmHandbook'
import type { Crop, Farm, Field, Planting } from '../types'

type Treatment = {
  id: number
  treatmentMethod: string
  productName: string
  activeIngredient: string
  dosage: string
  treatedArea?: number
  preHarvestIntervalDays?: number | null
  safeHarvestDate?: string | null
  costVnd?: number | null
  treatmentDate: string
  performedBy?: string
  notes: string
  resistanceWarning?: string | null
  followUpTaskCreated?: boolean
  expenseRecorded?: boolean
}

type Inspection = {
  id: number
  inspectionDate: string
  severity: string
  affectedArea?: number
  symptoms: string
  assessment: string
  notes: string
  inspectedBy?: string
}

type Attachment = {
  id: number
  storedFileId: number
  fileName: string
  contentType: string
  category: string
  createdAt: string
  downloadUrl: string
}

type Incident = {
  id: number
  plantingId: number
  farmId: number
  farmName: string
  fieldId: number
  fieldName: string
  cropId: number
  cropName: string
  reportedBy?: string
  pestName: string
  incidentType: string
  identificationStatus: string
  severity: string
  detectedDate: string
  affectedArea?: number
  symptoms: string
  treatment: string
  status: string
  resolutionDate?: string
  notes: string
  createdAt: string
  activePhiUntil?: string | null
  totalTreatmentCostVnd?: number
  resistanceWarning?: string | null
  treatments: Treatment[]
  inspections: Inspection[]
  attachments: Attachment[]
}

type Stats = {
  total: number
  inProgress: number
  controlled: number
  critical: number
  affectedAreaTotal: number
  controlledRatePercent: number
  averageTreatmentsPerIncident: number
  byMonth: { name: string; count: number }[]
  byType: { name: string; count: number }[]
  bySeverity: { name: string; count: number }[]
  byField: { name: string; count: number; affectedArea?: number }[]
}

type RiskForecastItem = {
  plantingId: number
  farmId: number
  farmName: string
  fieldId: number
  fieldName: string
  cropId: number
  cropName: string
  plantingDate: string
  riskScore: number
  riskLevel: 'Low' | 'Medium' | 'High' | 'Critical'
  summary: string
  topThreats: string[]
  actionChecklist: string[]
  temperatureC?: number | null
  airHumidityPercent?: number | null
  soilMoisturePercent?: number | null
  rainProbabilityPercent?: number | null
  activeIncidentCount: number
  activePhiUntil?: string | null
  phiDaysRemaining?: number | null
  dataSources: string[]
}

const QUICK_CROP_FILTERS = ['Lúa', 'Cà chua', 'Ớt', 'Dưa', 'Rau cải', 'Cây ăn quả']

type FormValues = {
  farmId: string
  fieldId: string
  plantingId: string
  pestName: string
  incidentType: string
  identificationStatus: string
  severity: string
  detectedDate: string
  affectedArea: string
  symptoms: string
  notes: string
  status: string
  resolutionDate: string
}

const emptyStats: Stats = {
  total: 0,
  inProgress: 0,
  controlled: 0,
  critical: 0,
  affectedAreaTotal: 0,
  controlledRatePercent: 0,
  averageTreatmentsPerIncident: 0,
  byMonth: [],
  byType: [],
  bySeverity: [],
  byField: [],
}

const QUICK_PEST_PRESETS = [
  { name: 'Sâu ăn lá', type: 'Pest' },
  { name: 'Rầy nâu', type: 'Pest' },
  { name: 'Bọ trĩ', type: 'Pest' },
  { name: 'Nhện đỏ', type: 'Pest' },
  { name: 'Đạo ôn lá', type: 'Disease' },
  { name: 'Phấn trắng', type: 'Disease' },
  { name: 'Thán thư', type: 'Disease' },
  { name: 'Sương mai', type: 'Disease' },
  { name: 'Héo xanh', type: 'Disease' },
  { name: 'Thối rễ', type: 'Disease' },
]

const today = () => new Date().toISOString().slice(0, 10)
const typeNames: Record<string, string> = {
  Pest: 'Sâu hại',
  Disease: 'Bệnh cây',
  Nutrition: 'Dinh dưỡng',
  Environment: 'Môi trường',
  Other: 'Khác',
  FungalDisease: 'Bệnh do nấm',
  BacterialDisease: 'Bệnh do vi khuẩn',
  ViralDisease: 'Bệnh do virus',
}
const statusNames: Record<string, string> = { Open: 'Mới phát hiện', Treated: 'Đang xử lý', Resolved: 'Đã kiểm soát' }
const severityNames: Record<string, string> = { Thấp: 'Nhẹ', 'Trung bình': 'Trung bình', Cao: 'Nặng', 'Nghiêm trọng': 'Nghiêm trọng' }
const severityClass: Record<string, string> = { Thấp: 'severity-low', 'Trung bình': 'severity-medium', Cao: 'severity-high', 'Nghiêm trọng': 'severity-critical' }
const assessmentNames: Record<string, string> = { Improving: 'Đang cải thiện', Unchanged: 'Chưa thay đổi', Worsening: 'Xấu đi', Controlled: 'Đã kiểm soát' }
const riskLabels: Record<string, string> = { Low: 'An toàn', Medium: 'Cần theo dõi', High: 'Nguy cơ cao', Critical: 'Báo động đỏ' }
const colors = ['#79a57e', '#d7b55f', '#d98b4e', '#c95d53']
const fmtDate = (value?: string | null) => (value ? new Date(value).toLocaleDateString('vi-VN') : '—')
const fmtVnd = (value?: number | null) =>
  value != null && value > 0
    ? new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value)
    : '—'

export function PestIncidentsPage() {
  const { user, can } = useAuth()
  const isAdmin = user?.role === 'Admin'
  const canCreate = isAdmin || can('PestIncident.Create')
  const canUpdate = isAdmin || can('PestIncident.Update')
  const canDelete = isAdmin || can('PestIncident.Delete')

  const [tab, setTab] = useState<'forecast' | 'incidents' | 'library' | 'statistics'>('forecast')
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [riskItems, setRiskItems] = useState<RiskForecastItem[]>([])
  const [riskLoading, setRiskLoading] = useState(true)
  const [riskError, setRiskError] = useState('')
  const [farms, setFarms] = useState<Farm[]>([])
  const [fields, setFields] = useState<Field[]>([])
  const [crops, setCrops] = useState<Crop[]>([])
  const [plantings, setPlantings] = useState<Planting[]>([])
  const [stats, setStats] = useState<Stats>(emptyStats)
  const [catalog, setCatalog] = useState<CatalogItem[]>(FALLBACK_IPM_HANDBOOK)
  const [libraryCrop, setLibraryCrop] = useState('')
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')

  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ farmId: '', fieldId: '', cropId: '', severity: '', status: '', from: '', to: '' })
  const [librarySearch, setLibrarySearch] = useState('')
  const [libraryCategory, setLibraryCategory] = useState('')

  const [formOpen, setFormOpen] = useState(false)
  const [editItem, setEditItem] = useState<Incident | null>(null)
  const [createPhoto, setCreatePhoto] = useState<File | null>(null)
  const [detail, setDetail] = useState<Incident | null>(null)
  const [workflow, setWorkflow] = useState<'treatment' | 'inspection' | ''>('')
  const [phiQuickDays, setPhiQuickDays] = useState<string>('7')
  const [formError, setFormError] = useState('')
  const [formBusy, setFormBusy] = useState(false)
  const [values, setValues] = useState<FormValues>({
    farmId: '',
    fieldId: '',
    plantingId: '',
    pestName: '',
    incidentType: 'Pest',
    identificationStatus: 'Suspected',
    severity: 'Trung bình',
    detectedDate: today(),
    affectedArea: '',
    symptoms: '',
    notes: '',
    status: 'Open',
    resolutionDate: '',
  })

  const query = useMemo(
    () => ({
      search: search || undefined,
      farmId: filters.farmId || undefined,
      fieldId: filters.fieldId || undefined,
      cropId: filters.cropId || undefined,
      severity: filters.severity || undefined,
      status: filters.status || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
    }),
    [search, filters],
  )

  const loadData = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      const [incidentResult, statsResult] = await Promise.all([
        api.get<Incident[]>('/pestIncident', { params: query }),
        api.get<Stats>('/pestIncident/statistics', { params: query }),
      ])
      setIncidents(incidentResult.data)
      setStats(statsResult.data)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }, [query])

  const loadRiskForecast = useCallback(async (retry = true) => {
    setRiskLoading(true)
    setRiskError('')
    try {
      const { data } = await api.get<RiskForecastItem[]>('/pestIncident/risk-forecast')
      setRiskItems(Array.isArray(data) ? data : [])
    } catch (e: any) {
      const status = e?.response?.status
      if (retry && (!status || status >= 500)) {
        window.setTimeout(() => void loadRiskForecast(false), 2500)
        return
      }
      setRiskError(errorMessage(e))
      setRiskItems([])
    } finally {
      setRiskLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  useEffect(() => {
    void loadRiskForecast()
  }, [loadRiskForecast])

  useEffect(() => {
    Promise.allSettled([api.get('/farm'), api.get('/field'), api.get('/crop'), api.get('/planting')]).then(result => {
      const rows = (i: number) =>
        result[i].status === 'fulfilled'
          ? ((result[i] as PromiseFulfilledResult<{ data: any }>).value.data?.items ??
            (result[i] as PromiseFulfilledResult<{ data: any }>).value.data ??
            [])
          : []
      setFarms(rows(0))
      setFields(rows(1))
      setCrops(rows(2))
      setPlantings(rows(3))
    })
  }, [])

  useEffect(() => {
    api
      .get<Partial<CatalogItem>[]>('/pestIncident/library')
      .then(({ data }) => {
        if (Array.isArray(data) && data.length > 0 && data.some(x => Array.isArray(x.ipmSteps) && x.ipmSteps.length > 0)) {
          setCatalog(data.map(normalizeCatalogItem))
        }
      })
      .catch(() => {
        // Keep instant offline/fallback IPM handbook when server is cold-starting or offline
      })
  }, [])

  const filteredCatalog = useMemo(() => {
    const term = foldVietnamese(librarySearch)
    const cropTerm = foldVietnamese(libraryCrop)
    return catalog.filter(item => {
      if (libraryCategory && item.category !== libraryCategory) return false
      if (cropTerm && !item.crops.some(c => foldVietnamese(c).includes(cropTerm)) && !item.crops.some(c => foldVietnamese(c).includes('tat ca'))) {
        return false
      }
      if (!term) return true
      return (
        foldVietnamese(item.name).includes(term) ||
        foldVietnamese(item.symptoms).includes(term) ||
        foldVietnamese(item.favorableWeather).includes(term) ||
        item.crops.some(c => foldVietnamese(c).includes(term))
      )
    })
  }, [catalog, librarySearch, libraryCategory, libraryCrop])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 6000)
    return () => window.clearTimeout(timer)
  }, [toast])

  const fieldsForFarm = fields.filter(item => !values.farmId || item.farmId === Number(values.farmId))
  const plantingsForField = plantings.filter(item => !values.fieldId || item.fieldId === Number(values.fieldId))
  const filteredFields = fields.filter(item => !filters.farmId || item.farmId === Number(filters.farmId))

  const highRiskCount = riskItems.filter(r => r.riskLevel === 'High' || r.riskLevel === 'Critical').length
  const activePhiCount = riskItems.filter(r => r.activePhiUntil != null).length

  const title =
    tab === 'forecast'
      ? 'Bảo vệ mùa vụ & Dự báo rủi ro'
      : tab === 'incidents'
        ? 'Nhật ký sự cố sâu bệnh'
        : tab === 'library'
          ? 'Sổ tay phác đồ IPM thực hành'
          : 'Thống kê sâu bệnh mùa vụ'

  function startCreate(preset?: Partial<FormValues>) {
    setEditItem(null)
    setCreatePhoto(null)
    setFormError('')
    const firstActive = plantings.find(p => p.status === 'Growing') ?? plantings[0]
    const defaultField = firstActive ? fields.find(f => f.id === firstActive.fieldId) : undefined
    setValues({
      farmId: preset?.farmId ?? (defaultField ? String(defaultField.farmId) : ''),
      fieldId: preset?.fieldId ?? (firstActive ? String(firstActive.fieldId) : ''),
      plantingId: preset?.plantingId ?? (firstActive ? String(firstActive.id) : ''),
      pestName: preset?.pestName ?? '',
      incidentType: preset?.incidentType ?? 'Pest',
      identificationStatus: 'Suspected',
      severity: preset?.severity ?? 'Trung bình',
      detectedDate: today(),
      affectedArea: '',
      symptoms: preset?.symptoms ?? '',
      notes: '',
      status: 'Open',
      resolutionDate: '',
    })
    setFormOpen(true)
  }

  function startEdit(item: Incident) {
    setEditItem(item)
    setCreatePhoto(null)
    setFormError('')
    setValues({
      farmId: String(item.farmId),
      fieldId: String(item.fieldId),
      plantingId: String(item.plantingId),
      pestName: item.pestName,
      incidentType: item.incidentType,
      identificationStatus: item.identificationStatus,
      severity: item.severity,
      detectedDate: item.detectedDate.slice(0, 10),
      affectedArea: item.affectedArea == null ? '' : String(item.affectedArea),
      symptoms: item.symptoms,
      notes: item.notes,
      status: item.status,
      resolutionDate: item.resolutionDate?.slice(0, 10) ?? '',
    })
    setFormOpen(true)
  }

  function updateValue<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues(current => ({ ...current, [key]: value }))
  }

  async function saveIncident(event: FormEvent) {
    event.preventDefault()
    setFormBusy(true)
    setFormError('')
    const payload = {
      plantingId: Number(values.plantingId),
      pestName: values.pestName.trim() || 'Chưa xác định',
      incidentType: values.incidentType,
      identificationStatus: values.identificationStatus,
      severity: values.severity,
      detectedDate: values.detectedDate,
      affectedArea: values.affectedArea ? Number(values.affectedArea) : null,
      symptoms: values.symptoms,
      notes: values.notes,
      ...(editItem ? { status: values.status, resolutionDate: values.resolutionDate || null, treatment: editItem.treatment } : {}),
    }
    try {
      if (editItem) {
        await api.put(`/pestIncident/${editItem.id}`, payload)
        setFormOpen(false)
        await Promise.all([loadData(), loadRiskForecast(), refreshDetail(editItem.id)])
        setToast('Đã cập nhật thông tin sự cố sâu bệnh.')
      } else {
        const { data: created } = await api.post<Incident>('/pestIncident', payload)
        if (createPhoto && created?.id) {
          const fd = new FormData()
          fd.append('file', createPhoto)
          fd.append('category', 'Detection')
          await api.post(`/pestIncident/${created.id}/attachments`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
        }
        setFormOpen(false)
        setCreatePhoto(null)
        await Promise.all([loadData(), loadRiskForecast()])
        setToast(`Đã ghi nhận sự cố "${created.pestName}".`)
        setTab('incidents')
      }
    } catch (e) {
      setFormError(errorMessage(e))
    } finally {
      setFormBusy(false)
    }
  }

  async function refreshDetail(id: number) {
    try {
      const { data } = await api.get<Incident>(`/pestIncident/${id}`)
      setDetail(data)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function openDetail(item: Incident) {
    setWorkflow('')
    setFormError('')
    try {
      const { data } = await api.get<Incident>(`/pestIncident/${item.id}`)
      setDetail(data)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function addTreatment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    const formData = new FormData(event.currentTarget)
    setFormBusy(true)
    setFormError('')
    const payload: Record<string, unknown> = {
      treatmentMethod: formData.get('treatmentMethod'),
      treatmentDate: formData.get('treatmentDate'),
      productName: formData.get('productName') ?? '',
      activeIngredient: formData.get('activeIngredient') ?? '',
      dosage: formData.get('dosage') ?? '',
      treatedArea: formData.get('treatedArea') ? Number(formData.get('treatedArea')) : null,
      preHarvestIntervalDays: formData.get('preHarvestIntervalDays') !== '' ? Number(formData.get('preHarvestIntervalDays')) : null,
      costVnd: formData.get('costVnd') ? Number(formData.get('costVnd')) : null,
      autoCreateFollowUpTask: formData.get('autoCreateFollowUpTask') === 'on',
      followUpDays: formData.get('followUpDays') ? Number(formData.get('followUpDays')) : 3,
      autoRecordExpense: formData.get('autoRecordExpense') === 'on',
      notes: formData.get('notes') ?? '',
    }
    try {
      const { data: saved } = await api.post<Treatment>(`/pestIncident/${detail.id}/treatments`, payload)
      setWorkflow('')
      await Promise.all([refreshDetail(detail.id), loadData(), loadRiskForecast()])
      const summaryParts = ['Đã lưu lần xử lý']
      if (saved.safeHarvestDate) summaryParts.push(`cách ly PHI đến ${fmtDate(saved.safeHarvestDate)}`)
      if (saved.followUpTaskCreated) summaryParts.push('đã tự tạo lịch nhắc tái kiểm tra')
      if (saved.expenseRecorded) summaryParts.push('đã ghi vào Sổ chi phí')
      setToast(summaryParts.join(' · ') + '.')
    } catch (e) {
      setFormError(errorMessage(e))
    } finally {
      setFormBusy(false)
    }
  }

  async function addInspection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    const data = new FormData(event.currentTarget)
    const payload: Record<string, unknown> = Object.fromEntries(data.entries())
    if (payload.affectedArea) payload.affectedArea = Number(payload.affectedArea)
    setFormBusy(true)
    setFormError('')
    try {
      await api.post(`/pestIncident/${detail.id}/inspections`, payload)
      setWorkflow('')
      await Promise.all([refreshDetail(detail.id), loadData(), loadRiskForecast()])
      setToast('Đã lưu kết quả thăm đồng kiểm tra lại.')
    } catch (e) {
      setFormError(errorMessage(e))
    } finally {
      setFormBusy(false)
    }
  }

  async function uploadPhotos(event: FormEvent<HTMLInputElement>) {
    if (!detail || !event.currentTarget.files?.length) return
    const file = event.currentTarget.files[0]
    const category = workflow === 'inspection' ? 'Inspection' : workflow === 'treatment' ? 'Treatment' : 'Detection'
    const form = new FormData()
    form.append('file', file)
    form.append('category', category)
    setFormBusy(true)
    setFormError('')
    try {
      await api.post(`/pestIncident/${detail.id}/attachments`, form, { headers: { 'Content-Type': 'multipart/form-data' } })
      await refreshDetail(detail.id)
      setToast('Đã lưu ảnh hiện trường.')
    } catch (e) {
      setFormError(errorMessage(e))
    } finally {
      setFormBusy(false)
      event.currentTarget.value = ''
    }
  }

  async function deleteIncident(item: Incident) {
    if (!window.confirm(`Xóa sự cố “${item.pestName}” và toàn bộ lịch sử liên quan?`)) return
    try {
      await api.delete(`/pestIncident/${item.id}`)
      setDetail(null)
      await Promise.all([loadData(), loadRiskForecast()])
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  // Progression trend chart data inside detail modal
  const progressionData = useMemo(() => {
    if (!detail) return []
    const pts: { date: string; area: number; label: string }[] = []
    if (detail.affectedArea != null) {
      pts.push({ date: fmtDate(detail.detectedDate), area: detail.affectedArea, label: 'Phát hiện' })
    }
    for (const insp of detail.inspections) {
      if (insp.affectedArea != null) {
        pts.push({ date: fmtDate(insp.inspectionDate), area: insp.affectedArea, label: assessmentNames[insp.assessment] ?? insp.assessment })
      }
    }
    return pts
  }, [detail])

  return (
    <div className="resource-page pest-page">
      <PageHeading
        eyebrow="BẢO VỆ MÙA VỤ THỰC CHIẾN"
        title={title}
        description="Cảnh báo sớm nguy cơ từ IoT & thời tiết, hướng dẫn xử lý IPM từng bước, kiểm soát an toàn thời gian cách ly thuốc (PHI) và chống kháng thuốc."
        action={
          <div className="heading-actions">
            <Link to="/assistant" className="button button-secondary">
              <Bot size={15} />
              Hỏi AI từ ảnh lá
            </Link>
            {canCreate && (
              <Button onClick={() => startCreate()}>
                <Plus size={16} />
                Báo sự cố nhanh
              </Button>
            )}
          </div>
        }
      />

      {error && (
        <div className="notice notice-error">
          <CircleAlert size={16} />
          {error}
          <button onClick={() => setError('')}>
            <X size={15} />
          </button>
        </div>
      )}

      {toast && (
        <div className="notice notice-success pest-toast">
          <CheckCircle2 size={16} />
          <span>{toast}</span>
          <button onClick={() => setToast('')}>
            <X size={15} />
          </button>
        </div>
      )}

      <div className="pest-tabs">
        <button className={tab === 'forecast' ? 'active' : ''} onClick={() => setTab('forecast')}>
          <ShieldAlert size={15} />
          Việc hôm nay & Rủi ro
          {highRiskCount > 0 && <span className="pest-tab-badge danger">{highRiskCount}</span>}
        </button>
        <button className={tab === 'incidents' ? 'active' : ''} onClick={() => setTab('incidents')}>
          <Activity size={15} />
          Sự cố ({stats.total})
        </button>
        <button className={tab === 'library' ? 'active' : ''} onClick={() => setTab('library')}>
          <Leaf size={15} />
          Sổ tay IPM (12 loại)
        </button>
        <button className={tab === 'statistics' ? 'active' : ''} onClick={() => setTab('statistics')}>
          <ArrowUpRight size={15} />
          Thống kê
        </button>
      </div>

      {/* TAB 1: FARMER ACTION CENTER & EARLY WARNING */}
      {tab === 'forecast' && (
        <div className="pest-forecast-view">
          <div className="pest-kpis">
            <PestKpi icon={Sprout} label="Vụ đang canh tác" value={riskItems.length} tone="green" />
            <PestKpi icon={AlertTriangle} label="Thửa nguy cơ cao" value={highRiskCount} tone="red" />
            <PestKpi icon={CalendarClock} label="Thửa đang cách ly PHI" value={activePhiCount} tone="amber" />
            <PestKpi icon={ShieldCheck} label="Tỷ lệ đã kiểm soát" value={`${stats.controlledRatePercent}%`} tone="blue" />
          </div>

          {riskLoading ? (
            <section className="panel">
              <Loading />
            </section>
          ) : riskError ? (
            <section className="panel">
              <div className="notice notice-error">
                <CircleAlert size={16} />
                <span>Không tải được dự báo rủi ro ({riskError}).</span>
                <Button variant="secondary" onClick={() => void loadRiskForecast(false)}>
                  Thử tải lại
                </Button>
              </div>
            </section>
          ) : riskItems.length === 0 ? (
            <section className="panel">
              <Empty
                title="Chưa có vụ mùa nào đang phát triển"
                detail="Khi có vụ trồng ở trạng thái Đang phát triển, hệ thống sẽ tự động phân tích IoT và thời tiết để dự báo nguy cơ sâu bệnh hàng ngày."
              />
            </section>
          ) : (
            <div className="pest-risk-grid">
              {riskItems.map(item => (
                <article key={item.plantingId} className={`panel pest-risk-card risk-${item.riskLevel.toLowerCase()}`}>
                  <div className="pest-risk-head">
                    <div>
                      <small>
                        {item.farmName} · {item.fieldName}
                      </small>
                      <h3>
                        {item.cropName} <span className="pest-risk-sub">· Vụ #{item.plantingId}</span>
                      </h3>
                    </div>
                    <div className={`pest-risk-score risk-${item.riskLevel.toLowerCase()}`}>
                      <strong>{item.riskScore}</strong>
                      <span>{riskLabels[item.riskLevel] ?? item.riskLevel}</span>
                    </div>
                  </div>

                  <p className="pest-risk-summary">{item.summary}</p>

                  <div className="pest-risk-metrics">
                    {item.temperatureC != null && (
                      <span>
                        <Thermometer size={13} /> {item.temperatureC}°C
                      </span>
                    )}
                    {item.airHumidityPercent != null && (
                      <span>
                        <Droplets size={13} /> {item.airHumidityPercent}% KK
                      </span>
                    )}
                    {item.soilMoisturePercent != null && (
                      <span>
                        <Sprout size={13} /> {item.soilMoisturePercent}% đất
                      </span>
                    )}
                    {item.rainProbabilityPercent != null && (
                      <span>
                        <CloudRain size={13} /> Mưa {item.rainProbabilityPercent}%
                      </span>
                    )}
                    {item.dataSources.map(src => (
                      <em key={src}>{src}</em>
                    ))}
                  </div>

                  {item.activePhiUntil && (
                    <div className="pest-phi-banner">
                      <CalendarClock size={15} />
                      <span>
                        <b>Đang cách ly thuốc BVTV (PHI):</b> không thu hoạch trước ngày <b>{fmtDate(item.activePhiUntil)}</b>
                        {item.phiDaysRemaining != null && item.phiDaysRemaining > 0 ? ` (còn ${item.phiDaysRemaining} ngày)` : ' (hết hạn hôm nay)'}.
                      </span>
                    </div>
                  )}

                  <div className="pest-risk-block">
                    <b>Nguy cơ cần lưu ý</b>
                    <ul>
                      {item.topThreats.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="pest-risk-block checklist">
                    <b>Việc nông dân nên làm hôm nay</b>
                    <ul>
                      {item.actionChecklist.map((step, i) => (
                        <li key={i}>
                          <CheckCircle2 size={14} />
                          <span>{step}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pest-risk-actions">
                    {canCreate && (
                      <Button
                        variant="secondary"
                        onClick={() =>
                          startCreate({
                            farmId: String(item.farmId),
                            fieldId: String(item.fieldId),
                            plantingId: String(item.plantingId),
                          })
                        }
                      >
                        <Plus size={14} />
                        Báo sự cố trên thửa này
                      </Button>
                    )}
                    {item.activeIncidentCount > 0 && (
                      <Button
                        variant="quiet"
                        onClick={() => {
                          setFilters(f => ({ ...f, farmId: String(item.farmId), fieldId: String(item.fieldId) }))
                          setTab('incidents')
                        }}
                      >
                        Xem {item.activeIncidentCount} sự cố đang mở
                      </Button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INCIDENTS LIST */}
      {tab === 'incidents' && (
        <>
          <div className="pest-kpis">
            <PestKpi icon={CircleAlert} label="Tổng sự cố" value={stats.total} tone="green" />
            <PestKpi icon={Activity} label="Đang theo dõi" value={stats.inProgress} tone="amber" />
            <PestKpi icon={ShieldCheck} label="Đã kiểm soát" value={stats.controlled} tone="blue" />
            <PestKpi icon={AlertTriangle} label="Nghiêm trọng" value={stats.critical} tone="red" />
          </div>
          <section className="panel pest-table-panel">
            <div className="pest-filter-bar">
              <label className="pest-search">
                <Search size={15} />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Tìm sâu bệnh, triệu chứng..." />
              </label>
              <select value={filters.farmId} onChange={e => setFilters({ ...filters, farmId: e.target.value, fieldId: '', cropId: '' })}>
                <option value="">Tất cả nông trại</option>
                {farms.map(x => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <select value={filters.fieldId} onChange={e => setFilters({ ...filters, fieldId: e.target.value })}>
                <option value="">Tất cả thửa</option>
                {filteredFields.map(x => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <select value={filters.cropId} onChange={e => setFilters({ ...filters, cropId: e.target.value })}>
                <option value="">Tất cả cây trồng</option>
                {crops.map(x => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <select value={filters.severity} onChange={e => setFilters({ ...filters, severity: e.target.value })}>
                <option value="">Mọi mức độ</option>
                {['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'].map(x => (
                  <option key={x} value={x}>
                    {severityNames[x]}
                  </option>
                ))}
              </select>
              <select value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })}>
                <option value="">Mọi trạng thái</option>
                {Object.entries(statusNames).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
              <input aria-label="Từ ngày" type="date" value={filters.from} onChange={e => setFilters({ ...filters, from: e.target.value })} />
              <input aria-label="Đến ngày" type="date" value={filters.to} onChange={e => setFilters({ ...filters, to: e.target.value })} />
              <button
                className="pest-clear-filter"
                onClick={() => {
                  setFilters({ farmId: '', fieldId: '', cropId: '', severity: '', status: '', from: '', to: '' })
                  setSearch('')
                }}
              >
                Xóa lọc
              </button>
            </div>
            {busy ? (
              <Loading />
            ) : incidents.length === 0 ? (
              <Empty title="Chưa có sự cố phù hợp" detail="Thử thay đổi bộ lọc hoặc bấm 'Báo sự cố nhanh' khi phát hiện dấu hiệu bất thường trên đồng ruộng." />
            ) : (
              <div className="table-scroll">
                <table className="pest-table">
                  <thead>
                    <tr>
                      <th>Mã</th>
                      <th>Nông trại / Thửa</th>
                      <th>Cây trồng</th>
                      <th>Sâu bệnh / Cảnh báo</th>
                      <th>Mức độ</th>
                      <th>Phát hiện</th>
                      <th>Trạng thái</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {incidents.map(item => (
                      <tr key={item.id}>
                        <td>
                          <span className="pest-id">PD-{String(item.id).padStart(4, '0')}</span>
                        </td>
                        <td>
                          <strong>{item.farmName || `Farm #${item.farmId}`}</strong>
                          <small>{item.fieldName || `Thửa #${item.fieldId}`}</small>
                        </td>
                        <td>{item.cropName || `Crop #${item.cropId}`}</td>
                        <td>
                          <strong>{item.pestName}</strong>
                          <small>
                            {typeNames[item.incidentType] ?? item.incidentType}
                            {item.identificationStatus !== 'Confirmed' && (
                              <span className="pest-unconfirmed"> · {item.identificationStatus === 'Unidentified' ? 'Chưa xác định' : 'Nghi ngờ'}</span>
                            )}
                          </small>
                          <div className="pest-row-pills">
                            {item.activePhiUntil && (
                              <span className="pest-mini-pill phi" title="Đang trong thời gian cách ly thuốc">
                                <CalendarClock size={11} /> PHI đến {fmtDate(item.activePhiUntil)}
                              </span>
                            )}
                            {item.resistanceWarning && (
                              <span className="pest-mini-pill warn" title={item.resistanceWarning}>
                                <AlertTriangle size={11} /> Cảnh báo kháng thuốc
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <SeverityBadge value={item.severity} />
                        </td>
                        <td>{fmtDate(item.detectedDate)}</td>
                        <td>
                          <StatusBadge value={item.status} />
                        </td>
                        <td>
                          <div className="pest-row-actions">
                            <button title="Xem chi tiết & xử lý" onClick={() => void openDetail(item)}>
                              <Search size={15} />
                            </button>
                            {canUpdate && (
                              <button title="Sửa" onClick={() => startEdit(item)}>
                                <FilePlus2 size={15} />
                              </button>
                            )}
                            {canDelete && (
                              <button className="danger" title="Xóa" onClick={() => void deleteIncident(item)}>
                                <Trash2 size={15} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {/* TAB 3: ACTIONABLE IPM HANDBOOK */}
      {tab === 'library' && (
        <section className="panel pest-library-panel">
          <div className="pest-library-tools">
            <label className="pest-search">
              <Search size={15} />
              <input
                value={librarySearch}
                onChange={e => setLibrarySearch(e.target.value)}
                placeholder="Tìm có dấu hoặc không dấu (VD: dao on, ray nau, bo tri, ca chua...)"
              />
            </label>
            <select value={libraryCategory} onChange={e => setLibraryCategory(e.target.value)}>
              <option value="">Tất cả nhóm dịch hại</option>
              <option value="Pest">Sâu hại</option>
              <option value="FungalDisease">Bệnh do nấm</option>
              <option value="BacterialDisease">Bệnh do vi khuẩn</option>
              <option value="ViralDisease">Bệnh do virus</option>
              <option value="Nutrition">Dinh dưỡng / Stress</option>
            </select>
          </div>
          <div className="ipm-crop-chips">
            <button type="button" className={libraryCrop === '' ? 'active' : ''} onClick={() => setLibraryCrop('')}>
              Tất cả cây ({catalog.length})
            </button>
            {QUICK_CROP_FILTERS.map(crop => (
              <button
                type="button"
                key={crop}
                className={libraryCrop === crop ? 'active' : ''}
                onClick={() => setLibraryCrop(current => (current === crop ? '' : crop))}
              >
                {crop}
              </button>
            ))}
          </div>
          <p className="pest-library-caution">
            Phác đồ IPM ưu tiên: <b>Canh tác → Cơ học → Sinh học → Hóa học an toàn</b>. Có thể tick đánh dấu từng bước khi thực hành ngoài ruộng (dùng được cả khi mạng yếu).
          </p>
          <div className="pest-library-grid ipm-grid">
            {filteredCatalog.map(item => (
              <article key={item.name} className="pest-library-card ipm-card">
                <div className="ipm-card-head">
                  <span>{typeNames[item.category] ?? item.category}</span>
                  {item.typicalPhiDays > 0 && <em className="ipm-phi-tag">PHI tham khảo: {item.typicalPhiDays} ngày</em>}
                </div>
                <h3>{item.name}</h3>
                <p>
                  <b>Cây thường gặp:</b> {(item.crops ?? []).join(', ') || 'Nhiều loại cây'}
                </p>
                {item.favorableWeather && (
                  <p>
                    <b>Thời tiết dễ bùng phát:</b> {item.favorableWeather}
                  </p>
                )}
                <p>
                  <b>Dấu hiệu nhận biết:</b> {item.symptoms}
                </p>
                {item.economicThreshold && (
                  <p>
                    <b>Khi nào cần xử lý:</b> {item.economicThreshold}
                  </p>
                )}
                <div className="ipm-steps">
                  <b>Checklist thực hành IPM từng bước:</b>
                  <ul className="ipm-step-checklist">
                    {(item.ipmSteps ?? []).map((step, i) => {
                      const stepKey = `${item.name}::${i}`
                      const done = Boolean(checkedSteps[stepKey])
                      return (
                        <li key={stepKey} className={done ? 'done' : ''}>
                          <label>
                            <input
                              type="checkbox"
                              checked={done}
                              onChange={() => setCheckedSteps(prev => ({ ...prev, [stepKey]: !prev[stepKey] }))}
                            />
                            <span>{step}</span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                </div>
                <div className="ipm-card-footer">
                  {canCreate && (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        startCreate({
                          pestName: item.name,
                          incidentType: item.incidentType || 'Disease',
                          symptoms: item.symptoms,
                        })
                      }
                    >
                      <Plus size={14} />
                      Ghi nhận sự cố này ngay
                    </Button>
                  )}
                  <Link to="/assistant" className="button button-quiet">
                    <Bot size={14} />
                    Hỏi AI
                  </Link>
                </div>
              </article>
            ))}
          </div>
          {filteredCatalog.length === 0 && (
            <Empty
              title="Không tìm thấy phác đồ phù hợp"
              detail="Thử xóa bộ lọc cây trồng hoặc gõ tên không dấu như 'dao on', 'ray nau', 'bo tri'."
            />
          )}
        </section>
      )}

      {/* TAB 4: STATISTICS */}
      {tab === 'statistics' && (
        <div className="pest-stat-view">
          <div className="pest-kpis">
            <PestKpi icon={CircleAlert} label="Tổng sự cố" value={stats.total} tone="green" />
            <PestKpi icon={Activity} label="Đang xử lý" value={stats.inProgress} tone="amber" />
            <PestKpi icon={ShieldCheck} label="Tỷ lệ kiểm soát" value={`${stats.controlledRatePercent}%`} tone="blue" />
            <PestKpi icon={Sprout} label="Diện tích ảnh hưởng" value={`${stats.affectedAreaTotal} m²`} tone="red" />
          </div>
          <div className="pest-chart-grid">
            <section className="panel pest-chart-panel">
              <h3>Sự cố theo tháng</h3>
              <p>Số sự cố theo ngày phát hiện</p>
              {stats.byMonth.length ? (
                <ResponsiveContainer width="100%" height={250}>
                  <BarChart data={stats.byMonth}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf0eb" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Số sự cố" fill="#719776" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Empty title="Chưa có dữ liệu" />
              )}
            </section>
            <section className="panel pest-chart-panel">
              <h3>Cơ cấu mức độ</h3>
              <p>Mức nghiêm trọng được ưu tiên xử lý</p>
              {stats.bySeverity.length ? (
                <>
                  <ResponsiveContainer width="100%" height={205}>
                    <PieChart>
                      <Pie data={stats.bySeverity} dataKey="count" nameKey="name" innerRadius={52} outerRadius={82} paddingAngle={3}>
                        {stats.bySeverity.map((entry, i) => (
                          <Cell key={entry.name} fill={colors[['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'].indexOf(entry.name)] ?? colors[i % colors.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pest-chart-legend">
                    {stats.bySeverity.map((x, i) => (
                      <span key={x.name}>
                        <i style={{ background: colors[['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'].indexOf(x.name)] ?? colors[i % colors.length] }} />
                        {severityNames[x.name] ?? x.name}: {x.count}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <Empty title="Chưa có dữ liệu" />
              )}
            </section>
          </div>
          <section className="panel pest-fields-rank">
            <h3>Thửa có nhiều sự cố</h3>
            {stats.byField.slice(0, 8).map((x, i) => (
              <div key={x.name} className="pest-rank-row">
                <span>{i + 1}</span>
                <strong>{x.name}</strong>
                <small>{x.affectedArea ?? 0} m² bị ảnh hưởng</small>
                <b>{x.count}</b>
              </div>
            ))}
          </section>
        </div>
      )}

      {/* CREATE / EDIT MODAL (QUICK-TAP FIELD SCOUTING) */}
      {formOpen && (
        <Modal
          title={editItem ? 'Cập nhật sự cố' : 'Báo sự cố sâu bệnh nhanh'}
          onClose={() => setFormOpen(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setFormOpen(false)}>
                Hủy
              </Button>
              <Button form="pest-root-form" type="submit" disabled={formBusy}>
                {formBusy ? 'Đang lưu...' : 'Lưu sự cố'}
              </Button>
            </>
          }
        >
          <form id="pest-root-form" onSubmit={saveIncident} className="resource-form pest-form">
            {!editItem && (
              <div className="pest-quick-presets">
                <small>Chọn nhanh sâu bệnh phổ biến (1 chạm):</small>
                <div className="pest-preset-chips">
                  {QUICK_PEST_PRESETS.map(p => (
                    <button
                      type="button"
                      key={p.name}
                      className={values.pestName === p.name ? 'active' : ''}
                      onClick={() => setValues(curr => ({ ...curr, pestName: p.name, incidentType: p.type }))}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <FieldLabel label="Nông trại">
              <select
                required
                disabled={!!editItem}
                value={values.farmId}
                onChange={e => {
                  updateValue('farmId', e.target.value)
                  updateValue('fieldId', '')
                  updateValue('plantingId', '')
                }}
              >
                <option value="">Chọn nông trại</option>
                {farms.map(x => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Thửa ruộng">
              <select
                required
                disabled={!!editItem || !values.farmId}
                value={values.fieldId}
                onChange={e => {
                  updateValue('fieldId', e.target.value)
                  updateValue('plantingId', '')
                }}
              >
                <option value="">Chọn thửa ruộng</option>
                {fieldsForFarm.map(x => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Vụ trồng">
              <select required disabled={!!editItem || !values.fieldId} value={values.plantingId} onChange={e => updateValue('plantingId', e.target.value)}>
                <option value="">Chọn vụ trồng</option>
                {plantingsForField.map(x => (
                  <option key={x.id} value={x.id}>
                    {crops.find(c => c.id === x.cropId)?.name ?? `Crop #${x.cropId}`} · Vụ #{x.id}
                  </option>
                ))}
              </select>
            </FieldLabel>

            <FieldLabel label="Mức độ ảnh hưởng">
              <div className="pest-severity-picker">
                {(['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'] as const).map(level => (
                  <button
                    type="button"
                    key={level}
                    className={`sev-btn ${severityClass[level]} ${values.severity === level ? 'active' : ''}`}
                    onClick={() => updateValue('severity', level)}
                  >
                    <i />
                    {severityNames[level]}
                  </button>
                ))}
              </div>
            </FieldLabel>

            <div className="form-two">
              <FieldLabel label="Tên sâu bệnh / dấu hiệu">
                <input
                  maxLength={100}
                  required
                  placeholder="VD: Rầy nâu, Đạo ôn hoặc 'Chưa xác định'"
                  value={values.pestName}
                  onChange={e => updateValue('pestName', e.target.value)}
                />
              </FieldLabel>
              <FieldLabel label="Nhóm sự cố">
                <select value={values.incidentType} onChange={e => updateValue('incidentType', e.target.value)}>
                  <option value="Pest">Sâu hại</option>
                  <option value="Disease">Bệnh cây</option>
                  <option value="Nutrition">Dinh dưỡng</option>
                  <option value="Environment">Môi trường</option>
                  <option value="Other">Khác</option>
                </select>
              </FieldLabel>
            </div>

            <div className="form-two">
              <FieldLabel label="Ngày phát hiện">
                <input required type="date" max={today()} value={values.detectedDate} onChange={e => updateValue('detectedDate', e.target.value)} />
              </FieldLabel>
              <FieldLabel label="Diện tích ảnh hưởng (m²)">
                <input type="number" min="0" step="0.01" value={values.affectedArea} onChange={e => updateValue('affectedArea', e.target.value)} placeholder="VD: 150" />
              </FieldLabel>
            </div>

            <FieldLabel label="Triệu chứng nhìn thấy">
              <textarea maxLength={1000} rows={2} value={values.symptoms} onChange={e => updateValue('symptoms', e.target.value)} placeholder="VD: Lá vàng chóp, có đốm nâu hoặc sâu non ở mặt dưới lá..." />
            </FieldLabel>

            {!editItem && (
              <FieldLabel label="Chụp / chọn ảnh hiện trường ngay (không bắt buộc)">
                <label className="pest-camera-drop">
                  <Camera size={16} />
                  <span>{createPhoto ? `Đã chọn: ${createPhoto.name}` : 'Chụp ảnh bằng camera điện thoại hoặc chọn ảnh (JPG/PNG/WebP)'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    onChange={e => setCreatePhoto(e.target.files?.[0] ?? null)}
                  />
                </label>
              </FieldLabel>
            )}

            <FieldLabel label="Ghi chú thêm">
              <textarea maxLength={1000} rows={2} value={values.notes} onChange={e => updateValue('notes', e.target.value)} />
            </FieldLabel>

            {editItem && (
              <>
                <FieldLabel label="Trạng thái">
                  <select value={values.status} onChange={e => updateValue('status', e.target.value)}>
                    {Object.entries(statusNames).map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                </FieldLabel>
                {values.status === 'Resolved' && (
                  <FieldLabel label="Ngày kiểm soát">
                    <input type="date" required value={values.resolutionDate} onChange={e => updateValue('resolutionDate', e.target.value)} />
                  </FieldLabel>
                )}
              </>
            )}
            {formError && <div className="form-error">{formError}</div>}
          </form>
        </Modal>
      )}

      {/* DETAIL MODAL WITH PHI BANNER, RESISTANCE WARNING, PROGRESSION CHART & SMART TREATMENT */}
      {detail && (
        <Modal
          title={`PD-${String(detail.id).padStart(4, '0')} · ${detail.pestName}`}
          onClose={() => {
            setDetail(null)
            setWorkflow('')
            setFormError('')
          }}
        >
          <div className="pest-detail">
            <div className="pest-detail-summary">
              <div>
                <small>NÔNG TRẠI</small>
                <strong>{detail.farmName}</strong>
              </div>
              <div>
                <small>THỬA RUỘNG</small>
                <strong>{detail.fieldName}</strong>
              </div>
              <div>
                <small>CÂY TRỒNG</small>
                <strong>{detail.cropName}</strong>
              </div>
              <div>
                <small>CHI PHÍ XỬ LÝ</small>
                <strong>{fmtVnd(detail.totalTreatmentCostVnd)}</strong>
              </div>
            </div>

            {detail.activePhiUntil && (
              <div className="pest-phi-banner">
                <CalendarClock size={16} />
                <span>
                  <b>Đang trong thời gian cách ly thuốc BVTV (PHI):</b> chỉ được thu hoạch từ ngày <b>{fmtDate(detail.activePhiUntil)}</b> trở đi để đảm bảo an toàn thực phẩm.
                </span>
              </div>
            )}

            {detail.resistanceWarning && (
              <div className="pest-resistance-banner">
                <AlertTriangle size={16} />
                <span>{detail.resistanceWarning}</span>
              </div>
            )}

            <div className="pest-detail-tags">
              <SeverityBadge value={detail.severity} />
              <StatusBadge value={detail.status} />
              <span>
                {typeNames[detail.incidentType] ?? detail.incidentType} ·{' '}
                {detail.identificationStatus === 'Confirmed' ? 'Đã xác nhận' : detail.identificationStatus === 'Unidentified' ? 'Chưa xác định' : 'Nghi ngờ'}
              </span>
            </div>

            <div className="pest-detail-grid">
              <InfoBox label="Phát hiện" value={fmtDate(detail.detectedDate)} />
              <InfoBox label="Diện tích ảnh hưởng" value={detail.affectedArea == null ? 'Chưa ước tính' : `${detail.affectedArea} m²`} />
              <InfoBox label="Đã kiểm soát" value={fmtDate(detail.resolutionDate)} />
              <InfoBox label="Số lần xử lý" value={String(detail.treatments.length)} />
            </div>

            {detail.symptoms && (
              <div className="pest-detail-copy">
                <b>Triệu chứng</b>
                <p>{detail.symptoms}</p>
              </div>
            )}

            {progressionData.length >= 2 && (
              <div className="pest-progression-box">
                <b>Diễn biến diện tích bị hại (m²) qua các lần kiểm tra</b>
                <ResponsiveContainer width="100%" height={150}>
                  <AreaChart data={progressionData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#edf0eb" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Area type="monotone" dataKey="area" name="Diện tích bị hại (m²)" stroke="#d97706" fill="rgba(217, 119, 6, 0.18)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}

            <div className="pest-history-head">
              <h3>Nhật ký xử lý & tái kiểm tra</h3>
              {canUpdate && detail.status !== 'Resolved' && (
                <div className="heading-actions">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setWorkflow(workflow === 'treatment' ? '' : 'treatment')
                      setFormError('')
                    }}
                  >
                    <Activity size={14} />
                    Thêm xử lý
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setWorkflow(workflow === 'inspection' ? '' : 'inspection')
                      setFormError('')
                    }}
                  >
                    <ClipboardCheck size={14} />
                    Thăm đồng lại
                  </Button>
                </div>
              )}
            </div>

            {workflow === 'treatment' && (
              <form className="pest-workflow-form" onSubmit={addTreatment}>
                <h4>Ghi nhận lần xử lý (tự động tính PHI & lịch nhắc)</h4>
                <div className="form-two">
                  <FieldLabel label="Phương pháp">
                    <select name="treatmentMethod" required>
                      <option value="Biological">Sinh học (ưu tiên)</option>
                      <option value="Manual">Thủ công / Cơ học</option>
                      <option value="Cultivation">Canh tác</option>
                      <option value="Chemical">Hóa học</option>
                      <option value="Other">Khác</option>
                    </select>
                  </FieldLabel>
                  <FieldLabel label="Ngày thực hiện">
                    <input required name="treatmentDate" type="date" min={detail.detectedDate.slice(0, 10)} max={today()} defaultValue={today()} />
                  </FieldLabel>
                </div>
                <div className="form-two">
                  <FieldLabel label="Vật tư / chế phẩm">
                    <input name="productName" maxLength={150} placeholder="VD: Nấm đối kháng Trichoderma, Bt..." />
                  </FieldLabel>
                  <FieldLabel label="Hoạt chất (để cảnh báo kháng thuốc)">
                    <input name="activeIngredient" maxLength={100} placeholder="VD: Azoxystrobin, Abamectin..." />
                  </FieldLabel>
                </div>
                <div className="form-two">
                  <FieldLabel label="Liều lượng theo nhãn">
                    <input name="dosage" maxLength={50} placeholder="VD: 20ml / bình 16L" />
                  </FieldLabel>
                  <FieldLabel label="Diện tích đã xử lý (m²)">
                    <input name="treatedArea" type="number" min="0" step="0.01" defaultValue={detail.affectedArea ?? ''} />
                  </FieldLabel>
                </div>
                <div className="form-two">
                  <FieldLabel label="Thời gian cách ly PHI (ngày)">
                    <div className="pest-phi-input-group">
                      <input name="preHarvestIntervalDays" type="number" min="0" max="90" value={phiQuickDays} onChange={e => setPhiQuickDays(e.target.value)} />
                      <div className="pest-phi-chips">
                        {['0', '7', '10', '14'].map(d => (
                          <button type="button" key={d} className={phiQuickDays === d ? 'active' : ''} onClick={() => setPhiQuickDays(d)}>
                            {d === '0' ? '0đ' : `${d} ngày`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </FieldLabel>
                  <FieldLabel label="Chi phí thuốc & công (VNĐ)">
                    <input name="costVnd" type="number" min="0" step="1000" placeholder="VD: 250000" />
                  </FieldLabel>
                </div>
                <div className="pest-auto-checks">
                  <label>
                    <input type="checkbox" name="autoCreateFollowUpTask" defaultChecked />
                    <span>Tự động tạo lịch nhắc thăm đồng kiểm tra lại sau</span>
                    <input name="followUpDays" type="number" min="1" max="30" defaultValue="3" className="pest-mini-days" />
                    <span>ngày</span>
                  </label>
                  <label>
                    <input type="checkbox" name="autoRecordExpense" defaultChecked />
                    <span>
                      <Coins size={13} /> Tự động ghi chi phí vào Sổ Tài chính nông trại
                    </span>
                  </label>
                </div>
                <FieldLabel label="Ghi chú">
                  <textarea name="notes" maxLength={1000} rows={2} />
                </FieldLabel>
                <Button disabled={formBusy} type="submit">
                  {formBusy ? 'Đang lưu...' : 'Lưu lần xử lý'}
                </Button>
              </form>
            )}

            {workflow === 'inspection' && (
              <form className="pest-workflow-form" onSubmit={addInspection}>
                <h4>Đánh giá sau xử lý (thăm đồng lại)</h4>
                <div className="form-two">
                  <FieldLabel label="Ngày kiểm tra">
                    <input name="inspectionDate" type="date" required min={detail.detectedDate.slice(0, 10)} max={today()} defaultValue={today()} />
                  </FieldLabel>
                  <FieldLabel label="Mức độ hiện tại">
                    <select name="severity" defaultValue={detail.severity}>
                      {['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'].map(x => (
                        <option key={x} value={x}>
                          {severityNames[x]}
                        </option>
                      ))}
                    </select>
                  </FieldLabel>
                </div>
                <div className="form-two">
                  <FieldLabel label="Diện tích còn ảnh hưởng (m²)">
                    <input name="affectedArea" type="number" min="0" step="0.01" defaultValue={detail.affectedArea ?? ''} />
                  </FieldLabel>
                  <FieldLabel label="Kết luận diễn biến">
                    <select name="assessment">
                      <option value="Improving">Đang cải thiện (giảm dần)</option>
                      <option value="Controlled">Đã kiểm soát hoàn toàn (đóng sự cố)</option>
                      <option value="Unchanged">Chưa thay đổi</option>
                      <option value="Worsening">Xấu đi / lan rộng</option>
                    </select>
                  </FieldLabel>
                </div>
                <FieldLabel label="Triệu chứng hiện tại">
                  <textarea name="symptoms" maxLength={1000} rows={2} />
                </FieldLabel>
                <FieldLabel label="Ghi chú">
                  <textarea name="notes" maxLength={1000} rows={2} />
                </FieldLabel>
                <Button disabled={formBusy} type="submit">
                  {formBusy ? 'Đang lưu...' : 'Lưu kết quả kiểm tra'}
                </Button>
              </form>
            )}

            {formError && <div className="form-error">{formError}</div>}

            <div className="pest-timeline">
              {[
                {
                  date: detail.detectedDate,
                  heading: 'Phát hiện sự cố',
                  text: `${severityNames[detail.severity] ?? detail.severity}${detail.affectedArea == null ? '' : ` · ${detail.affectedArea} m²`} · ${detail.reportedBy ?? 'Người dùng'}`,
                  key: 'root',
                },
                ...detail.treatments.map(x => ({
                  date: x.treatmentDate,
                  heading: `Đã xử lý · ${methodName(x.treatmentMethod)}`,
                  text: [
                    x.productName,
                    x.activeIngredient && `Hoạt chất: ${x.activeIngredient}`,
                    x.dosage && `Liều: ${x.dosage}`,
                    x.treatedArea != null && `${x.treatedArea} m²`,
                    x.preHarvestIntervalDays ? `Cách ly PHI ${x.preHarvestIntervalDays} ngày (an toàn từ ${fmtDate(x.safeHarvestDate)})` : null,
                    x.costVnd ? `Chi phí: ${fmtVnd(x.costVnd)}` : null,
                    x.notes,
                  ]
                    .filter(Boolean)
                    .join(' · '),
                  key: `t${x.id}`,
                })),
                ...detail.inspections.map(x => ({
                  date: x.inspectionDate,
                  heading: `Thăm đồng lại · ${assessmentNames[x.assessment] ?? x.assessment}`,
                  text: [severityNames[x.severity] ?? x.severity, x.affectedArea != null && `${x.affectedArea} m² còn ảnh hưởng`, x.inspectedBy && `Người kiểm tra: ${x.inspectedBy}`, x.notes]
                    .filter(Boolean)
                    .join(' · '),
                  key: `i${x.id}`,
                })),
              ]
                .sort((a, b) => a.date.localeCompare(b.date))
                .map(entry => (
                  <div className="pest-timeline-entry" key={entry.key}>
                    <i />
                    <div>
                      <small>{fmtDate(entry.date)}</small>
                      <strong>{entry.heading}</strong>
                      <p>{entry.text}</p>
                    </div>
                  </div>
                ))}
            </div>

            <div className="pest-photos-head">
              <h3>Ảnh hiện trường (Trước & Sau xử lý)</h3>
              <label className="pest-upload-button">
                <Upload size={14} />
                Chụp / Tải ảnh
                <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onInput={uploadPhotos} disabled={formBusy} />
              </label>
            </div>
            <div className="pest-photo-grid">
              {detail.attachments.map(photo => (
                <SecureImage key={photo.id} photo={photo} />
              ))}
            </div>
            {detail.attachments.length === 0 && (
              <div className="pest-no-photos">
                <Camera size={16} />
                Chưa có ảnh đính kèm
              </div>
            )}

            <div className="pest-detail-actions">
              <Link to="/assistant" className="button button-secondary">
                <Bot size={14} />
                Hỏi Trợ lý AI
              </Link>
              {canUpdate && (
                <Button variant="secondary" onClick={() => startEdit(detail)}>
                  Chỉnh sửa thông tin
                </Button>
              )}
              {canDelete && (
                <Button variant="danger" onClick={() => void deleteIncident(detail)}>
                  <Trash2 size={14} />
                  Xóa sự cố
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

function PestKpi({ icon: Icon, label, value, tone }: { icon: typeof Activity; label: string; value: string | number; tone: string }) {
  return (
    <div className="pest-kpi">
      <span className={`pest-kpi-icon ${tone}`}>
        <Icon size={17} />
      </span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </div>
  )
}
function SeverityBadge({ value }: { value: string }) {
  return (
    <span className={`severity-badge ${severityClass[value] ?? 'severity-medium'}`}>
      <i />
      {severityNames[value] ?? value}
    </span>
  )
}
function StatusBadge({ value }: { value: string }) {
  return <span className={`pest-status status-${value.toLowerCase()}`}>{statusNames[value] ?? value}</span>
}
function InfoBox({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  )
}
function methodName(value: string) {
  return ({ Manual: 'Thủ công', Biological: 'Sinh học', Chemical: 'Hóa học', Cultivation: 'Canh tác', Other: 'Khác' } as Record<string, string>)[value] ?? value
}

function SecureImage({ photo }: { photo: Attachment }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let objectUrl = ''
    api
      .get(photo.downloadUrl, { responseType: 'blob' })
      .then(({ data }) => {
        objectUrl = URL.createObjectURL(data)
        setSrc(objectUrl)
      })
      .catch(() => setSrc(''))
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [photo.downloadUrl])
  return (
    <figure className="pest-photo">
      {src ? <img src={src} alt={photo.fileName} /> : <span><LoaderCircle size={20} /></span>}
      <figcaption>
        {photo.category === 'Detection' ? 'Phát hiện' : photo.category === 'Treatment' ? 'Xử lý' : 'Kiểm tra'} · {fmtDate(photo.createdAt)}
      </figcaption>
    </figure>
  )
}
