import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { AlertTriangle, ArrowDown, Camera, ImagePlus, Leaf, LoaderCircle, RotateCcw, Send, ShieldCheck, Sparkles, Sprout, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api, errorMessage } from '../lib/api'
import type { Crop, Planting } from '../types'

type ChatMessage = { id: number; role: 'assistant' | 'user'; text: string; imageUrl?: string; provider?: string }

const welcome =
  'Xin chào! Tôi là **SmartFarm AI** — bạn có thể trò chuyện thoải mái và hỏi bất kỳ điều gì về kỹ thuật trồng trọt, giống cây, phân bón, sâu bệnh, thời tiết, chi phí – lợi nhuận hoặc gửi ảnh lá cây để phân tích.'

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
    api
      .get<{ configured: boolean; hasExternalAi?: boolean; activeProvider?: string; configurationHint?: string }>('/plant-assistant/status')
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

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, loading])

  useEffect(() => () => {
    imageUrls.current.forEach(url => URL.revokeObjectURL(url))
  }, [])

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

  function resetChat() {
    setMessages([{ id: 1, role: 'assistant', text: welcome }])
    setQuestion('')
    setImage(null)
    setImageUrl('')
  }

  async function send(event?: FormEvent, suggested?: string) {
    event?.preventDefault()
    const text = (suggested ?? question).trim()
    if ((!text && !image) || loading) return

    const attachedFile = image
    const attachedImage = imageUrl || undefined
    const history = messages
      .filter(message => message.id !== 1)
      .slice(-16)
      .map(({ role, text: oldText }) => ({ role, text: oldText }))
    const userMessage: ChatMessage = {
      id: Date.now(),
      role: 'user',
      text: text || 'Hãy xem ảnh cây trồng này và mô tả dấu hiệu bạn nhìn thấy.',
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

  const suggestions = cropName
    ? [
        `Lịch bón phân và chăm sóc chuẩn cho cây ${cropName} theo từng giai đoạn?`,
        `Những sâu bệnh hay gặp nhất trên ${cropName} và cách phòng từ sớm?`,
        `Làm sao tăng năng suất và lợi nhuận cho vụ ${cropName} này?`,
      ]
    : [
        'Cây cà chua bị rụng hoa nhiều là do đâu và khắc phục thế nào?',
        'Mùa mưa nên trồng loại rau màu nào ít sâu bệnh và dễ tiêu thụ?',
        'Độ pH đất bao nhiêu là tốt nhất cho cây trồng và cách cải tạo đất chua?',
        'Cách ủ phân hữu cơ từ rơm rạ và phụ phẩm nông nghiệp tại nhà?',
      ]

  return (
    <div className="assistant-page">
      <div className="assistant-heading">
        <div>
          <span className="eyebrow">SMARTFARM · TRỢ LÝ AI MỞ RỘNG</span>
          <h1>Trợ lý cây trồng</h1>
          <p>Hỏi đáp tự nhiên mọi vấn đề canh tác, phân bón, sâu bệnh, thị trường và phân tích theo dữ liệu nông trại.</p>
        </div>
        <span className="assistant-demo-badge">
          <Sparkles size={14} />
          {activeProvider}
        </span>
      </div>
      {!hasExternalAi && configurationHint && <div className="notice">{configurationHint}</div>}
      <div className="assistant-layout">
        <section className="assistant-chat panel">
          <header className="assistant-chat-head">
            <span className="assistant-bot-icon">
              <Sprout size={18} />
            </span>
            <div>
              <strong>SmartFarm AI</strong>
              <small>{hasExternalAi ? `Đang kết nối ${activeProvider} · Trò chuyện tự nhiên & đọc ảnh` : 'Chế độ Sổ tay IPM nội bộ · Miễn phí không giới hạn'}</small>
            </div>
            <div className="assistant-head-actions">
              {messages.length > 1 && (
                <button type="button" className="assistant-reset-btn" onClick={resetChat} title="Bắt đầu cuộc trò chuyện mới">
                  <RotateCcw size={13} />
                  Chat mới
                </button>
              )}
              <span className="assistant-status">
                <i />
                {aiConfigured ? 'Sẵn sàng' : 'Chưa cấu hình'}
              </span>
            </div>
          </header>

          <div className="assistant-messages" ref={listRef} aria-live="polite">
            {messages.map(message => (
              <div className={`assistant-message ${message.role}`} key={message.id}>
                {message.role === 'assistant' && (
                  <span className="assistant-message-icon">
                    <Sprout size={14} />
                  </span>
                )}
                <div className="assistant-bubble">
                  {message.imageUrl && <img className="assistant-photo" src={message.imageUrl} alt="Ảnh cây người dùng đã gửi" />}
                  {message.text && <RichText text={message.text} />}
                  <small>{message.role === 'assistant' ? (message.provider ? `SmartFarm · ${message.provider}` : 'SmartFarm AI') : 'Bạn'}</small>
                </div>
              </div>
            ))}
            {loading && (
              <div className="assistant-message assistant">
                <span className="assistant-message-icon">
                  <Sprout size={14} />
                </span>
                <div className="assistant-bubble assistant-typing">
                  <LoaderCircle size={14} />
                  Đang suy nghĩ & trả lời…
                </div>
              </div>
            )}
          </div>

          <div className="assistant-disclaimer">
            <AlertTriangle size={15} />
            <span>
              Bạn có thể hỏi bất kỳ chủ đề nào và hỏi tiếp theo mạch hội thoại. Khi chọn vụ mùa bên phải, AI sẽ tự tham khảo cảm biến IoT, thời tiết và lịch sử sâu bệnh của thửa ruộng đó.
            </span>
          </div>

          <div className="assistant-suggestions">
            <span>Gợi ý</span>
            {suggestions.map(item => (
              <button key={item} onClick={() => void send(undefined, item)} disabled={loading}>
                {item}
              </button>
            ))}
          </div>

          {imageUrl && (
            <div className="assistant-image-preview">
              <img src={imageUrl} alt="Ảnh cây đã chọn" />
              <span>{image?.name}</span>
              <button
                aria-label="Bỏ ảnh"
                onClick={() => {
                  setImage(null)
                  setImageUrl('')
                }}
              >
                <X size={14} />
              </button>
            </div>
          )}

          <form className="assistant-composer" onSubmit={event => void send(event)}>
            <label className="assistant-attach" title="Chụp ảnh hoặc chọn từ thư viện">
              <Camera size={18} />
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={event => {
                  chooseImage(event.currentTarget.files?.[0])
                  event.currentTarget.value = ''
                }}
              />
            </label>
            <textarea
              value={question}
              onChange={event => setQuestion(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  void send()
                }
              }}
              placeholder="Hỏi bất cứ điều gì về cây trồng, phân bón, sâu bệnh, chi phí, kỹ thuật canh tác…"
              rows={1}
            />
            <button className="assistant-send" type="submit" disabled={loading || (!question.trim() && !image)} aria-label="Gửi câu hỏi">
              <Send size={17} />
            </button>
          </form>
        </section>

        <aside className="assistant-side">
          <section className="panel assistant-context">
            <div className="assistant-side-title">
              <span>
                <Leaf size={15} />
              </span>
              <div>
                <strong>Vụ mùa của bạn</strong>
                <small>Cá nhân hóa câu trả lời theo ruộng</small>
              </div>
            </div>
            <label className="form-field">
              <span>Chọn vụ mùa (không bắt buộc)</span>
              <select value={plantingId} onChange={event => setPlantingId(event.target.value)}>
                <option value="">Hỏi đáp tổng quát (không gắn vụ mùa)</option>
                {plantings.map(planting => {
                  const crop = crops.find(item => item.id === planting.cropId)
                  return (
                    <option value={planting.id} key={planting.id}>
                      {crop?.name ?? `Cây #${planting.cropId}`} · Vụ #{planting.id}
                    </option>
                  )
                })}
              </select>
            </label>
            <p>Khi chọn vụ mùa, AI tự động đọc thêm nhiệt độ, độ ẩm cảm biến, thời tiết địa phương và lịch sử sâu bệnh để tư vấn sát thực tế ruộng nhà bạn.</p>
          </section>

          <section className="panel assistant-guide">
            <div className="assistant-side-title">
              <span>
                <ShieldCheck size={15} />
              </span>
              <div>
                <strong>Mẹo hỏi AI hiệu quả</strong>
                <small>Hỏi mở rộng & tiếp nối nhiều lượt</small>
              </div>
            </div>
            <ul>
              <li>Hỏi thẳng vấn đề bạn gặp (VD: “Lúa 35 ngày bị vàng lá, xử lý sao?”).</li>
              <li>Có thể hỏi tiếp “cụ thể hơn bước 2”, “chi phí khoảng bao nhiêu?”, “có cách sinh học không?”.</li>
              <li>Gửi ảnh rõ, đủ sáng khi cần soi vết bệnh trên lá/quả.</li>
            </ul>
            <div className="assistant-safety">
              <ShieldCheck size={14} />
              Với thuốc BVTV, luôn đọc đúng nhãn và tuân thủ thời gian cách ly (PHI).
            </div>
          </section>

          <section className="assistant-library-link">
            <div>
              <ImagePlus size={16} />
              <span>Muốn xem phác đồ IPM từng bước?</span>
            </div>
            <Link to="/pests">
              Mở Sổ tay sâu bệnh IPM <ArrowDown size={13} />
            </Link>
          </section>
        </aside>
      </div>
    </div>
  )
}

