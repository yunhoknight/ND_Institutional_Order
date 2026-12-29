# 테스트·운영 후보 환경과 CI

이 구성은 Docker Compose와 MySQL 8.4를 이용한 **로컬 테스트 및 운영 준비용**이다. 현재 앱에는 시연용 기본 계정(`manager`, `uploader`, `operator` / `local-demo`)과 모의 처리 기능이 있으며 소비자 조회 인증도 운영 보안 검토가 필요하다. 운영 후보 설정도 서버 자신의 127.0.0.1에서만 접근할 수 있다. 외부 공개나 실제 개인정보 처리 전 인증·접근제어·HTTPS·백업·복구·모니터링을 별도로 완성해야 한다. CI는 자동 배포하거나 이미지를 레지스트리에 게시하지 않는다.

## 저장소 관리

`.local/`, 빌드 결과, DB, 로그, `.env.*`, 생성된 출력물, 기관상품 전체본은 Git에서 제외한다. 실제 상품·주문·연락처, 엑셀 샘플 및 스크립트에 포함된 정보는 최초 공유 전 별도로 검토한다. `.env.example`만 예시로 공유한다.

## Windows 11 로컬 운영 후보

Windows 서비스로 설치한 MySQL 8.4와 시스템 JAVA_HOME의 Java 17을 사용한다. 아래 경로는 Docker Compose와 별개이며 같은 포트에 두 방식을 동시에 실행할 수 없다.

| 실행 파일 | MySQL 계정과 DB | 주소 |
| --- | --- | --- |
| `C:\NamdoServer\test\Start-Test-Checked.cmd` | intake_test / institutional_test | http://127.0.0.1:8188/ |
| `C:\NamdoServer\production\Start-Production.cmd` | intake_prod / institutional_prod | http://127.0.0.1:8187/ |

1. 각 폴더에 해당하는 scripts의 cmd와 ps1, 검증한 app.jar를 둔다. 운영 폴더의 config에 검증한 JAR의 SHA-256을 ASCII 파일 `release.sha256`으로 기록한다. 테스트 DB나 계정 정보는 복사하지 않는다.
2. 운영 실행 파일을 열고 intake_prod DB 비밀번호를 입력한다. 빈 DB에서만 웹 관리자 manager의 새 비밀번호를 두 번 입력한다. 웹 서버를 열기 전에 Flyway 초기화를 실행하고 시연용 operator와 uploader를 비활성화한다.
3. 기존 DB는 자동 마이그레이션하지 않는다. 이 실행기는 V20 전용이다. 기동 실패나 중단 시 DB를 삭제하지 말고 마이그레이션 기록과 계정 상태부터 확인한다. 다음 버전 배포 전 별도 백업과 복구 검증이 필요하다.
4. 재시작은 동일한 Windows 계정으로 한다. 메일 키는 `config\mail-key.dpapi`에 해당 계정으로 보호된다. 다른 PC에서 키 파일만으로 복구할 수 없으므로 메일 사용 전 복구 절차를 검증한다.
5. 두 주소의 첫 화면과 `/api/public/notices` 응답을 확인한다. 콘솔에서 Ctrl+C로 종료한다. 외부 공개와 실제 주문 처리는 위의 보안 검토와 모의 처리 기능 검증을 마친 후 진행한다.

### Windows 로그인 자동화

현재 운영 후보는 Windows 사용자 프로필의 `%LOCALAPPDATA%\NamdoProdOps`를 자동 실행 경로로 사용한다. 같은 계정에서 실행한다. 자동 기동용 app.jar, release.sha256, mail-key.dpapi는 수동 기동본과 일치해야 한다. 다음 배포 시 두 위치의 JAR와 검증한 해시를 함께 갱신한다. 기존 메일 키는 유지한다.

