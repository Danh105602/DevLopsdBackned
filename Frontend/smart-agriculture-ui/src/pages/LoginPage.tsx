import { useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, Leaf, LockKeyhole, Sprout } from 'lucide-react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { errorMessage } from '../lib/api'

export function LoginPage() {
  const { user, login, loading } = useAuth()
  const { t, tr, language, setLanguage } = useLanguage()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!loading && user) return <Navigate to="/" replace />
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await login(username, password); navigate('/', { replace: true }) } catch (e) { setError(errorMessage(e)) } finally { setBusy(false) }
  }
  return <div className="login-screen"><div className="login-art"><div className="login-logo"><span className="brand-mark"><Sprout size={22} /></span><b>smart<span>farm</span></b></div><div className="art-copy"><span className="art-chip"><Leaf size={14} /> {tr('NÔNG NGHIỆP THẾ HỆ MỚI', 'NEXT-GEN AGRICULTURE')}</span><h1>{tr('Mỗi mùa vụ,', 'Every season,')}<br />{tr('một ', 'a ')}<em>{tr('khởi đầu', 'better')}</em><br />{tr('tốt hơn.', 'start.')}</h1><p>{tr('Quản lý nông trại, theo dõi cây trồng và ra quyết định dựa trên dữ liệu.', 'Manage farms, monitor crops, and make data-driven decisions.')}</p></div><div className="art-bottom"><span>01 / 03</span><div><i className="active" /><i /><i /></div><span>SMART AGRICULTURE</span></div><div className="art-orb orb-one" /><div className="art-orb orb-two" /><div className="art-grid" /></div><div className="login-panel"><div className="login-form-wrap"><div className="login-lang-row"><button type="button" className="lang-quick-toggle" onClick={() => setLanguage(language === 'vi' ? 'en' : 'vi')}>{language === 'vi' ? 'VI → EN' : 'EN → VI'}</button></div><div className="login-welcome"><div className="welcome-icon"><LockKeyhole size={21} /></div><span>{t('CHÀO MỪNG TRỞ LẠI')}</span><h2>{t('Đăng nhập')}</h2><p>{t('Điền thông tin để vào không gian làm việc của bạn.')}</p></div>{searchParams.get('registered') === '1' && <div className="register-success" role="status">{tr('Đăng ký thành công. Hãy đăng nhập bằng tài khoản vừa tạo.', 'Registration successful. Please sign in with your new account.')}</div>}<form onSubmit={submit} className="login-form"><label className="form-field"><span>{t('Tên đăng nhập')}</span><input autoComplete="username" required minLength={3} value={username} onChange={e => setUsername(e.target.value)} placeholder={tr('Ví dụ: farmer01', 'e.g. farmer01')} /></label><label className="form-field"><span>{t('Mật khẩu')}</span><div className="password-wrap"><input autoComplete="current-password" required minLength={6} type={show ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} placeholder={tr('Nhập mật khẩu', 'Enter password')} /><button type="button" aria-label={tr('Hiện mật khẩu', 'Toggle password')} onClick={() => setShow(!show)}>{show ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>{error && <div className="form-error">{error}</div>}<button disabled={busy} className="button button-primary login-submit">{busy ? t('Đang đăng nhập...') : t('Đăng nhập')} {!busy && <ArrowRight size={17} />}</button></form><div className="register-prompt">{t('Chưa có tài khoản?')} <Link to="/register">{t('Tạo tài khoản Farmer')}</Link></div><div className="login-foot"><span><span className="status-dot" /> {t('Hệ thống hoạt động')}</span><span>© 2026 SmartFarm</span></div></div><div className="login-leaf"><Sprout size={44} /></div></div></div>
}
