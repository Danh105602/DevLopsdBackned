import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Download, FileImage, FilePlus2, FileText, RefreshCw, Search, Trash2, UploadCloud } from 'lucide-react'
import { api, errorMessage } from '../lib/api'
import { Button, Empty, Loading, PageHeading } from '../components/Primitives'
import { useLanguage } from '../context/LanguageContext'

type StoredFileItem = {
  id: number
  fileName: string
  contentType?: string
  size: number
  uploadedAt: string
}

export function FilesPage() {
  const { t, tr, language } = useLanguage()
  const locale = language === 'en' ? 'en-US' : 'vi-VN'
  const [file, setFile] = useState<File | null>(null)
  const [files, setFiles] = useState<StoredFileItem[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const loadFiles = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data } = await api.get<StoredFileItem[]>('/files')
      setFiles(Array.isArray(data) ? data : [])
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadFiles()
  }, [loadFiles])

  async function upload(e: FormEvent) {
    e.preventDefault()
    if (!file) return
    setBusy(true)
    setError('')
    setMessage('')
    const data = new FormData()
    data.append('File', file)
    try {
      const response = await api.post('/files/upload', data, { headers: { 'Content-Type': 'multipart/form-data' } })
      const result = response.data
      const name = result.fileName ?? result.FileName ?? file.name
      setMessage(tr(`Đã tải lên “${name}”.`, `Uploaded “${name}”.`))
      setFile(null)
      await loadFiles()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  async function download(item: StoredFileItem) {
    try {
      const { data } = await api.get(`/files/download/${item.id}`, { responseType: 'blob' })
      const url = URL.createObjectURL(data)
      const a = document.createElement('a')
      a.href = url
      a.download = item.fileName
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  async function remove(item: StoredFileItem) {
    if (!window.confirm(tr(`Xóa tệp “${item.fileName}”?`, `Delete file “${item.fileName}”?`))) return
    setDeletingId(item.id)
    setError('')
    setMessage('')
    try {
      await api.delete(`/files/${item.id}`)
      setFiles(prev => prev.filter(x => x.id !== item.id))
      setMessage(tr(`Đã xóa tệp “${item.fileName}”.`, `Deleted “${item.fileName}”.`))
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setDeletingId(null)
    }
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return files
    return files.filter(item => item.fileName.toLowerCase().includes(q) || (item.contentType ?? '').toLowerCase().includes(q))
  }, [files, search])

  return (
    <div>
      <PageHeading
        eyebrow={t('THƯ VIỆN NÔNG TRẠI')}
        title={t('Tệp & tài liệu')}
        description={t('Tải lên hình ảnh và tài liệu phục vụ hoạt động canh tác.')}
        action={
          <Button variant="secondary" onClick={() => void loadFiles()} disabled={loading}>
            <RefreshCw size={15} />
            {t('Làm mới')}
          </Button>
        }
      />
      <section className="panel files-panel">
        <form onSubmit={upload} className="upload-zone">
          <input type="file" id="file-input" onChange={e => setFile(e.target.files?.[0] ?? null)} />
          <label htmlFor="file-input">
            <span className="upload-icon">
              <UploadCloud size={23} />
            </span>
            <strong>{file ? file.name : t('Kéo thả tệp vào đây')}</strong>
            <span>
              {file
                ? `${(file.size / 1024 / 1024).toFixed(2)} MB · ${tr('Sẵn sàng tải lên', 'Ready to upload')}`
                : t('hoặc nhấn để chọn từ thiết bị của bạn')}
            </span>
            <small>{t('Ảnh, PDF và tài liệu · Giới hạn theo cấu hình máy chủ')}</small>
          </label>
          {file && (
            <Button type="submit" disabled={busy}>
              <FilePlus2 size={16} />
              {busy ? t('Đang tải...') : t('Tải lên')}
            </Button>
          )}
        </form>

        {error && <div className="notice notice-error">{error}</div>}
        {message && <div className="notice iot-notice-success">{message}</div>}

        <div className="files-header">
          <div>
            <span className="panel-kicker">{tr('KHO TỆP TRÊN MÁY CHỦ', 'STORED FILES')}</span>
            <h3>{t('Tài liệu của bạn')}</h3>
          </div>
          <div className="files-tools">
            <label className="table-search">
              <Search size={14} />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder={tr('Tìm tên tệp...', 'Search filename...')} />
            </label>
            <span className="pill neutral">
              {filtered.length} {tr('tệp', 'files')}
            </span>
          </div>
        </div>

        {loading ? (
          <Loading />
        ) : filtered.length ? (
          <div className="uploaded-list">
            {filtered.map(item => (
              <div className="uploaded-file" key={item.id}>
                <span className="file-type-icon">
                  {item.contentType?.startsWith('image/') ? <FileImage size={18} /> : <FileText size={18} />}
                </span>
                <div className="file-item-meta">
                  <strong>{item.fileName}</strong>
                  <small>
                    #{item.id} · {item.size > 0 ? `${Math.max(1, Math.round(item.size / 1024))} KB` : '—'} ·{' '}
                    {item.uploadedAt ? new Date(/(Z|[+-]\d\d:\d\d)$/.test(item.uploadedAt) ? item.uploadedAt : `${item.uploadedAt}Z`).toLocaleString(locale) : ''}
                  </small>
                </div>
                <div className="file-row-actions">
                  <button className="row-action" title={t('Tải xuống')} onClick={() => void download(item)}>
                    <Download size={16} />
                  </button>
                  <button
                    className="row-action danger"
                    title={t('Xóa')}
                    disabled={deletingId === item.id}
                    onClick={() => void remove(item)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty
            title={tr('Chưa có tệp nào trong kho', 'No files stored yet')}
            detail={tr('Tải lên hình ảnh hoặc tài liệu nông nghiệp ở khung phía trên.', 'Upload farm photos or documents using the uploader above.')}
          />
        )}
      </section>
    </div>
  )
}