- 위 폴더에 scripts의 Prod-Ops.ps1, Save-ProdCredential.ps1, Register-ProdTasks.ps1, Setup-ProdBackup.cmd를 설치한다. 작업 등록 후 Setup-ProdBackup.cmd를 실행한다. 최초 인증 후 Windows 계정으로 암호화한 mysql.dpapi를 만들고 운영 기동 작업을 호출한 다음 백업과 검증을 실행한다. Backup verified 및 Server ready가 모두 나타나야 한다. 비밀번호 변경 시 기존 인증 파일을 별도 보호 경로에 보관한 후 다시 설정한다.
- Register-ProdTasks.ps1은 최초 1회 등록한다. NamdoProd-Start는 로그인 시, NamdoProd-Backup은 매일 02시, NamdoProd-Health는 5분마다 실행된다. 로그아웃 상태에서 동작하는 Windows 서비스는 아니다. 상태 점검은 공지 API의 JSON 응답을 확인해 Health.status에 기록한다. 외부 알림과 장애 시 자동 복구는 별도 구성한다.
- 백업은 `C:\NamdoServer\backups\institutional_prod`에 생성된다. .partial 파일은 사용할 수 없다. 자동 삭제 기능이 없으므로 여유 공간을 확인한다. 현재 계정으로 복호화하며 다른 PC에서의 재해 복구를 위해서는 별도 키 관리와 외부 백업이 필요하다.
- 복구 훈련 시 비어 있는 institutional_restore와 여기에만 권한이 있는 intake_restore를 준비한다. 같은 Windows 계정에서 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Prod-Ops.ps1 RestoreCheck`를 자동 실행 폴더 안에서 실행한다. 최신 백업의 무결성을 검사하고 별도 DB에 복원한 뒤 V20 기록을 확인한다. 복원본도 운영 데이터로 관리한다. 실제 업무 데이터 검증과 메일 키 복구도 별도로 확인한다.

### 인터넷 전환 전 확인

프록시 설정 폴더에 `scripts/pages/staff-denied.html`을 `pages/staff-denied.html`로 복사한다. Caddy 작업 디렉터리는 해당 프록시 설정 폴더여야 한다. 허용되지 않은 IP에서 관리자 페이지를 열면 403 안내 화면을 표시한다. 관리자 API는 별도 안내 HTML 없이 차단한다. 내부망에서 공인 주소로 접속할 때 공유기가 접속자 IP를 바꾸는 경우 서버 PC에서는 `http://127.0.0.1:8187/settings/staff`를 사용한다.

#### Cloudflare Tunnel을 선택한 경우

직접 포트포워딩 설정과 분리한다. 사용자 프로필의 `NamdoProdOps\proxy\tunnel`에 `Caddyfile.tunnel`과 `NamdoRoutes.caddy`를 두고, 이 폴더 전용 `admin-ip.caddy`에는 `client_ip 192.0.2.10 198.51.100.20` 형식으로 실제 허용할 공인 IP 두 개를 지정한다. 예시 주소는 교체한다. 유동 IP 변경 시 이전 주소의 허용도 해제한다.

터널에서 원본 Host를 유지하고 서비스는 `http://127.0.0.1:9080`으로 지정한다. 8187로 직접 전달하면 프록시 접근 제어가 적용되지 않는다. 로컬 프록시는 같은 PC의 cloudflared가 전달한 CF-Connecting-IP를 사용한다. 로컬 프로세스는 이 헤더를 임의로 설정할 수 있으므로 서버 PC 자체의 접근을 제한한다. 외부 HTTPS 강제 설정과 관리자 경로의 추가 접근 정책을 검증하고 실제 외부 접속을 시험한다. 9080을 LAN이나 인터넷에 개방하지 않는다. 이 설정 역시 공개 주문 등록을 차단한다.

#### 직접 포트포워딩을 선택한 경우

저장소의 `scripts/Caddyfile.preview`, `scripts/Caddyfile.staged`, `scripts/NamdoRoutes.caddy`를 사용자 전용 프록시 폴더에 복사한다. 같은 폴더에 Git에서 제외된 `admin-ip.caddy`를 만들고 `remote_ip 192.0.2.10 198.51.100.20`의 예시 주소를 실제 허용할 공인 IP로 교체한다. 유동 IP 변경 시 이전 주소도 제거한다. 이 구성은 공유기가 직접 포트포워딩하는 경우에만 사용한다.

