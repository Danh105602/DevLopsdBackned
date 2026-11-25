import { LoaderCircle, Plus, Search, X } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

export function PageHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: ReactNode; description?: string; action?: ReactNode }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>
}
export function Button({ children, variant = 'primary', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'quiet' | 'danger' }) {
  return <button className={`button button-${variant} ${props.className ?? ''}`} {...props}>{children}</button>
}
export function Modal({ title, children, onClose, footer }: { title: string; children: ReactNode; onClose: () => void; footer?: ReactNode }) {
  return <div className="modal-scrim" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><section className="modal" role="dialog" aria-modal="true"><header><div><span className="eyebrow">SMARTFARM</span><h2>{title}</h2></div><button className="icon-button" aria-label="Đóng" onClick={onClose}><X size={19} /></button></header><div className="modal-body">{children}</div>{footer && <footer>{footer}</footer>}</section></div>
}
export function Loading() { return <div className="loading-state"><LoaderCircle className="spin" size={23} /><span>Đang tải dữ liệu...</span></div> }
export function Empty({ title = 'Chưa có dữ liệu', detail = 'Dữ liệu sẽ xuất hiện tại đây khi có bản ghi.' }: { title?: string; detail?: string }) { return <div className="empty-state"><div className="empty-icon"><Search size={20} /></div><strong>{title}</strong><span>{detail}</span></div> }
export function AddButton({ onClick, children = 'Thêm mới' }: { onClick: () => void; children?: string }) { return <Button onClick={onClick}><Plus size={17} />{children}</Button> }
export function FieldLabel({ label, children, className }: { label: string; children: ReactNode; className?: string }) { return <label className={`form-field ${className ?? ''}`}><span>{label}</span>{children}</label> }
