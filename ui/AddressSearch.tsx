import React, { useEffect, useRef, useState } from "react";

type Postcode = new (options: {
  width: string;
  height: string;
  oncomplete: (data: { zonecode: string; address: string }) => void;
}) => { embed: (target: HTMLElement) => void };

export function AddressSearch({ onClose, onSelect }: {
  onClose: () => void;
  onSelect: (zip: string, address: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("loading");
  useEffect(() => {
    const modal = dialog.current!;
    const target = host.current!;
    modal.showModal();
    let active = true;
    const script = document.createElement("script");
    const timeout = window.setTimeout(fail, 12000);
    function fail() {
      if (!active) return;
      active = false;
      clearTimeout(timeout);
      setStatus("error");
    }
    function show() {
      if (!active) return;
      try {
        const { Postcode } = (window as Window & { kakao?: { Postcode: Postcode } }).kakao ?? {};
        if (!Postcode) return fail();
        new Postcode({
          width: "100%", height: "100%",
          oncomplete({ zonecode, address }) {
            if (!active) return;
            if (!/^\d{5}$/.test(zonecode) || !address?.trim()) return fail();
            onSelect(zonecode, address.trim());
          },
        }).embed(target);
        clearTimeout(timeout);
        setStatus("ready");
      } catch { fail(); }
    }
    if ("kakao" in window && (window.kakao as { Postcode?: Postcode })?.Postcode) show();
    else {
      script.src = "https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js";
      script.referrerPolicy = "no-referrer";
      script.onload = show;
      script.onerror = fail;
      document.head.appendChild(script);
    }
    return () => {
      active = false;
      clearTimeout(timeout);
      script.remove();
      target.replaceChildren();
      modal.close();
    };
  }, []);
  return (
    <dialog className="address-search" aria-labelledby="address-title" ref={dialog} onCancel={onClose}>
      <div><strong id="address-title">주소 검색</strong>
        <button type="button" onClick={onClose}>닫기</button>
      </div>
      {status === "loading" && <p role="status">주소 검색을 불러오는 중입니다.</p>}
      {status === "error" ? <p role="alert">주소 검색을 불러오지 못했습니다. 창을 닫고 다시 검색하거나 우편번호와 기본주소를 직접 입력해 주세요.</p>
        : <section ref={host} aria-label="카카오 우편번호 검색" />}
    </dialog>
  );
}
