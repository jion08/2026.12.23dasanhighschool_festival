# FESTIVAL GUIDE · GitHub Pages 버전

서버 설치 없이 GitHub Pages(HTTPS) + Firebase Realtime Database로 운영하는 PWA입니다.
Firebase 정보를 채우기 전에는 로컬 체험 모드로 사용할 수 있습니다. 체험 데이터는 연결된 Firebase로 자동 이관되지 않으므로 필요한 경우 JSON 백업 → 복원을 이용하세요.

## 1. Firebase 설정

1. [Firebase Console](https://console.firebase.google.com/)에서 축제 전용 프로젝트를 만듭니다.
2. 프로젝트 설정 > 일반 > 내 앱에서 웹 앱(</>)을 추가합니다. Firebase Hosting은 필요 없습니다.
3. 웹 앱에 표시되는 `firebaseConfig` 값들을 `firebase-config.js`의 같은 이름 항목으로 복사합니다.
4. Build > Realtime Database > 데이터베이스 만들기를 선택합니다. 잠금 모드로 시작합니다.
5. Realtime Database에 표시된 데이터베이스 URL 전체를 `databaseURL`에 복사합니다.
6. Build > Authentication > 시작하기 > Sign-in method에서 이메일/비밀번호를 활성화합니다.
7. Authentication > Users > 사용자 추가에서 **관리자 이메일/비밀번호**를 직접 등록합니다.
8. 해당 사용자의 User UID를 복사해 `firebase-config.js`의 `adminUid` 값에 입력합니다.
9. `database.rules.json`의 REPLACE_WITH_ADMIN_UID를 동일한 UID로 바꿉니다.
10. Realtime Database > Rules(규칙)에 수정한 JSON 전체를 복사하고 게시합니다.
11. 필요한 경우 Authentication > Settings > Authorized domains에 `사용자이름.github.io`를 추가합니다.

웹 앱 구성값과 UID는 공개 식별자입니다. 서비스 계정 JSON, 관리자 비밀번호나 비밀키를 파일에 적거나 GitHub에 올리지 마세요.
이 규칙은 공개 안내판에 필요한 데이터 읽기를 허용하되, 특정 관리자 UID만 수정할 수 있도록 제한합니다. 공개 데이터에는 자리 이름, 배치, 시작 시각 및 이용 기록이 포함되므로 개인정보·학생 이름·연락처 등을 기록하면 안 됩니다.
이 규칙은 축제 전용 데이터베이스를 위한 것입니다. 다른 기능이 있는 기존 프로젝트 규칙을 통째로 덮어쓰지 마세요.

## 2. GitHub Pages 배포

1. GitHub에서 새 저장소를 생성합니다(예: festival-guide).
2. 이 ZIP을 압축 해제한 뒤 **폴더 안의 파일과 icons 폴더**를 저장소 루트에 업로드합니다. index.html이 최상단에 있어야 합니다.
3. 저장소 Settings > Pages > Build and deployment에서 Deploy from a branch를 선택합니다.
4. Branch: main, folder: /(root) 선택 후 Save.
5. 배포가 끝나면 GitHub가 표시하는 HTTPS 주소에 접속합니다.

예시:
- 안내판: https://사용자이름.github.io/festival-guide/
- 관리자: https://사용자이름.github.io/festival-guide/admin.html (또는 /#admin)

실제 계정·저장소 이름에 맞춰 바꿔야 합니다. GitHub Pages의 주소가 프로젝트 경로 아래여도 작동하도록 파일 경로를 상대 경로로 설정했습니다.

## 3. 첫 실행 및 설치

- 관리자 주소를 열고 Firebase Authentication에 등록한 이메일·비밀번호로 로그인합니다.
- 상단 Firebase 실시간 연결 상태를 확인합니다. 최초 사용 시 "초기 데이터 등록"을 클릭합니다.
- 토스프론트 Chrome에서 안내판 링크를 열고 메뉴 > 앱 설치 또는 홈 화면에 추가를 선택합니다.
- 하단 전체 화면 버튼으로 안내판을 전체 화면으로 표시할 수 있습니다.
- 같은 주소를 휴대폰·PC 등에서 열면 Firebase로 자리 현황이 동기화됩니다.
- 오프라인인 안내판은 마지막 저장 상태를 표시하며 실시간 데이터는 갱신되지 않습니다. Firebase 연결이 끊어지면 관리자 변경은 제한됩니다.
- 브라우저와 기기 환경에 따라 설치 가능 여부가 달라질 수 있습니다.

## 4. 관리자 기능

- 자리 운영: 좌석 터치 → 빨간색 및 타이머 시작 → 재터치 종료.
- 배치 편집: 자리 추가, 복제, 삭제, 드래그 이동, 크기 변경; 가벽 추가 및 위치/크기 편집.
- 안내판 설정: 구역명, 가격, 방향, 좌석 종류 수정; 남은 자리 수 또는 여유/혼잡 모드 선택; 좌석 종류별 자동/여유/혼잡 지정.
- 기본 자동 혼잡 기준 70%, 화면 전체 1.5초 페이드, 자동 전환 간격 8초. 변경 가능.
- JSON 백업 및 복원, CSV 이용 기록 내보내기.
- 두 관리자가 동시에 변경하면 먼저 저장한 쪽의 상태를 유지하고 다른 쪽은 재시도하라는 안내가 표시됩니다.

## 공식 문서

- Firebase 웹 앱 설정: https://firebase.google.com/docs/web/setup
- Realtime Database 보안 규칙: https://firebase.google.com/docs/database/security
- 이메일/비밀번호 인증: https://firebase.google.com/docs/auth/web/password-auth
- GitHub Pages: https://docs.github.com/pages
