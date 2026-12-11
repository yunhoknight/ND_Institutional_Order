import React, { useState, useEffect } from "react";
import { api, message, upload } from "./api";
import { ProductReference } from "./ProductReference";
import { DailyCatalog } from "./DailyCatalog";
export function Catalog({ canPublish }: { canPublish: boolean }) {
  const [info, setInfo] = useState<any>(),
    [p, setP] = useState<any>(),
    [msg, setMsg] = useState("");
  const [file, setFile] = useState<File>(),
    [mapping, setMapping] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false),
    [dirty, setDirty] = useState(false);
  const [referenceVersion,setReferenceVersion] = useState(0);
  const refresh = () =>
    api("admin/catalog")
      .then(setInfo)
      .catch((e) => setMsg(message(e)));
  useEffect(() => {
    refresh();
  }, []);
  return (
    <>
      <h1>일일 상품 게시</h1>
      <p>
        현재 기준 {info?.active.published || "미게시"} · 게시자{" "}
        {info?.active.publisher || "—"} · 버전 {info?.active.revision ?? 0}
      </p>
      {(!info?.active.published ||
        new Date(info.active.published).toLocaleDateString("en-CA", {
          timeZone: "Asia/Seoul",
        }) !==
          new Date().toLocaleDateString("en-CA", {
            timeZone: "Asia/Seoul",
          })) && (
        <p role="status">
          오늘 게시한 파일이 없습니다. 현재 가격 기준을 확인하세요.
        </p>
      )}
      <DailyCatalog canPublish={canPublish} onApplied={()=>{setReferenceVersion(v=>v+1);setP(null);refresh();}}/>
      <section>
        <h2>상품 파일 검토</h2>
        <p>
          {["normal", "invalid", "changed"].map((x, i) => (
            <a key={x} href={"/api/admin/examples/" + x} download={x + ".xlsx"}>
              {["가상 상품 양식", "오류 예제", "가격 변경·누락 예제"][i]}　
            </a>
          ))}
        </p>
        <input
          disabled={busy}
          aria-label="상품 엑셀"
          type="file"
          accept=".xlsx"
          onChange={async (e) => {
            setP(null);
            const f = e.target.files?.[0];
            setFile(f);
            setMapping({});
            setDirty(false);
            setBusy(!!f);
            if (f)
              try {
                setP(await upload("admin/preview", f));
                setMsg("");
                refresh();
              } catch (err) {
                setMsg(message(err));
              } finally {
                setBusy(false);
              }
          }}
        />
        {p && (
          <>
            <details>
              <summary>엑셀 열 매핑</summary>
              {p.headers.map((h: string, i: number) => (
                <label key={i}>
                  {h}
                  <select
                    disabled={busy}
                    value={mapping[h] || h}
                    onChange={(e) => {
                      setDirty(true);
                      setMapping({ ...mapping, [h]: e.target.value });
                    }}
                  >
                    {Array.from(new Set<string>([h, ...p.fields])).map((f) => (
                      <option key={f}>{f}</option>
                    ))}
                  </select>
                </label>
              ))}
              <button
                onClick={async () => {
                  if (file)
                    try {
                      setBusy(true);
                      const data = new FormData();
                      data.set("file", file);
                      data.set("mapping", JSON.stringify(mapping));
                      setP(await api("admin/preview", data));
                      setDirty(false);
                    } catch (e) {
                      setMsg(message(e));
                    } finally {
                      setBusy(false);
                    }
                }}
                disabled={busy}
              >
                다시 비교
              </button>
            </details>
            <h3>검토 결과 · 변경 {p.changes.length}건</h3>
            {p.errors.map((e: string, i: number) => (
              <p key={i}>{e}</p>
            ))}
            {p.changes.map((x: any, i: number) => (
              <p key={i}>
                {x.type} · {(x.after || x.before).상품명}{" "}
                {(x.after || x.before)["옵션명/값"]} ·{" "}
                {x.before?.할인단가 || "—"} → {x.after?.할인단가 || "—"}
              </p>
            ))}
            {canPublish && (
              <button
                disabled={busy || dirty || !!p.errors.length}
                onClick={async () => {
                  try {
                    setBusy(true);
                    await api("admin/publish/" + p.id, {});
                    setP(null);
                    setMsg("게시했습니다");
                    refresh();
                  } catch (e) {
                    setMsg(message(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                활성본으로 게시
              </button>
            )}
          </>
        )}
      </section>
      <p role="status">{msg}</p>
      <ProductReference key={referenceVersion}/>
      <h2>최근 작업</h2>
      <div className="scroll order-list">
        <table>
          <thead>
            <tr>
              {["작업 시각", "작업", "담당자", "처리 모드", "게시본 관리"].map(
                (k) => (
                  <th key={k}>{k}</th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {info?.history.map((x: any) => (
              <tr key={x.id}>
                <td>
                  {new Date(x.event_time).toLocaleString("ko-KR", {
                    timeZone: "Asia/Seoul",
                    hour12: false,
                  })}
                </td>
                <td>{x.event}</td>
                <td>{x.actor}</td>
                <td>{x.mode_label}</td>
                <td>
                  {canPublish &&
                    x.event === "게시" &&
                    x.ref !== info.active.batch_id && (
                      <button
                        onClick={async () => {
                          if (confirm("해당 게시본으로 복원할까요?"))
                            try {
                              await api("admin/rollback", {
                                batch: x.ref,
                                revision: info.active.revision,
                              });
                              refresh();
                            } catch (e) {
                              setMsg(message(e));
                            }
                        }}
                      >
                        이 게시본 복원
                      </button>
                    )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
