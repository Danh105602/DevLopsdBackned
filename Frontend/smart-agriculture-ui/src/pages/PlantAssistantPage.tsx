import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AlertTriangle, ArrowDown, Camera, ImagePlus, Leaf, LoaderCircle, Send, ShieldCheck, Sparkles, Sprout, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, errorMessage } from '../lib/api'
import type { Crop, Planting } from '../types'

type ChatMessage = { id: number; role: 'assistant' | 'user'; text: string; imageUrl?: string; provider?: string }
const welcome = 'Xin chào! Tôi có thể giúp bạn nhận diện triệu chứng sâu bệnh, tra cứu phác đồ IPM 4 bước và đối chiếu cảm biến/thời tiết của vụ mùa. Bạn đang gặp dấu hiệu gì ngoài đồng?'

export function PlantAssistantPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([{ id: 1, role: 'assistant', text: welcome }])
  const [question, setQuestion] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [imageUrl, setImageUrl] = useState('')
  const [crops, setCrops] = useState<Crop[]>([])
  const [plantings, setPlantings] = useState<Planting[]>([])
  const [plantingId, setPlantingId] = useState('')
  const [aiConfigured, setAiConfigured] = useState(true)
  const [hasExternalAi, setHasExternalAi] = useState(false)
  const [activeProvider, setActiveProvider] = useState('SmartFarm IPM (Nội bộ)')
  const [configurationHint, setConfigurationHint] = useState('')
  const [loading, setLoading] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const imageUrls = useRef<string[]>([])
  const selectedPlanting = plantings.find(planting => planting.id === Number(plantingId))
  const cropName = crops.find(crop => crop.id === selectedPlanting?.cropId)?.name

  useEffect(() => {
    Promise.allSettled([api.get('/crop'), api.get('/plant-assistant/plantings')]).then(results => {
      if (results[0].status === 'fulfilled') setCrops(rows<Crop>(results[0].value.data))
      if (results[1].status === 'fulfilled') setPlantings(rows<Planting>(results[1].value.data))
    })
    api.get<{ configured: boolean; hasExternalAi?: boolean; activeProvider?: string; configurationHint?: string }>('/plant-assistant/status')
      .then(({ data }) => {
        setAiConfigured(data.configured)
        setHasExternalAi(Boolean(data.hasExternalAi))
        setActiveProvider(data.activeProvider || (data.configured ? 'SmartFarm AI' : 'SmartFarm IPM (Nội bộ)'))
        setConfigurationHint(data.configurationHint ?? '')
      })
      .catch(() => {
        setAiConfigured(true)
        setHasExternalAi(false)
      })
  }, [])
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }) }, [messages, loading])
  useEffect(() => () => { imageUrls.current.forEach(url => URL.revokeObjectURL(url)) }, [])

  function chooseImage(file?: File) {
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setMessages(current => [...current, { id: Date.now(), role: 'assistant', text: 'Vui lòng chọn ảnh JPG, PNG hoặc WebP.' }])
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      setMessages(current => [...current, { id: Date.now(), role: 'assistant', text: 'Ảnh cần nhỏ hơn 8 MB. Bạn có thể chụp lại với độ phân giải thấp hơn.' }])
      return
    }
    const preview = URL.createObjectURL(file)
    imageUrls.current.push(preview)
    setImage(file)
    setImageUrl(preview)
  }

  async function send(event?: FormEvent, suggested?: string) {
    event?.preventDefault()
    const text = (suggested ?? question).trim()
    if ((!text && !image) || loading) return

    const attachedFile = image
    const attachedImage = imageUrl || undefined
    const history = messages.filter(message => message.id !== 1).slice(-10)
      .map(({ role, text: oldText }) => ({ role, text: oldText }))
    const userMessage: ChatMessage = {
      id: Date.now(), role: 'user',
      text: text || 'Hãy xem ảnh cây trồng này và mô tả dấu hiệu có thể quan sát.',
      imageUrl: attachedImage,
    }
    setMessages(current => [...current, userMessage])
    setQuestion('')
    setImage(null)
    setImageUrl('')
    setLoading(true)

    try {
      const form = new FormData()
      form.append('message', text)
      if (plantingId) form.append('plantingId', plantingId)
      form.append('historyJson', JSON.stringify(history))
      if (attachedFile) form.append('image', attachedFile)
      const { data } = await api.post<{ reply: string; provider?: string }>('/plant-assistant/chat', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      setMessages(current => [...current, { id: Date.now() + 1, role: 'assistant', text: data.reply, provider: data.provider }])
    } catch (error) {
      setMessages(current => [...current, { id: Date.now() + 1, role: 'assistant', text: errorMessage(error) }])
    } finally {
      setLoading(false)
    }
  }

  const suggestions = cropName ? [
    `Lá ${cropName} có đốm vàng, tôi nên ghi nhận những dấu hiệu nào?`,
    `Cách theo dõi ${cropName} sau khi xử lý sâu bệnh?`,
    `Tôi cần chụp ảnh bộ phận nào của cây ${cropName}?`,
  ] : [
    'Lá cây có đốm vàng và nâu, cần quan sát thêm điều gì?',
    'Tôi nên chụp ảnh cây bị bệnh như thế nào?',
    'Cách theo dõi cây sau khi xử lý sâu bệnh?',
  ]

  return <div className="assistant-page">
    <div className="assistant-heading"><div><span className="eyebrow">SMARTFARM · HỖ TRỢ CANH TÁC</span><h1>Trợ lý cây trồng</h1><p>Hỗ trợ đa AI miễn phí (Google Gemini, Groq, OpenRouter) kèm Trợ lý IPM nội bộ luôn sẵn sàng.</p></div><span className="assistant-demo-badge"><Sparkles size={14} />{activeProvider}</span></div>
    {!hasExternalAi && configurationHint && <div className="notice">{configurationHint}</div>}
    <div className="assistant-layout">
      <section className="assistant-chat panel">
        <header className="assistant-chat-head"><span className="assistant-bot-icon"><Sprout size={18} /></span><div><strong>SmartFarm AI</strong><small>{hasExternalAi ? `Đang kết nối ${activeProvider} · Hỗ trợ đọc ảnh lá` : 'Chế độ Sổ tay IPM nội bộ · Miễn phí không giới hạn'}</small></div><span className="assistant-status"><i />{aiConfigured ? 'Sẵn sàng' : 'Chưa cấu hình'}</span></header>
        <div className="assistant-messages" ref={listRef} aria-live="polite">{messages.map(message => <div className={`assistant-message ${message.role}`} key={message.id}>{message.role === 'assistant' && <span className="assistant-message-icon"><Sprout size={14} /></span>}<div className="assistant-bubble">{message.imageUrl && <img className="assistant-photo" src={message.imageUrl} alt="Ảnh cây người dùng đã gửi" />}{message.text && <p style={{ whiteSpace: 'pre-line' }}>{message.text}</p>}<small>{message.role === 'assistant' ? (message.provider ? `SmartFarm · ${message.provider}` : 'SmartFarm AI') : 'Bạn'}</small></div></div>)}{loading && <div className="assistant-message assistant"><span className="assistant-message-icon"><Sprout size={14} /></span><div className="assistant-bubble assistant-typing"><LoaderCircle size={14} />Đang phân tích…</div></div>}</div>
        <div className="assistant-disclaimer"><AlertTriangle size={15} /><span>Ảnh, câu hỏi và dữ liệu của vụ mùa đã chọn (lịch sử sâu bệnh, thời tiết, cảm biến) được gửi tới dịch vụ AI để phân tích, không lưu trong database. Kết quả chỉ tham khảo, không thay thế chẩn đoán chuyên môn; không tự dùng thuốc theo câu trả lời.</span></div>
        <div className="assistant-suggestions"><span>Gợi ý</span>{suggestions.map(item => <button key={item} onClick={() => void send(undefined, item)} disabled={loading}>{item}</button>)}</div>
        {imageUrl && <div className="assistant-image-preview"><img src={imageUrl} alt="Ảnh cây đã chọn" /><span>{image?.name}</span><button aria-label="Bỏ ảnh" onClick={() => { setImage(null); setImageUrl('') }}><X size={14} /></button></div>}
        <form className="assistant-composer" onSubmit={event => void send(event)}><label className="assistant-attach" title="Chụp ảnh hoặc chọn từ thư viện"><Camera size={18} /><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={event => { chooseImage(event.currentTarget.files?.[0]); event.currentTarget.value = '' }} /></label><textarea value={question} onChange={event => setQuestion(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send() } }} placeholder="Nhập câu hỏi về cây trồng và sâu bệnh…" rows={1} /><button className="assistant-send" type="submit" disabled={loading || (!question.trim() && !image)} aria-label="Gửi câu hỏi"><Send size={17} /></button></form>
      </section>
      <aside className="assistant-side">
        <section className="panel assistant-context"><div className="assistant-side-title"><span><Leaf size={15} /></span><div><strong>Vụ mùa của bạn</strong><small>Gợi ý theo cây đang quản lý</small></div></div><label className="form-field"><span>Chọn cây trồng</span><select value={plantingId} onChange={event => setPlantingId(event.target.value)}><option value="">Chọn vụ mùa để cá nhân hóa gợi ý</option>{plantings.map(planting => { const crop = crops.find(item => item.id === planting.cropId); return <option value={planting.id} key={planting.id}>{crop?.name ?? `Cây #${planting.cropId}`} · Vụ #{planting.id}</option> })}</select></label><p>Khi chọn vụ mùa, trợ lý tham khảo thông tin cây, lịch sử sâu bệnh, thời tiết và cảm biến IoT của thửa ruộng. Dữ liệu được giới hạn theo nông trại bạn có quyền truy cập.</p></section>
        <section className="panel assistant-guide"><div className="assistant-side-title"><span><ShieldCheck size={15} /></span><div><strong>Chụp ảnh dễ nhận biết</strong><small>Chuẩn bị ảnh rõ, đủ sáng</small></div></div><ul><li>Chụp gần dấu hiệu trên lá, thân hoặc quả.</li><li>Giữ cả một phần cây khỏe để so sánh.</li><li>Tránh rung, bóng tối và vật cản.</li></ul><div className="assistant-safety"><ShieldCheck size={14} />Không tự dùng thuốc theo kết quả AI; luôn đọc nhãn và hỏi người có chuyên môn.</div></section>
        <section className="assistant-library-link"><div><ImagePlus size={16} /><span>Muốn tra cứu kiến thức hiện có?</span></div><Link to="/pests">Mở thư viện sâu bệnh <ArrowDown size={13} /></Link></section>
      </aside>
    </div>
  </div>
}

function rows<T>(data: any): T[] { return Array.isArray(data) ? data : data?.items ?? [] }
