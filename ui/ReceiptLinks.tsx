import { useEffect, useState } from "react";
import { DocumentPreview } from "./DocumentPreview";

function ReceiptPreview({url, label, onClose}: {url: string; label: string; onClose: () => void}) {
  const [source, setSource] = useState(""), [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    fetch(url+"?preview=true", {signal: controller.signal}).then(response => {
      if (!response.ok) throw new Error("파일을 불러오지 못했습니다.");
      return response.blob();
    }).then(blob => { objectUrl = URL.createObjectURL(blob); setSource(objectUrl); })
      .catch(err => { if (err.name !== "AbortError") setError("파일을 불러오지 못했습니다."); });
    return () => { controller.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [url]);
  return <DocumentPreview title={label} onClose={onClose}>
    {source ? <iframe title={label} src={source} /> : <p role={error ? "alert" : "status"}>{error || "파일을 불러오는 중…"}</p>}
  </DocumentPreview>;
}

export function ReceiptLinks({id, label}: {id: string; label: string}) {
  const [open, setOpen] = useState(false);
  const url = "/api/orders/"+id+"/payment/proof";
  return <>
    <button type="button" aria-label={label+" 미리보기"} onClick={() => setOpen(true)}>미리보기</button>
    <a href={url} download aria-label={label+" 다운로드"}>다운로드</a>
    {open && <ReceiptPreview url={url} label={label} onClose={() => setOpen(false)} />}
  </>;
}