로컬 검증은 해당 폴더에서 `caddy run --config Caddyfile.preview --adapter caddyfile`로 실행한다. 127.0.0.1의 9443 포트에서 내부 인증서를 사용하며 쓰기 요청을 거부한다. 공개 후보 설정은 `caddy adapt --config Caddyfile.staged --adapter caddyfile`로 변환만 검사한다. 공개 후보에서도 일반 사용자는 첫 화면, 주문 접수 화면, 정적 파일과 공지 조회만 가능하다. 외부 주문 등록은 아직 차단되어 있다.

#### 직접 연결한 운영 서버에서 신규 주문 접수

예약 작업 NamdoProd-Caddy는 사용자 프로필의 `NamdoProdOps\proxy\Caddyfile.live`를 읽는다. 신규 접수에 사용하는 `scripts/NamdoIntake.caddy`를 같은 폴더에 복사한다. 기존 설정을 백업하고 HTTPS 사이트의 `route` 안에서 `import NamdoRoutes.caddy` 바로 위에 `import NamdoIntake.caddy`를 추가한다. 운영 도메인에서 전송하는 JSON 요청만 허용한다. 상품 조회, 우편번호 확인, 주문 검증과 접수, 같은 세션의 접수증 확인이 가능하다. 이전 주문 조회·수정과 문의 API는 닫아 둔다.

설정 변경 시 해당 폴더에서 `caddy.exe validate --config Caddyfile.live --adapter caddyfile`을 실행하고 성공하면 예약 작업을 재시작한다. 접수를 중단하려면 접수 전 설정으로 복원한 뒤 같은 절차를 거친다. DB는 그대로 유지한다.

관리자가 환경설정 → 상품 게시에서 가격과 판매 가능 상품을 확인한 뒤 운영용 전체 목록을 게시해야 실제 주문이 가능하다. 게시 버전과 실제 판매 링크를 확인한다. 운영 DB에 시연용 상품이나 가상 주문을 넣지 않는다. 주문 관리에서 접수 건을 확인하며 실제 결제와 발송은 별도 처리한다.

#### 공개 전환 점검

1. 기존 DNS 레코드와 TTL을 기록한다. order 하위 도메인만 전환 대상으로 삼는다. HTTPS를 처리할 프록시 또는 터널과 접근 정책을 정한 뒤 공개 전에는 별도 테스트 주소로 검증한다.
2. 관리자와 테스트 화면은 외부에 노출하지 않는다. DB와 8187, 8188은 로컬 바인딩을 유지한다. 공개 API를 선별하고 주문 조회·수정 및 문의 조회에 본인 확인과 요청 제한을 적용한다.
3. 실제 주문 접수, 결제 처리 방식, 관리자 이관, 메일 발송, 주소 자료 설치 여부를 검수한다. 자동 기동, 분리 복원, 외부 백업, 장애 알림까지 확인한 뒤 전환한다. 장애 시 공개 경로를 차단하고 기존 DNS를 복원한다. 이미 접수된 주문은 보존한다.

## 준비

Docker Engine과 Compose를 실행한다. 프로젝트 루트에서 PowerShell을 사용한다. 각 환경에 서로 다른 DB 비밀번호와 32바이트 무작위 Base64 메일 키를 준비한다. 예시 키 생성:

```powershell
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes); [Convert]::ToBase64String($bytes) } finally { $rng.Dispose() }
```

`.env.example`을 `.env.test`와 `.env.production`으로 복사하고 각각의 값을 변경한다. 이 파일과 접근 권한을 서버 관리자가 안전하게 관리한다. Compose 환경변수는 컨테이너 관리 권한이 있는 사용자에게 노출될 수 있다. 키와 비밀번호를 로그·GitHub에 남기지 않는다. `NAMDO_MAIL_KEY`는 DB 복구 시 같은 값이 필요하므로 DB와 별도로 안전하게 백업한다.

