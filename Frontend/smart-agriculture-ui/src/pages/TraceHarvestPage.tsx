import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  CalendarDays,
  CheckCircle2,
  Droplets,
  ExternalLink,
  Leaf,
  MapPin,
  Printer,
  ShieldCheck,
  Sprout,
  Sun,
  Thermometer,
  Wheat,
} from 'lucide-react'
import { api, errorMessage } from '../lib/api'
import { useLanguage } from '../context/LanguageContext'
import { Loading } from '../components/Primitives'

type TraceData = {
  traceCode: string
  verifiedAtUtc: string
  phiCompliance?: { status: 'NoChemicalUsed' | 'SafeVerified' | 'Caution'; latestSafeHarvestDate?: string | null; message: string }
  harvest: { id: number; harvestDate: string; quantityKg: number; quality?: string; notes?: string }
  crop: { name: string; category?: string; growthDays: number; description?: string }
  planting: { id: number; plantingDate: string; expectedHarvestDate?: string; status: string }
  origin: {
    farmName: string
    address: string
    latitude?: number
    longitude?: number
    fieldName: string
    areaHa: number
    soilType?: string
    producerName: string
  }
  careLogs: { id: number; taskType: string; scheduledDate: string; status: string; completedAt?: string; notes?: string }[]
  pestLogs: {
    id: number
    pestName: string
    incidentType: string
    severity: string
    detectedDate: string
    status: string
    resolutionDate?: string
    treatment?: string
    treatments: { treatmentMethod: string; productName: string; treatmentDate: string }[]
  }[]
  environmentSummary?: {
    sampleCount: number
    avgTemperatureC?: number
    avgAirHumidityPercent?: number
    avgSoilMoisturePercent?: number
    avgPH?: number
    avgLightLux?: number
  }
}

