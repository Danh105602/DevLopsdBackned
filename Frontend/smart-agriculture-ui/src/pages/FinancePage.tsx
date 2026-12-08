import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { AlertTriangle, Coins, FileSpreadsheet, Plus, RefreshCw, Sprout, Trash2, TrendingUp, Wheat } from 'lucide-react'
import { api, downloadBlob, errorMessage } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { Button, Empty, FieldLabel, Loading, Modal, PageHeading } from '../components/Primitives'
import type { Farm, Field, Planting, Crop } from '../types'

type Expense = { id: number; farmId: number; plantingId?: number; category: string; description: string; amount: number; expenseDate: string; notes?: string }
type Revenue = { id: number; farmId: number; plantingId?: number; harvestId?: number; description: string; quantityKg: number; unitPricePerKg: number; amount: number; revenueDate: string; notes?: string }
type Report = { totalCost: number; revenue: number; profit: number; roiPercent?: number; expensesByCategory: { name: string; amount: number }[]; revenueByCrop: { name: string; amount: number }[] }
type Prediction = { id: number; plantingId: number; cropName: string; areaHectares: number; predictedQuantityKg?: number; historicalYieldKgPerHectare?: number; trainingSeasonCount: number; status: string; method: string; isMachineLearningModel: boolean; generatedAtUtc: string; readinessMessage: string }
type Evaluation = { method: string; seasonCount: number; maeKgPerHectare?: number; rmseKgPerHectare?: number; rSquared?: number; statusMessage: string }
type Harvest = { id: number; plantingId: number; quantityKg: number; harvestDate: string }
const categories = [['Seeds', 'Hạt giống', 'Seeds'], ['Fertilizer', 'Phân bón', 'Fertilizer'], ['Pesticides', 'Thuốc bảo vệ thực vật', 'Crop protection'], ['Labor', 'Nhân công', 'Labor'], ['Irrigation', 'Tưới tiêu', 'Irrigation'], ['Transport', 'Vận chuyển', 'Transport'], ['Other', 'Khác', 'Other']]
const money = (value: number, language: 'vi' | 'en') => new Intl.NumberFormat(language === 'en' ? 'en-US' : 'vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value)

export function FinancePage() {
  const { can } = useAuth()
  const { language } = useLanguage()
  const tr = (vi: string, en: string) => language === 'en' ? en : vi
  const locale = language === 'en' ? 'en-US' : 'vi-VN'
  const [farms, setFarms] = useState<Farm[]>([])
  const [fields, setFields] = useState<Field[]>([])
  const [plantings, setPlantings] = useState<Planting[]>([])
  const [crops, setCrops] = useState<Crop[]>([])
  const [harvests, setHarvests] = useState<Harvest[]>([])
  const [farmId, setFarmId] = useState<number | null>(null)
  const [plantingId, setPlantingId] = useState<number | null>(null)
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [revenues, setRevenues] = useState<Revenue[]>([])
  const [report, setReport] = useState<Report | null>(null)
  const [predictions, setPredictions] = useState<Prediction[]>([])
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null)
  const [scenario, setScenario] = useState<{ predictedQuantityKg?: number; unitPricePerKg?: number; estimatedRevenue?: number; estimatedCost?: number; estimatedProfit?: number; status: string } | null>(null)
  const [price, setPrice] = useState('15000')
  const [estimatedCost, setEstimatedCost] = useState('0')
  const [entryType, setEntryType] = useState<'expense' | 'revenue'>('expense')
  const [editing, setEditing] = useState<{ type: 'expense' | 'revenue'; id: number } | null>(null)
  const [entryModal, setEntryModal] = useState(false)
  const [form, setForm] = useState({ plantingId: '', harvestId: '', category: 'Seeds', description: '', amount: '', quantityKg: '', unitPricePerKg: '', date: new Date().toISOString().slice(0, 10), notes: '' })
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    const [farmResult, fieldResult, plantingResult, cropResult, harvestResult, predictionResult] = await Promise.allSettled([
      api.get<Farm[]>('/farm'), api.get<Field[]>('/field'), api.get<Planting[]>('/planting'), api.get<Crop[]>('/crop'), api.get<Harvest[]>('/harvest'), api.get<Prediction[]>('/yield-predictions', { params: farmId ? { farmId } : {} }),
    ])
    if (farmResult.status === 'fulfilled') {
      setFarms(farmResult.value.data)
      setFarmId(current => current && farmResult.value.data.some(x => x.id === current) ? current : farmResult.value.data[0]?.id ?? null)
    } else setError(errorMessage(farmResult.reason))
    if (fieldResult.status === 'fulfilled') setFields(fieldResult.value.data)
    if (plantingResult.status === 'fulfilled') setPlantings(plantingResult.value.data)
    if (cropResult.status === 'fulfilled') setCrops(cropResult.value.data)
    if (harvestResult.status === 'fulfilled') setHarvests(harvestResult.value.data)
    if (predictionResult.status === 'fulfilled') setPredictions(predictionResult.value.data)
  }, [farmId])

  const loadFarmData = useCallback(async () => {
    if (!farmId) { setExpenses([]); setRevenues([]); setReport(null); return }
    const params = { farmId, ...(plantingId ? { plantingId } : {}) }
    const [e, r, summary, evaluationResult] = await Promise.allSettled([
      api.get<Expense[]>('/finance/expenses', { params }), api.get<Revenue[]>('/finance/revenues', { params }),
      api.get<Report>('/finance/report', { params: { ...params } }),
      api.get<Evaluation>('/yield-predictions/evaluation', { params: { farmId } }),
    ])
    if (e.status === 'fulfilled') setExpenses(e.value.data); else setError(errorMessage(e.reason))
    if (r.status === 'fulfilled') setRevenues(r.value.data); else setError(errorMessage(r.reason))
    if (summary.status === 'fulfilled') setReport(summary.value.data); else setError(errorMessage(summary.reason))
    if (evaluationResult.status === 'fulfilled') setEvaluation(evaluationResult.value.data)
  }, [farmId, plantingId])

  useEffect(() => { void load().finally(() => setLoading(false)) }, [load])
  useEffect(() => { void loadFarmData() }, [loadFarmData])
  const farmPlantings = useMemo(() => plantings.filter(p => fields.some(f => f.id === p.fieldId && f.farmId === farmId)), [plantings, fields, farmId])
  const selectedPlanting = farmPlantings.find(x => x.id === plantingId) ?? farmPlantings[0]

  function openNew(type: 'expense' | 'revenue') {
    setEntryType(type); setEditing(null)
    setForm({ plantingId: plantingId?.toString() ?? '', harvestId: '', category: 'Seeds', description: '', amount: '', quantityKg: '', unitPricePerKg: '', date: new Date().toISOString().slice(0, 10), notes: '' })
    setEntryModal(true)
  }
  function openEdit(type: 'expense' | 'revenue', row: Expense | Revenue) {
    setEntryType(type); setEditing({ type, id: row.id })
    if (type === 'expense') {
      const x = row as Expense
      setForm({ plantingId: x.plantingId?.toString() ?? '', harvestId: '', category: x.category, description: x.description, amount: String(x.amount), quantityKg: '', unitPricePerKg: '', date: x.expenseDate.slice(0, 10), notes: x.notes ?? '' })
    } else {
      const x = row as Revenue
      setForm({ plantingId: x.plantingId?.toString() ?? '', harvestId: x.harvestId?.toString() ?? '', category: 'Other', description: x.description, amount: '', quantityKg: String(x.quantityKg), unitPricePerKg: String(x.unitPricePerKg), date: x.revenueDate.slice(0, 10), notes: x.notes ?? '' })
    }
    setEntryModal(true)
  }
  async function saveEntry(event: FormEvent) {
    event.preventDefault()
    if (!farmId) return
    setBusy(true); setError('')
    const common = { farmId, plantingId: form.plantingId ? Number(form.plantingId) : null, description: form.description.trim(), notes: form.notes || null }
    try {
      if (entryType === 'expense') {
        const payload = { ...common, category: form.category, amount: Number(form.amount), expenseDate: form.date }
        if (editing) await api.put(`/finance/expenses/${editing.id}`, payload); else await api.post('/finance/expenses', payload)
      } else {
        const payload = { ...common, harvestId: form.harvestId ? Number(form.harvestId) : null, quantityKg: Number(form.quantityKg), unitPricePerKg: Number(form.unitPricePerKg), revenueDate: form.date }
        if (editing) await api.put(`/finance/revenues/${editing.id}`, payload); else await api.post('/finance/revenues', payload)
      }
      setEntryModal(false); await loadFarmData()
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  async function removeEntry(type: 'expense' | 'revenue', id: number) {
    if (!window.confirm(tr('Xóa bản ghi tài chính này?', 'Delete this financial record?'))) return
    try { await api.delete(`/finance/${type === 'expense' ? 'expenses' : 'revenues'}/${id}`); await loadFarmData() }
    catch (e) { setError(errorMessage(e)) }
  }
  async function generatePrediction() {
    if (!selectedPlanting) return
    setBusy(true); setError(''); setScenario(null)
    try {
      await api.post(`/yield-predictions/${selectedPlanting.id}/generate`)
      const { data } = await api.get<Prediction[]>('/yield-predictions', { params: { farmId } })
      setPredictions(data)
      const { data: result } = await api.post('/finance/scenario', { plantingId: selectedPlanting.id, unitPricePerKg: Number(price), estimatedCost: Number(estimatedCost) })
      setScenario(result)
    } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }

  if (loading) return <Loading />
  return <div className="resource-page finance-page">
    <PageHeading eyebrow={tr('SẢN XUẤT & TÀI CHÍNH', 'PRODUCTION & FINANCE')} title={tr('Năng suất và lợi nhuận', 'Yield & Profit')} description={tr('Theo dõi chi phí, doanh thu thực tế và kịch bản sản xuất dự kiến theo nông trại, mùa vụ.', 'Track actual costs and revenue, and explore production scenarios by farm and planting.')} action={<div className="heading-actions"><Button variant="secondary" onClick={() => void downloadBlob(`/reports/finance/export${farmId ? `?farmId=${farmId}` : ''}`, 'SmartFarm_TaiChinh.xlsx').catch(e => setError(errorMessage(e)))}><FileSpreadsheet size={15} />{tr('Xuất Excel', 'Export Excel')}</Button><Button variant="secondary" onClick={() => { void load(); void loadFarmData() }}><RefreshCw size={15} />{tr('Làm mới', 'Refresh')}</Button></div>} />
    {error && <div className="notice notice-error"><AlertTriangle size={16} />{error}<button onClick={() => setError('')}>×</button></div>}
    <section className="panel"><div className="form-two"><FieldLabel label={tr('Nông trại', 'Farm')}><select value={farmId ?? ''} onChange={e => { setFarmId(Number(e.target.value) || null); setPlantingId(null) }}><option value="">{tr('Chọn nông trại', 'Select a farm')}</option>{farms.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></FieldLabel><FieldLabel label={tr('Lọc theo mùa vụ', 'Filter by planting')}><select value={plantingId ?? ''} onChange={e => setPlantingId(Number(e.target.value) || null)}><option value="">{tr('Tất cả mùa vụ', 'All plantings')}</option>{farmPlantings.map(x => <option key={x.id} value={x.id}>{crops.find(c => c.id === x.cropId)?.name ?? `${tr('Cây', 'Crop')} #${x.cropId}`} · {tr('Vụ', 'Planting')} #{x.id}</option>)}</select></FieldLabel></div></section>
    <div className="stats-grid"><div className="panel"><Coins /><span>{tr('Tổng chi phí thực tế', 'Actual costs')}</span><strong>{money(report?.totalCost ?? 0, language)}</strong></div><div className="panel"><TrendingUp /><span>{tr('Doanh thu thực tế', 'Actual revenue')}</span><strong>{money(report?.revenue ?? 0, language)}</strong></div><div className="panel"><Sprout /><span>{tr('Lợi nhuận thực tế', 'Actual profit')}</span><strong>{money(report?.profit ?? 0, language)}</strong></div><div className="panel"><Wheat /><span>{tr('ROI thực tế', 'Actual ROI')}</span><strong>{report?.roiPercent == null ? '—' : `${report.roiPercent.toLocaleString(locale)}%`}</strong></div></div>
    <section className="panel"><div className="panel-heading"><div><span className="panel-kicker">{tr('SỔ TÀI CHÍNH', 'FINANCIAL LEDGER')}</span><h3>{tr('Chi phí và doanh thu đã phát sinh', 'Recorded costs and revenue')}</h3></div><div className="heading-actions"><Button variant="secondary" onClick={() => openNew('expense')}><Plus size={15} />{tr('Thêm chi phí', 'Add expense')}</Button><Button onClick={() => openNew('revenue')}><Plus size={15} />{tr('Thêm doanh thu', 'Add revenue')}</Button></div></div>
      {!expenses.length && !revenues.length ? <Empty title={tr('Chưa có giao dịch', 'No transactions yet')} detail={tr('Ghi nhận chi phí hoặc doanh thu thực tế để bắt đầu báo cáo.', 'Record an actual expense or sale to start your report.')} /> : <div className="resource-table-wrap"><table className="resource-table"><thead><tr><th>{tr('Loại', 'Type')}</th><th>{tr('Ngày', 'Date')}</th><th>{tr('Nội dung', 'Description')}</th><th>{tr('Nhóm / Sản lượng', 'Category / Quantity')}</th><th>{tr('Số tiền', 'Amount')}</th><th></th></tr></thead><tbody>
        {expenses.map(x => <tr key={`e${x.id}`}><td>{tr('Chi phí', 'Expense')}</td><td>{new Date(x.expenseDate).toLocaleDateString(locale)}</td><td>{x.description}</td><td>{categories.find(c => c[0] === x.category)?.[language === 'en' ? 2 : 1] ?? x.category}</td><td>{money(x.amount, language)}</td><td><button className="icon-button" onClick={() => openEdit('expense', x)} aria-label={tr('Sửa chi phí', 'Edit expense')}>{tr('Sửa', 'Edit')}</button><button className="icon-button" onClick={() => void removeEntry('expense', x.id)} aria-label={tr('Xóa chi phí', 'Delete expense')}><Trash2 size={15} /></button></td></tr>)}
        {revenues.map(x => <tr key={`r${x.id}`}><td>{tr('Doanh thu', 'Revenue')}</td><td>{new Date(x.revenueDate).toLocaleDateString(locale)}</td><td>{x.description}</td><td>{x.quantityKg.toLocaleString(locale)} kg × {money(x.unitPricePerKg, language)}</td><td>{money(x.amount, language)}</td><td><button className="icon-button" onClick={() => openEdit('revenue', x)} aria-label={tr('Sửa doanh thu', 'Edit revenue')}>{tr('Sửa', 'Edit')}</button><button className="icon-button" onClick={() => void removeEntry('revenue', x.id)} aria-label={tr('Xóa doanh thu', 'Delete revenue')}><Trash2 size={15} /></button></td></tr>)}
      </tbody></table></div>}
    </section>
    <section className="panel"><div className="panel-heading"><div><span className="panel-kicker">{tr('DỰ BÁO NĂNG SUẤT', 'YIELD FORECAST')}</span><h3>{tr('Chuẩn bị dữ liệu mùa vụ', 'Season data readiness')}</h3></div></div><p>{tr('Hệ thống đối chiếu cây trồng, diện tích, lịch chăm sóc, sâu bệnh, cảm biến và các vụ đã thu hoạch. Khi chưa có đủ dữ liệu lịch sử, hệ thống không hiển thị sản lượng ước tính.', 'The system combines crop, area, care, pest, sensor, and past harvest data. It will not show a yield estimate until enough real history is available.')}</p><div className="form-two"><FieldLabel label={tr('Mùa vụ cần dự báo', 'Planting to forecast')}><select value={selectedPlanting?.id ?? ''} onChange={e => setPlantingId(Number(e.target.value) || null)}><option value="">{tr('Chọn mùa vụ', 'Select a planting')}</option>{farmPlantings.map(x => <option key={x.id} value={x.id}>{crops.find(c => c.id === x.cropId)?.name ?? `${tr('Cây', 'Crop')} #${x.cropId}`} · #{x.id}</option>)}</select></FieldLabel><FieldLabel label={tr('Giá bán dự kiến (đ/kg)', 'Expected price (VND/kg)')}><input type="number" min={0} value={price} onChange={e => setPrice(e.target.value)} /></FieldLabel><FieldLabel label={tr('Chi phí dự kiến (đ)', 'Expected costs (VND)')}><input type="number" min={0} value={estimatedCost} onChange={e => setEstimatedCost(e.target.value)} /></FieldLabel></div><div className="device-actions"><Button disabled={!selectedPlanting || busy || !can('YieldPrediction.Generate')} onClick={() => void generatePrediction()}>{busy ? tr('Đang tính...', 'Calculating...') : tr('Tạo dự báo / kịch bản', 'Generate forecast / scenario')}</Button></div>
      {evaluation && <div className="notice"><strong>{evaluation.method.includes('ML.NET') ? tr('Đánh giá mô hình ML.NET SdcaRegression', 'ML.NET SdcaRegression evaluation') : tr('Đánh giá baseline lịch sử', 'Historical baseline evaluation')} · {evaluation.seasonCount} {tr('mùa vụ', 'seasons')}</strong><p>{evaluation.statusMessage}</p>{evaluation.maeKgPerHectare != null && <p>MAE {evaluation.maeKgPerHectare.toLocaleString(locale)} kg/ha · RMSE {evaluation.rmseKgPerHectare?.toLocaleString(locale)} kg/ha · R² {evaluation.rSquared?.toLocaleString(locale)}</p>}</div>}
      {scenario && <div className="notice"><strong>{scenario.status}</strong>{scenario.predictedQuantityKg == null ? <p>{tr('Chưa đủ dữ liệu để ước tính sản lượng. Kịch bản lợi nhuận chưa được tính.', 'There is not enough data to estimate yield, so the profit scenario was not calculated.')}</p> : <p>{tr('Sản lượng', 'Yield')} {scenario.predictedQuantityKg.toLocaleString(locale)} kg · {tr('Doanh thu dự kiến', 'Expected revenue')} {money(scenario.estimatedRevenue ?? 0, language)} · {tr('Chi phí dự kiến', 'Expected costs')} {money(scenario.estimatedCost ?? 0, language)} · {tr('Lợi nhuận dự kiến', 'Expected profit')} {money(scenario.estimatedProfit ?? 0, language)}. {tr('Đây là kịch bản, không phải lợi nhuận thực tế.', 'This is a scenario, not actual profit.')}</p>}</div>}
      {predictions.length > 0 && <div className="resource-table-wrap"><table className="resource-table"><thead><tr><th>{tr('Mùa vụ', 'Planting')}</th><th>{tr('Cây trồng', 'Crop')}</th><th>{tr('Diện tích', 'Area')}</th><th>{tr('Sản lượng', 'Yield')}</th><th>{tr('Mẫu lịch sử', 'History samples')}</th><th>{tr('Phương pháp', 'Method')}</th></tr></thead><tbody>{predictions.map(x => <tr key={x.id}><td>#{x.plantingId}</td><td>{x.cropName}</td><td>{x.areaHectares.toLocaleString(locale)} ha</td><td>{x.predictedQuantityKg == null ? tr('Chưa đủ dữ liệu', 'Insufficient data') : `${x.predictedQuantityKg.toLocaleString(locale)} kg`}</td><td>{x.trainingSeasonCount}</td><td><span className={`pill ${x.isMachineLearningModel ? 'active' : 'neutral'}`}>{x.isMachineLearningModel ? `🤖 ${x.method}` : tr('Baseline lịch sử (3 vụ)', 'Historical baseline')}</span></td></tr>)}</tbody></table></div>}
    </section>
    {entryModal && <Modal title={`${editing ? tr('Sửa', 'Edit') : tr('Thêm', 'Add')} ${entryType === 'expense' ? tr('chi phí', 'expense') : tr('doanh thu', 'revenue')}`} onClose={() => setEntryModal(false)} footer={<><Button variant="secondary" onClick={() => setEntryModal(false)}>{tr('Hủy', 'Cancel')}</Button><Button type="submit" form="finance-entry-form" disabled={busy}>{busy ? tr('Đang lưu...', 'Saving...') : tr('Lưu giao dịch', 'Save transaction')}</Button></>}><form id="finance-entry-form" className="resource-form" onSubmit={saveEntry}><FieldLabel label={tr('Mùa vụ (không bắt buộc)', 'Planting (optional)')}><select value={form.plantingId} onChange={e => setForm({ ...form, plantingId: e.target.value, harvestId: '' })}><option value="">{tr('Chưa gắn mùa vụ', 'No planting linked')}</option>{farmPlantings.map(x => <option key={x.id} value={x.id}>{crops.find(c => c.id === x.cropId)?.name ?? `${tr('Cây', 'Crop')} #${x.cropId}`} · #{x.id}</option>)}</select></FieldLabel>{entryType === 'expense' ? <><FieldLabel label={tr('Nhóm chi phí', 'Expense category')}><select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{categories.map(([key, labelVi, labelEn]) => <option key={key} value={key}>{language === 'en' ? labelEn : labelVi}</option>)}</select></FieldLabel><FieldLabel label={tr('Số tiền (đ)', 'Amount (VND)')}><input required type="number" min="0.01" step="0.01" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} /></FieldLabel></> : <><FieldLabel label={tr('Đợt thu hoạch (không bắt buộc)', 'Harvest (optional)')}><select value={form.harvestId} onChange={e => setForm({ ...form, harvestId: e.target.value })}><option value="">{tr('Chưa gắn đợt thu', 'No harvest linked')}</option>{harvests.filter(x => !form.plantingId || x.plantingId === Number(form.plantingId)).map(x => <option key={x.id} value={x.id}>#{x.id} · {x.quantityKg.toLocaleString(locale)} kg</option>)}</select></FieldLabel><div className="form-two"><FieldLabel label={tr('Sản lượng bán (kg)', 'Quantity sold (kg)')}><input required type="number" min="0.001" step="0.001" value={form.quantityKg} onChange={e => setForm({ ...form, quantityKg: e.target.value })} /></FieldLabel><FieldLabel label={tr('Giá / kg (đ)', 'Price / kg (VND)')}><input required type="number" min="0.01" step="0.01" value={form.unitPricePerKg} onChange={e => setForm({ ...form, unitPricePerKg: e.target.value })} /></FieldLabel></div></>}<FieldLabel label={tr('Nội dung', 'Description')}><input required maxLength={160} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></FieldLabel><FieldLabel label={tr('Ngày phát sinh', 'Transaction date')}><input required type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })} /></FieldLabel><FieldLabel label={tr('Ghi chú', 'Notes')}><textarea maxLength={500} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })} /></FieldLabel></form></Modal>}
  </div>
}