/** Lightweight, safe Markdown renderer for ChatBox bubbles (bold, italic, inline code, headings, lists, tables). */
function RichText({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i].trimEnd()
    if (!line.trim()) {
      i++
      continue
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(line.trim())) {
      blocks.push(<hr key={`hr-${i}`} className="chat-md-hr" />)
      i++
      continue
    }

    // Heading (# .. ####)
    const heading = line.match(/^(#{1,4})\s+(.+)$/)
    if (heading) {
      blocks.push(
        <div key={`h-${i}`} className="chat-md-heading">
          {renderInline(heading[2])}
        </div>,
      )
      i++
      continue
    }

    // Markdown table
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]+\s*$/.test(lines[i + 1])) {
      const headerCells = splitTableRow(line)
      i += 2
      const bodyRows: string[][] = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        bodyRows.push(splitTableRow(lines[i]))
        i++
      }
      blocks.push(
        <div key={`tbl-${i}`} className="chat-md-table-wrap">
          <table className="chat-md-table">
            <thead>
              <tr>
                {headerCells.map((cell, ci) => (
                  <th key={ci}>{renderInline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci}>{renderInline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      )
      continue
    }

    // Unordered list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ''))
        i++
      }
      blocks.push(
        <ul key={`ul-${i}`} className="chat-md-list">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>,
      )
      continue
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''))
        i++
      }
      blocks.push(
        <ol key={`ol-${i}`} className="chat-md-list">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>,
      )
      continue
    }

    // Paragraph (group consecutive plain lines)
    const para: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^#{1,4}\s+/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^[-*_]{3,}$/.test(lines[i].trim()) &&
      !(lines[i].includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]+\s*$/.test(lines[i + 1]))
    ) {
      para.push(lines[i])
      i++
    }
    blocks.push(
      <p key={`p-${i}`} className="chat-md-p">
        {renderInline(para.join(' '))}
      </p>,
    )
  }

  return <div className="chat-md">{blocks}</div>
}

function splitTableRow(row: string): string[] {
  return row
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(c => c.trim())
}

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = []
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let key = 0

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(<strong key={key++}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code key={key++} className="chat-md-code">
          {token.slice(1, -1)}
        </code>,
      )
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(<em key={key++}>{token.slice(1, -1)}</em>)
    }
    lastIndex = regex.lastIndex
  }
  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex))
  }
  return parts
}

function rows<T>(data: any): T[] {
  return Array.isArray(data) ? data : data?.items ?? []
}