export function TraceHarvestPage() {
  const { harvestId } = useParams()
  const { language, setLanguage, tr } = useLanguage()
  const locale = language === 'en' ? 'en-US' : 'vi-VN'
  const [data, setData] = useState<TraceData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!harvestId) return
    setLoading(true)
    setError('')
    api
      .get<TraceData>(`/public/trace/harvests/${harvestId}`)
      .then(res => setData(res.data))
      .catch(e => setError(errorMessage(e)))
      .finally(() => setLoading(false))
  }, [harvestId])

  const fmtDate = (value?: string) => (value ? new Date(value).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—')

  return (
    <div className="trace-page">
      <header className="trace-topbar">
        <Link to="/" className="trace-brand">
          <span className="brand-mark">
            <Sprout size={20} />
          </span>
          <b>
            smart<span>farm</span>
          </b>
        </Link>
        <div className="trace-top-actions">
          <button type="button" className="lang-quick-toggle" onClick={() => setLanguage(language === 'vi' ? 'en' : 'vi')}>
            {language === 'vi' ? 'VI → EN' : 'EN → VI'}
          </button>
          <button type="button" className="button button-secondary" onClick={() => window.print()}>
            <Printer size={14} />
            {tr('In / Lưu PDF', 'Print / PDF')}
          </button>
        </div>
      </header>

      <main className="trace-container">
        {loading ? (
          <div className="panel">
            <Loading />
          </div>
        ) : error || !data ? (
          <div className="panel trace-error-box">
            <h2>{tr('Không tìm thấy lô nông sản', 'Harvest batch not found')}</h2>
            <p>{error || tr('Mã truy xuất không hợp lệ hoặc đã bị xóa.', 'Invalid or unavailable trace code.')}</p>
            <Link to="/login" className="button button-primary">
              {tr('Về trang SmartFarm', 'Go to SmartFarm')}
            </Link>
          </div>
        ) : (
          <>
            <section className="panel trace-hero">
              <div className="trace-badge">
                <ShieldCheck size={16} />
                <span>{tr('CHỨNG NHẬN TRUY XUẤT NGUỒN GỐC SMARTFARM', 'VERIFIED SMARTFARM TRACEABILITY PASSPORT')}</span>
              </div>
              <div className="trace-hero-head">
                <div>
                  <h1>{data.crop.name}</h1>
                  <p>
                    {tr('Mã lô:', 'Batch code:')} <code>{data.traceCode}</code> · {data.origin.farmName}
                  </p>
                </div>
                <div className="trace-qty-box">
                  <span>{tr('Sản lượng lô', 'Batch yield')}</span>
                  <strong>
                    {data.harvest.quantityKg.toLocaleString(locale)} <small>kg</small>
                  </strong>
                  {data.harvest.quality && <em>{data.harvest.quality}</em>}
                </div>
              </div>
              <div className="trace-meta-grid">
                <div>
                  <small>{tr('Ngày gieo trồng', 'Planting date')}</small>
                  <strong>{fmtDate(data.planting.plantingDate)}</strong>
                </div>
                <div>
                  <small>{tr('Ngày thu hoạch', 'Harvest date')}</small>
                  <strong>{fmtDate(data.harvest.harvestDate)}</strong>
                </div>
                <div>
                  <small>{tr('Chu kỳ giống', 'Growth cycle')}</small>
                  <strong>
                    {data.crop.growthDays} {tr('ngày', 'days')}
                  </strong>
                </div>
                <div>
                  <small>{tr('Đơn vị sản xuất', 'Producer')}</small>
                  <strong>{data.origin.producerName}</strong>
                </div>
              </div>
              {data.phiCompliance && (
                <div className={`trace-phi-badge ${data.phiCompliance.status === 'Caution' ? 'caution' : 'safe'}`}>
                  <ShieldCheck size={16} />
                  <span>{data.phiCompliance.message}</span>
                </div>
              )}
            </section>

            <section className="panel trace-section">
              <h3>
                <MapPin size={17} />
                {tr('Nguồn gốc vùng trồng', 'Origin & Field Details')}
              </h3>
              <div className="trace-origin-grid">
                <div>
                  <small>{tr('Nông trại', 'Farm')}</small>
                  <strong>{data.origin.farmName}</strong>
                </div>
                <div>
                  <small>{tr('Thửa ruộng', 'Field')}</small>
                  <strong>
                    {data.origin.fieldName} ({data.origin.areaHa} ha)
                  </strong>
                </div>
                <div>
                  <small>{tr('Loại đất', 'Soil type')}</small>
                  <strong>{data.origin.soilType || '—'}</strong>
                </div>
                <div className="trace-span-full">
                  <small>{tr('Địa chỉ canh tác', 'Location')}</small>
                  <strong>{data.origin.address}</strong>
                  {data.origin.latitude != null && data.origin.longitude != null && (
                    <a
                      href={`https://www.google.com/maps?q=${data.origin.latitude},${data.origin.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="farm-map-link"
                    >
                      <ExternalLink size={12} />
                      {tr('Xem vị trí trên Google Maps', 'View on Google Maps')} ({data.origin.latitude.toFixed(4)}, {data.origin.longitude.toFixed(4)})
                    </a>
                  )}
                </div>
              </div>
            </section>

            {data.environmentSummary && (
              <section className="panel trace-section">
                <h3>
                  <Thermometer size={17} />
                  {tr('Môi trường IoT trong mùa vụ', 'IoT Environment Summary')}
                </h3>
                <div className="trace-env-grid">
                  {data.environmentSummary.avgTemperatureC != null && (
                    <div>
                      <Thermometer size={15} />
                      <small>{tr('Nhiệt độ TB', 'Avg Temp')}</small>
                      <strong>{data.environmentSummary.avgTemperatureC}°C</strong>
                    </div>
                  )}
                  {data.environmentSummary.avgAirHumidityPercent != null && (
                    <div>
                      <Droplets size={15} />
                      <small>{tr('Độ ẩm KK TB', 'Avg Air Hum')}</small>
                      <strong>{data.environmentSummary.avgAirHumidityPercent}%</strong>
                    </div>
                  )}
                  {data.environmentSummary.avgSoilMoisturePercent != null && (
                    <div>
                      <Sprout size={15} />
                      <small>{tr('Độ ẩm đất TB', 'Avg Soil')}</small>
                      <strong>{data.environmentSummary.avgSoilMoisturePercent}%</strong>
                    </div>
                  )}
                  {data.environmentSummary.avgLightLux != null && (
                    <div>
                      <Sun size={15} />
                      <small>{tr('Ánh sáng TB', 'Avg Light')}</small>
                      <strong>{data.environmentSummary.avgLightLux} lux</strong>
                    </div>
                  )}
                </div>
              </section>
            )}

            <section className="panel trace-section">
              <h3>
                <CalendarDays size={17} />
                {tr('Nhật ký chăm sóc mùa vụ', 'Cultivation & Care Timeline')} ({data.careLogs.length})
              </h3>
              {data.careLogs.length ? (
                <div className="trace-timeline">
                  {data.careLogs.map(log => (
                    <div className="trace-timeline-item" key={log.id}>
                      <CheckCircle2 size={16} />
                      <div>
                        <strong>{log.taskType}</strong>
                        <small>
                          {fmtDate(log.completedAt || log.scheduledDate)} · {log.status}
                        </small>
                        {log.notes && <p>{log.notes}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="trace-empty-copy">{tr('Chưa có lịch chăm sóc được ghi nhận cho vụ này.', 'No care tasks recorded for this planting.')}</p>
              )}
            </section>

            <section className="panel trace-section">
              <h3>
                <Leaf size={17} />
                {tr('Minh bạch sức khỏe cây trồng & sâu bệnh', 'Crop Health & Pest Protection Log')} ({data.pestLogs.length})
              </h3>
              {data.pestLogs.length ? (
                <div className="trace-timeline">
                  {data.pestLogs.map(pest => (
                    <div className="trace-timeline-item" key={pest.id}>
                      <Wheat size={16} />
                      <div>
                        <strong>
                          {pest.pestName} ({pest.severity})
                        </strong>
                        <small>
                          {tr('Phát hiện:', 'Detected:')} {fmtDate(pest.detectedDate)} · {tr('Trạng thái:', 'Status:')} {pest.status}
                          {pest.resolutionDate ? ` · ${tr('Khỏi bệnh:', 'Resolved:')} ${fmtDate(pest.resolutionDate)}` : ''}
                        </small>
                        {pest.treatment && <p>{pest.treatment}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="trace-empty-copy">
                  {tr('Không ghi nhận sự cố sâu bệnh nào trong suốt mùa vụ.', 'No pest or disease incidents recorded during this growing season.')}
                </p>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  )
}