## 테스트 환경

```powershell
Copy-Item .env.example .env.test
# .env.test의 TEST_DB_PASSWORD와 TEST_MAIL_KEY를 수정한다.
docker compose --env-file .env.test -p namdo-test -f compose.test.yaml up -d --build
docker compose --env-file .env.test -p namdo-test -f compose.test.yaml ps
```

서버 PC에서 http://127.0.0.1:8188/ 에 접속한다. 샘플 주문 자동 생성은 H2 시연 전용이므로 MySQL 테스트 환경에는 적용되지 않는다. 테스트 데이터만 사용한다.

## 운영 후보 환경

운영 환경은 테스트를 통과한 동일한 이미지를 `PROD_IMAGE`에 지정한다. 아래는 같은 PC에서 수동으로 태그를 부여하는 예시다. 다른 서버를 쓴다면 이미지를 비공개 레지스트리에 올리고 digest로 지정하는 배포 절차를 별도로 구성한다.

```powershell
docker tag namdo-institutional:test namdo-institutional:release-1
Copy-Item .env.example .env.production
# PROD_IMAGE=namdo-institutional:release-1 및 PROD_DB_PASSWORD, PROD_MAIL_KEY를 수정한다.
docker compose --env-file .env.production -p namdo-production -f compose.production.yaml up -d
docker compose --env-file .env.production -p namdo-production -f compose.production.yaml ps
```

서버 PC에서 http://127.0.0.1:8187/ 에 접속한다. 이미지는 버전 태그 또는 digest를 사용하며 기존 태그를 덮어쓰지 않는다. 두 환경은 서로 다른 Compose 프로젝트와 DB 볼륨을 사용한다. 기본 포트가 충돌하면 각 환경 파일의 포트를 변경한다. MySQL 포트는 호스트에 공개하지 않는다.

현재 기본 계정이 초기 마이그레이션에서 만들어지므로 운영 후보 DB에도 생성된다. 실제 운영 전 초기 관리자 생성·기본 계정 제거와 운영용 인증을 구현하고 검증해야 한다. 현재 예시는 외부에 공개해서는 안 된다.

## 데이터와 백업

Compose `down`은 기본적으로 볼륨을 유지하지만 `down -v`는 볼륨을 삭제한다. 운영 볼륨에 이 옵션을 사용하지 않는다. 볼륨은 백업이 아니므로 별도 저장소에 암호화된 DB 백업을 보관하고 주기적으로 별도 환경에서 복구한다. 업로드된 결제 증빙 등 DB에 저장된 자료와 메일 키의 복구도 함께 검증한다. MySQL 최초 생성 시에만 `MYSQL_PASSWORD`가 적용된다. 이후 환경 파일만 수정해도 기존 DB 계정 비밀번호는 바뀌지 않으므로 DB 계정 변경과 앱 설정을 함께 조정해야 한다.

`src/main/resources/db/migration`의 Flyway 마이그레이션은 기동 시 적용된다. 배포 전 백업하고 기존 마이그레이션을 수정하지 않는다. 앱 이미지만 롤백해도 DB 스키마는 되돌아가지 않는다. 현재 우편번호 정밀 색인은 이미지에 포함되지 않아 없는 경우 5자리 형식만 확인한다. 정밀 검수가 필요하면 색인 파일을 안전하게 준비하고 읽기 전용 마운트 및 경로를 별도로 구성한다.

## GitHub Actions

`.github/workflows/ci.yaml`은 push, PR, 수동 실행에서 프런트엔드 빌드, Java 테스트·패키징, 이미지 빌드, 격리된 MySQL 8.4와 앱 기동 및 API 확인을 수행한다. CI의 DB와 키는 임시 테스트 전용이다. 브라우저 전체 검수와 운영 자동 배포는 아직 포함하지 않는다. 저장소 생성 후 기본 브랜치 보호 및 CI 통과 조건은 GitHub에서 별도 설정한다.
