import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, message } from "./api";
import { Catalog } from "./Catalog";
import "./style.css";
import { WorkDesk } from "./WorkDesk";
import { Orders } from "./Orders";
import { OrderStatistics } from "./OrderStatistics";
import { Request } from "./Request";
import { OrderStatus } from "./OrderStatus";
import { QuoteTemplate } from "./QuoteTemplate";
import { StaffAccounts } from "./StaffAccounts";
import { MailSettings } from "./MailSettings";
import { Icon } from "./Icon";
import { Notices, InquiryPage, InquiryInbox } from "./Support";
import "./portal.css";

const publicLinks = [
  ["/request-order", "주문 접수", "order", "상품과 수량을 선택하고 배송지를 입력해 주문을 접수하세요."],
  ["/order-status", "이전 주문 조회", "list", "기관명과 담당자 연락처로 접수한 주문의 진행 상태를 확인하세요."],
  ["/inquiries", "1:1 문의", "message", "담당자에게 문의를 남기고 답변을 확인하세요."],
] as const;

function OrderHome() {
  return (
    <div className="order-home public-home">
      <h1>기관 주문 서비스</h1>
      <nav className="home-actions" aria-label="기관 주문 서비스">
        {publicLinks.map(([href, label, icon, description]) => (
          <a key={href} href={href} aria-labelledby={icon + "-title"} aria-describedby={icon + "-description"}>
            <span className="home-action-icon"><Icon name={icon} /></span>
            <h2 id={icon + "-title"}>{label} <Icon name="arrow" /></h2>
            <p id={icon + "-description"}>{description}</p>
            {href === "/request-order" && <span className="home-start">주문 시작하기 <Icon name="arrow" /></span>}
          </a>
        ))}
      </nav>
      <Notices />
    </div>
  );
}

