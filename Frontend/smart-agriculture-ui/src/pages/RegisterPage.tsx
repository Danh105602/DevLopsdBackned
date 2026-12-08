import { useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, Leaf, Sprout, UserRoundPlus } from 'lucide-react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useLanguage } from '../context/LanguageContext'
import { api, errorMessage } from '../lib/api'

type RegisterPayload = { fullName: string; username: string; email: string; password: string }

export function RegisterPage() {
  const { user, loading } = useAuth()
  const { t, tr } = useLanguage()
  const navigate = useNavigate()
  const [form, setForm] = useState<RegisterPayload>({ fullName: '', username: '', email: '', password: '' })
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!loading && user) return <Navigate to="/" replace />

  function update(key: keyof RegisterPayload, value: string) {
    setForm(current => ({ ...current, [key]: value }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (form.password !== confirmPassword) {
      setError('Mật khẩu xác nhận chưa khớp.')
      return
    }
    setBusy(true)
    try {
      await api.post('/auth/register', {
        fullName: form.fullName.trim(),
        username: form.username.trim(),
        email: form.email.trim(),
        password: form.password,
      })
      navigate('/login?registered=1', { replace: true })
    } catch (requestError) {
      setError(errorMessage(requestError))
    } finally {
      setBusy(false)
    }
  }

  return <div className="login-screen register-screen">
    <div className="login-art">
      <div className="login-logo"><span className="brand-mark"><Sprout size={22} /></span><b>smart<span>farm</span></b></div>
      <div className="art-copy"><span className="art-chip"><Leaf size={14} /> SMART AGRICULTURE</span><h1>Bắt đầu<br />từ một <em>mùa vụ</em><br />mới.</h1><p>Tạo tài khoản Farmer để quản lý trang trại và theo dõi cây trồng của bạn.</p></div>
      <div className="art-bottom"><span>02 / 03</span><div><i /><i className="active" /><i /></div><span>SMART AGRICULTURE</span></div>
      <div className="art-orb orb-one" /><div className="art-orb orb-two" /><div className="art-grid" />
    </div>
    <div className="login-panel register-panel"><div className="login-form-wrap">
      <div className="login-welcome"><div className="welcome-icon"><UserRoundPlus size={21} /></div><span>{t('TẠO TÀI KHOẢN MỚI')}</span><h2>{t('Đăng ký Farmer')}</h2><p>{t('Tài khoản đăng ký mới có vai trò Farmer.')}</p></div>
      <form onSubmit={submit} className="login-form register-form">
        <label className="form-field"><span>{t('Họ và tên')}</span><input autoComplete="name" maxLength={100} required value={form.fullName} onChange={e => update('fullName', e.target.value)} placeholder="Nguyễn Văn An" /></label>
        <label className="form-field"><span>{t('Tên đăng nhập')}</span><input autoComplete="username" minLength={3} maxLength={50} required value={form.username} onChange={e => update('username', e.target.value)} placeholder="farmer01" /></label>
        <label className="form-field"><span>{t('Email')}</span><input autoComplete="email" type="email" maxLength={100} required value={form.email} onChange={e => update('email', e.target.value)} placeholder="ban@example.com" /></label>
        <label className="form-field"><span>{t('Mật khẩu')}</span><div className="password-wrap"><input autoComplete="new-password" type={showPassword ? 'text' : 'password'} minLength={6} maxLength={100} required value={form.password} onChange={e => update('password', e.target.value)} placeholder={tr('Ít nhất 6 ký tự', 'At least 6 characters')} /><button type="button" aria-label={showPassword ? tr('Ẩn mật khẩu', 'Hide password') : tr('Hiện mật khẩu', 'Show password')} onClick={() => setShowPassword(value => !value)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
        <label className="form-field"><span>{t('Xác nhận mật khẩu')}</span><input autoComplete="new-password" type={showPassword ? 'text' : 'password'} minLength={6} maxLength={100} required value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder={tr('Nhập lại mật khẩu', 'Confirm password')} /></label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button disabled={busy} className="button button-primary login-submit">{busy ? t('Đang tạo tài khoản...') : t('Tạo tài khoản')} {!busy && <ArrowRight size={17} />}</button>
      </form>
      <div className="register-prompt">{t('Đã có tài khoản?')} <Link to="/login">{t('Đăng nhập')}</Link></div>
      <div className="login-foot"><span><span className="status-dot" /> SmartFarm</span><span>Đăng ký Farmer</span></div>
    </div></div>
  </div>
}
