import {strict as assert} from "node:assert";
import {chromium} from "playwright";

// Isolated H2 demo with a test-only encryption key.
const root = "http://127.0.0.1:8198";
const browser = await chromium.launch({channel:"msedge"});
try {
  const page = await browser.newPage();
  const login = user => page.request.post(root+"/api/login",{
    headers:{"X-Demo-Request":"1"},data:{user,password:"local-demo"},
  });
  await login("operator");
  const url = root+"/api/settings/mail";
  assert.equal((await page.request.get(url)).status(),403);
  assert.equal((await page.request.post(url,{headers:{"X-Demo-Request":"1"},data:{}})).status(),403);
  await login("manager");
  await page.goto(root+"/settings");
  await page.getByRole("navigation",{name:"환경설정 하위 메뉴"}).getByRole("link",{name:"메일 발송 설정"}).click();
  await page.getByLabel("SMTP 서버",{exact:true}).fill("smtp.example.invalid");
  await page.getByLabel("보내는 이메일").fill("sender@example.invalid");
  await page.getByLabel("회신 이메일").fill("reply@example.invalid");
  await page.getByLabel("SMTP 인증 아이디").fill("test-only-login");
  await page.getByLabel("SMTP 비밀번호").fill("test-only-password");
  await page.getByRole("button",{name:"설정 저장"}).click();
  await page.getByText("메일 설정을 저장했습니다.").waitFor();
  await page.reload();
  await page.getByText("인증 아이디 등록됨 · 비밀번호 등록됨").waitFor();
  assert.equal(await page.getByLabel("SMTP 인증 아이디").inputValue(),"");
  assert.equal(await page.getByLabel("SMTP 비밀번호").inputValue(),"");
  const settings = await (await page.request.get(url)).json();
  assert.deepEqual(Object.keys(settings).sort(),["revision","host","port","tls","sender","name","replyTo","hasUser","hasPassword","keyAvailable"].sort());
  assert.equal(settings.replyTo,"reply@example.invalid");
  await page.getByLabel("저장 시 인증정보 모두 삭제").check();
  await page.getByRole("button",{name:"설정 저장"}).click();
  await page.getByText("인증 아이디 미등록 · 비밀번호 미등록").waitFor();
  console.log("PASS administrator access, settings storage, masked credentials after reload, and explicit removal");
} finally {await browser.close();}
