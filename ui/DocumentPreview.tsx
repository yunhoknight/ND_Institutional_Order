import { ReactNode, useEffect, useRef } from "react";
import "./document-preview.css";

export function DocumentPreview({title, onClose, children}: {title: string; onClose: () => void; children: ReactNode}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="document-preview" aria-label={title} onClose={onClose}>
    <header><strong>{title}</strong><button type="button" onClick={() => dialog.current?.close()} aria-label="미리보기 닫기">닫기</button></header>
    <div className="document-preview-content">{children}</div>
  </dialog>;
}