function App() {
  const [session, setSession] = useState<{
      role: string;
      actions: string[];
      name?: string;
    }>({ role: "null", actions: [] }),
    [msg, setMsg] = useState("");
  const role = session.role;
  const can = (action: string) => session.actions.includes(action);
  const path = location.pathname;
  const publicPage = path === "/" || publicLinks.some(([href]) => href === path);
  useEffect(() => {
    if (publicPage) return;
    api("session")
      .then(setSession)
      .catch((e) => setMsg(message(e)));
  }, [publicPage]);
  const settings = ([
    ["/settings/catalog-imports", "상품 게시", "CATALOG_EDIT"],
    ["/settings/templates", "양식관리", "ADMIN"],
    ["/settings/staff", "담당자 계정 관리", "ADMIN"],
    ["/settings/notices", "공지사항 관리", "ADMIN"],
    ["/settings/mail", "메일 발송 설정", "ADMIN"],
  ] as const).filter(([, , permission]) => can(permission));
  const adminLinks = ([
    ["/orders", "주문 관리", "list", can("ORDER_READ")],
    ["/payments", "결제관리", "order", can("COMPLETE_PAYMENT")],
    ["/purchases", "발주관리", "ship", can("DOWNLOAD_ORDER")],
    ["/admin/inquiries", "1:1 문의 관리", "message", can("CREATE_ORDER")],
    ["/settings", "환경설정", "settings", settings.length > 0],
  ] as const);
  const links = publicPage ? publicLinks : adminLinks.filter(([, , , visible]) => visible);
  const homePath = publicPage ? "/" : "/admin";
  const current = (publicPage ? publicLinks : adminLinks).find(([href]) => path.startsWith(href));
  const sectionPath = path === "/settings" ? settings[0]?.[0] : path;
  const setting = settings.find(([href]) => href === sectionPath);
  const pageName = setting?.[1] || current?.[1] || (publicPage ? "기관 주문 홈" : "관리자 홈");
  useEffect(() => {
    document.title = pageName + " · 남도장터";
  }, [pageName]);
  return (
    <>
      <a className="skip-link" href="#main-content">본문 바로가기</a>
      <header className={"masthead " + (publicPage ? "public-header" : "staff-header")}>
        <div className="mast-inner">
          <a className="brand" href={homePath} aria-label={publicPage ? "남도장터 기관 주문 홈" : "남도장터 관리자 홈"}>
            <img className="brand-logo" src={new URL("./assets/namdo-bi.png", import.meta.url).href} alt="남도장터" />
            <span>{publicPage ? "기관 주문" : "기관발주 관리자"}</span>
          </a>
          <nav aria-label="주요 메뉴">
            <a href={homePath} aria-current={path === homePath ? "page" : undefined}>
              <Icon name="home" />홈
            </a>
            {links.map(([href, label, icon]) => (
                <a
                  key={href}
                  href={href}
                  aria-current={href === current?.[0] ? "page" : undefined}
                >
                  <Icon name={icon} />
                  {label}
                </a>
              ))}
          </nav>
          <div className="header-actions">
            <div className="session-tools">
              {!publicPage && <span className="mode-tag">모의 처리</span>}
              {session.name && <span>{session.name}</span>}
              {role !== "null" && (
                <button onClick={() => api("logout", {}).then(() => location.reload())}>
                  로그아웃
                </button>
              )}
            </div>
            <a className="portal-switch" href={publicPage ? "/admin" : "/request-order"}>
              {publicPage ? "관리자 페이지" : "주문접수 페이지"} <Icon name="arrow" />
            </a>
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className={publicPage ? "public-main" : "staff-main"}>
        <div className="location-bar">
          <span>
            {publicPage && path !== "/" ? <a href="/">기관 주문 홈</a> : publicPage ? "기관 주문 홈" : path === "/admin" ? "관리자 홈" : <a href="/admin">관리자 홈</a>}
            {current && <> <i aria-hidden="true">/</i> <b>{current[1]}</b></>}
            {setting && <> <i aria-hidden="true">/</i> {setting[1]}</>}
          </span>
          <div className="location-meta">
          {publicPage && <span className="mode-tag">모의 처리</span>}
          <time>
            <Icon name="calendar" />
            {new Intl.DateTimeFormat("ko-KR", {
              year: "numeric",
              month: "2-digit",
              day: "2-digit",
              weekday: "short",
              timeZone: "Asia/Seoul",
            }).format(new Date())}
          </time>
          </div>
        </div>
        {current?.[0] === "/settings" && settings.length > 0 && (
          <nav className="settings-subnav" aria-label="환경설정 하위 메뉴">
            {settings.map(([href,label]) =>
              <a key={href} href={href} aria-current={sectionPath === href ? "page" : undefined}>{label}</a>)}
          </nav>
        )}
        {path === "/" ? <OrderHome /> : path === "/inquiries" ? <InquiryPage /> : path === "/order-status" ? <OrderStatus /> : publicPage ? (
          <Request />
        ) : role === "null" ? (
          <form
            className="login-panel"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              try {
                setSession(await api("login", Object.fromEntries(f)));
              } catch (err) {
                setMsg(message(err));
              }
            }}
          >
            <span className="login-icon"><Icon name="person" /></span>
            <h1>담당자 로그인</h1>
            <label>
              아이디
              <input name="user" autoComplete="username" required />
            </label>
            <label>
              비밀번호
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                required
              />
            </label>
            <button>로그인</button>
            {msg && <p role="alert">{msg}</p>}
          </form>
        ) : path === "/admin" ? (
          <div className="order-home staff-home">
            <h1>관리자 업무 홈</h1>
            {can("ORDER_READ") && <OrderStatistics />}
            {links.length ? (
              <nav className="home-actions" aria-label="관리자 업무">
                {links.map(([href, label, icon]) => (
                  <a key={href} href={href}>
                    <span className="home-action-icon"><Icon name={icon} /></span>
                    <h2>{label} <Icon name="arrow" /></h2>
                  </a>
                ))}
              </nav>
            ) : <p>이 계정에 배정된 업무 메뉴가 없습니다.</p>}
          </div>
        ) : sectionPath === "/settings/notices" ? (
          can("ADMIN") ? <Notices admin /> : <p>공지사항 관리 권한이 없습니다.</p>
        ) : path === "/admin/inquiries" ? (
          can("CREATE_ORDER") ? <InquiryInbox /> : <p>문의 관리 권한이 없습니다.</p>
        ) : sectionPath === "/settings/mail" ? (
          can("ADMIN") ? <MailSettings /> : <p>메일 설정 권한이 없습니다.</p>
        ) : sectionPath === "/settings/staff" ? (
          can("ADMIN") ? (
            <StaffAccounts />
          ) : (
            <p>계정관리 권한이 없습니다.</p>
          )
        ) : sectionPath === "/settings/templates" ? (
          can("ADMIN") ? (
            <QuoteTemplate />
          ) : (
            <p>양식관리 권한이 없습니다.</p>
          )
        ) : path.startsWith("/payments") || path.startsWith("/purchases") ? (
          can(path.startsWith("/payments") ? "COMPLETE_PAYMENT" : "DOWNLOAD_ORDER")
            ? <WorkDesk payments={path.startsWith("/payments")} can={can} /> : <p>업무 권한이 없습니다.</p>
        ) : path.startsWith("/orders") ? (
          !can("ORDER_READ") ? (
            <p>주문 열람 권한이 없습니다.</p>
          ) : (
            <Orders can={can} />
          )
        ) : !can("CATALOG_EDIT") ? (
          <p>상품 게시 권한이 없습니다.</p>
        ) : (
          <Catalog canPublish={can("PUBLISH")} />
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
