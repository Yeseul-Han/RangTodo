# 랭 투두 (RangTodo) — 데스크탑 시간표 위젯

> 12-08에 "TimeTable"에서 이름을 바꿨다. 화면 이름 = **랭 투두**(창 제목·트레이·설치 화면 설명), 영문 = **RangTodo**(`productName`: 설치 파일·시작 메뉴·설치 폴더). 내부 이름은 그대로: identifier `com.timetable.widget`(= 저장 폴더, 바꾸면 사용자 데이터를 못 찾음), Cargo 패키지·개발 exe `timetable`, npm 패키지 `timetable`.

윈도우 바탕화면에 띄워두는, 꾸밀 수 있는 **주간 루틴 + 할일** 위젯. 할일을 목록에 적고 주간 시간표 칸으로 끌어다 놓고, 하면 체크한다. 대학 시간표처럼 블록을 끌어서 추가·이동·늘이고, 잠금으로 확정하고, 색 팔레트와 이미지 스티커로 꾸민다. 캘린더(특정 날짜 일정·예외)는 만들지 않는다.

**세션 시작 시 반드시 읽을 것**
- [docs/ROADMAP.md](docs/ROADMAP.md) — 진행 상황 체크리스트. 어디까지 했고 다음에 뭘 할지
- [docs/DECISIONS.md](docs/DECISIONS.md) — 사용자와 합의한 제품 결정사항과 그 이유
- `docs/PRIVATE.md` — 사용자 개인 메모 (**git에 안 올림**, `.gitignore`). 배포 대상·홍보·판매·가격 같은 사업 계획은 **여기에만** 적는다. DECISIONS·ROADMAP·커밋 메시지에 쓰지 않는다 (사용자 요청 12-08: 저장소를 나중에 공개할 수 있음)

사용자는 세션을 자주 초기화하며 작업한다. **이 문서들이 유일한 인수인계 수단이다.**

## 문서 관리 규칙 (중요)

- 작업 단계를 하나 끝내면 **같은 턴 안에서** `docs/ROADMAP.md`의 체크박스와 "현재 상태" 섹션을 갱신한다.
- 사용자가 기능, 디자인, 동작에 대해 새로 결정하거나 기존 결정을 바꾸면 `docs/DECISIONS.md`에 날짜와 함께 기록한다. 바뀐 결정은 지우지 말고 취소선과 함께 새 결정을 적는다.
- 새 규칙이나 함정(예: 윈도우에서만 생기는 버그와 해결법)을 알게 되면 이 파일의 "알려진 함정" 섹션에 추가한다.
- 아키텍처가 바뀌면(파일 이동, 새 모듈) 아래 "구조" 섹션을 갱신한다.

## Git 규칙

- 사용자가 git 백업을 요청했다 (2026-12-07). **로드맵 항목 하나를 끝내고 `npm run build`가 통과하면** 문서 갱신까지 포함해 `main` 브랜치에 커밋한다. 이건 사용자가 미리 허락한 것이므로 따로 묻지 않는다.
- 커밋 메시지는 한국어 한 줄 요약 + 필요하면 본문. 예: `2단계: 블록 드래그 이동 구현`
- 빌드가 깨진 상태로는 커밋하지 않는다.
- 원격 저장소: GitHub `Yeseul-Han/RangTodo` (**private**, 12-08 소스 백업용으로 만듦, 처음 이름 TimeTable, `origin`). push는 사용자가 요청할 때만 한다. 공개 여부는 사용자가 정한다 (`docs/PRIVATE.md`).

## 기술 스택

- **Tauri 2** (Rust) — 창, OS 기능, 파일 저장. 사용자는 Rust 작업을 좋아하므로 OS 쪽 기능은 Rust로 구현해도 좋다.
- **React 19 + TypeScript + Vite** — 화면
- **lucide-react** — 아이콘
- 스티커 이동·확대·회전은 라이브러리 없이 포인터 이벤트로 직접 구현했다 (`Stickers.tsx`)

## 명령어

```powershell
npm run tauri dev      # 개발 실행 (프론트 수정은 바로 반영)
npm run build          # 프론트 타입체크 + 빌드
cargo build            # src-tauri 에서 Rust 컴파일 확인
npm run tauri build    # 설치 파일(.exe/.msi) 생성
```

**배포**: 버전은 `tauri.conf.json`·`package.json`·`src-tauri/Cargo.toml` 세 곳을 같이 올린다. 결과는 `src-tauri/target/release/bundle/nsis/*-setup.exe`(나눠 주기용)와 `msi/`. 코드 서명이 없어 처음 실행 때 SmartScreen 경고가 뜬다. 개발 버전과 설치 버전은 identifier가 같아 같은 저장 파일(`%APPDATA%\com.timetable.widget`)을 쓴다.

작업 후에는 최소한 `npm run build` 가 통과하는지 확인한다. 화면 변경은 앱을 실행해 확인한다.
- **화면 검수 때 꼭 볼 것 (사용자 당부)**: 접힌 창(약 300px)처럼 좁은 창, 오전/오후 표시, 글자 크기 키움에서 글자·툴팁·탭 이름이 잘리거나 넘치지 않는지. 버튼마다 툴팁을 올려 보고, 목록 줄의 정렬(아이콘·시간이 한 줄로 서는지)도 본다. 새 기본 스타일·팔레트면 모든 스타일에서 본다.
- **테스트 도구는 [scripts/dev/](scripts/dev/README.md)에 있다** (캡처 `snap.ps1`, 자르기 `crop.ps1`, 흰 창 `whitebg.ps1`, 크기 `resize.ps1`, 최소화 확인 `winstate.ps1`, CDP `cdp/eval.mjs`·`drag.mjs`·`hover.mjs`). 스크래치패드에 새로 만들지 말고 이걸 쓰고, 고치거나 새로 만들면 여기에 둔다.
- 스크린샷만 필요하면: `scripts/dev/snap.ps1` (PowerShell + System.Drawing, 창 제목 "랭 투두"로 찾기). DPI 인식(`SetProcessDPIAware`)을 켜지 않으면 좌표가 어긋나 잘린다.
- 드래그 같은 상호작용 테스트는 computer-use 도구로 한다. `request_access`에 앱 이름 `timetable.exe`(개발 모드)를 넘겨야 한다 (창 제목으로는 못 찾음). 위젯이 4K 모니터에서 작게 보이므로 `zoom`으로 확대해서 좌표를 계산한다. 드래그는 `left_mouse_down` → `mouse_move` 여러 번 → `left_mouse_up`.
- 개발 모드에서 위젯을 클릭하고 F5를 누르면 페이지가 새로고침되어 저장본 불러오기를 확인할 수 있다.
- 화면만 빠르게 보려면 내장 브라우저로 `http://localhost:1420`을 연다. `src/devStub.ts`가 개발 모드에서 Tauri API를 가짜로 채워서 일반 브라우저에서도 렌더링된다 (저장은 안 됨, 예시 데이터로 시작). 창 크기는 980x600으로 맞춘다.

## 구조

```
scripts/dev/              테스트 도구 (README 참고, 앱에는 안 들어감)
src/
  main.tsx                진입점. devStub을 가장 먼저 import
  devStub.ts              개발 모드 + 일반 브라우저일 때만 Tauri API 가짜 객체를 채움
  App.tsx                 앱 상태의 중심: 할일(실행 취소 기록 포함), 루틴 보관함, 테마, 고정, 잠금, 보기(주/하루),
                          오늘 날짜(자정 넘김 처리), 저장, 단축키, 포커스·앞으로 올리기, 체크 반짝임,
                          목록→그리드 끌어놓기, 할일 복사·붙여넣기(copy/cut/paste 이벤트, taskClip), 편집 창·메뉴·패널 열기. 상단 바와 하단 바도 여기
  App.css                 모든 스타일. 테마 레이어 → 기본 → 위젯 틀 → 그리드 → 편집 상호작용 → 할일 패널 → 대화상자 → 메뉴 → 반짝임
  types.ts                Task, Slot, Block, ThemeSpec, ThemeSlot, Sticker, Palette, GridSettings 타입
  themes.ts               스타일 목록(STYLES: 기본(id "paper")·유리·노트(id "diary", 줄노트·포스트잇)·팝, 설명), 스타일별 팔레트(STYLE_PRESETS, 첫 번째가 기본),
                          4색 → 전체 팔레트 계산(resolvePalette, 스타일별 대비 목표 CONTRAST), applyTheme(), opacityOf, radiusOf
  sampleData.ts           첫 실행 때만 쓰는 예시 할일(SAMPLE_TASKS)과 루틴 보관함 "예시 루틴"(배포용, EXAMPLE_ROUTINE)
  components/
    TimeGrid.tsx          시간 그리드 (columns 7개 = 주간, 1개 = 하루) + 포인터 상호작용
                          (드래그 생성·이동·위아래 리사이즈, 더블클릭, 우클릭, 체크 버튼, 목록으로 끌어내기)
    TaskPanel.tsx         오른쪽 할일 목록 (주간: 지난 일/오늘/이번 주/언젠가 묶음(제목 눌러 접기, panel.collapsed), 끝낸 일은 제자리에 취소선, 하루 보기: 그날 TODO(dayTodo).
                          추가, 체크, 지우기, 접기, 너비 조절, fill = 시간표 접기 때 전체 너비)
    Sparkles.tsx          체크 반짝임 효과 (useSparkles + SparkleLayer)
    BlockEditor.tsx       할일 편집 대화상자 (제목, 요일·시간(칸에 있을 때만), 색, 매주 반복, 메모)
    BlockMenu.tsx         블록 우클릭 메뉴 (편집, 복제, 매주 반복 켜기/끄기, 색, 시간표에서 빼기, 삭제)
    SlotPanel.tsx         루틴 보관함 패널 (반복 할일 묶음 저장·불러오기, 맨 아래 할일 전부 지우기)
    Stickers.tsx          스티커 좌표(StickerGeom, stickerBox/placeBox/stickerToCurrent/legacySticker), 스티커 그리기(StickerLayer: back = 블록 뒤, front = 맨 앞, 스크롤 중 칸 스티커 잘라냄),
                          편집 손잡이(StickerFrames: 끌기 이동, 모서리 크기, 위 손잡이 회전, 휠), 이미지 URL 캐시
    StickerBar.tsx        스티커 편집 중 하단 바 (스티커 추가, 기본 스티커 고르기(BasicPicker: 색 + 모양), ? 도움말, 반전, 투명도, 블록 뒤로/앞으로, 삭제, 전부 지우기(지금 보기만), 완료)
    StickerMenu.tsx       스티커 우클릭 메뉴 (맨 앞/앞/뒤/맨 뒤 = 배열 순서, reorderSticker), 삭제
    SettingsPanel.tsx     설정 패널 (시간 범위, 스냅, 오전/오후, 윈도우 시작 시 실행, 창 크기 기본으로, 사용법 보기)
    ConfirmDialog.tsx     "정말 …하시겠어요?" 확인 창. App이 confirmReq 하나를 들고, 패널들은 ask(req)로 요청
    Toast.tsx             토스트 알림(useToast + Toast, 하단 가운데에 잠깐), 이름 바꾸기 칸(RenameableName: 더블클릭·우클릭)
    Tutorial.tsx          사용법 투어 (CSS 선택자로 요소를 찾아 스포트라이트, 카드는 placeCard로 그 옆에. 첫 실행 때 한 번 + 설정에서)
    TimeInput.tsx         24시간 시간 입력칸 (normalizeTime)
    ThemePanel.tsx        꾸미기 패널 (탭: 테마 / 배경 / 글자 / 테마 보관함 — THEME_TABS, 내부 id color/back/text/mine. 테마: 스타일·팔레트·색 직접 고르기·배경색·투명도·모서리,
                          배경: 배경색·사진·가림·초기화, 글자: 글자색·테두리(자동/켜기/끄기)·테두리색·글꼴 검색·크기 −/+(10%)·초기화,
                          테마 보관함: 최근 3개 + "전체" 목록 창, 최대 30개, 이름 바꾸기)
  hooks/
    useHistory.ts         실행 취소/다시 실행이 되는 상태
  lib/
    time.ts               시간 계산·표시 (formatTime = 화면용(12/24시간 설정 따름), formatHHMM = 저장·입력값, formatRange, hourLabel,
                          normalizeTime(오전/오후·am/pm도), parseTime, snapTo, mondayOf, DAY_NAMES). App이 렌더마다 setClock12 호출
    layout.ts             겹치는 블록 나란히 배치 계산
    fonts.ts              추천 글꼴, 설치 여부 확인(fontInstalled: 캔버스 너비 비교), listFonts(Rust list_fonts + 확인)
    tooltips.ts           data-tip 툴팁 방향: 마우스를 올릴 때 너비를 재서 창·패널 안에 들어가는 쪽으로(data-tip-side, --tip-max). main.tsx에서 설치
    basicStickers.ts      기본 스티커 (테이프·별·하트 등 캔버스로 그려 PNG File로, 색은 고른 대로)
    backgrounds.ts        배경 사진: 기본 사진(BG_PRESETS: 밤하늘·은하수·노을·새벽 안개·파도·맑은 하늘, 캔버스로 그림. 실사 src + credit도 가능), useImageUrl, 평균색(averageColor),
                          없어진 기본 사진을 쓰던 테마는 사진만 뺌(withKnownImage)
    color.ts              색 계산 (HEX↔RGB↔HSL, 섞기, WCAG 대비, ensureContrast)
    tasks.ts              할일 모델. 이번 주 상태(체크, 놓임, 지난 일)는 저장하지 않고 계산한다. 모든 수정은 여기 순수 함수로
    storage.ts            저장 형식(SavedState v9), v1~v8 변환, Rust 저장 명령 호출, 스티커 파일 저장·읽기·정리
src-tauri/
  tauri.conf.json         창 설정 (테두리 없음, 투명, alwaysOnBottom, 980x600)
  capabilities/default.json  프론트에서 쓰는 창 API 권한 목록
  src/lib.rs              Tauri 진입점 + load_state / save_state, save_sticker / read_sticker / prune_stickers, list_fonts(글꼴 레지스트리), quit_app(✕ 종료) 명령,
                          sample_behind(위젯 뒤 화면을 48×30으로 줄여 돌려줌, GDI), 창 모서리 네모(DWM, 시작 때),
                          트레이 아이콘(열기·종료), 창 위치 저장(window-state 플러그인 + 이동 시 저장), 자동 실행 플러그인
                          (%APPDATA%\com.timetable.widget\state.json, 임시 파일에 쓰고 교체, 직전 저장본은 state.backup.json.
                          스티커 이미지는 같은 폴더의 stickers\<uuid>.<확장자>. 안 쓰는 파일은 7일 지나야 시작할 때 지운다)
```

## 코드 규칙

- **색은 컴포넌트에 하드코딩하지 않는다.** 모든 색은 CSS 변수로만 쓴다.
  - 팔레트 변수: `--c-text`, `--c-sub`, `--c-accent`, `--c-surface`, `--b0`~`--b3`(블록 색). `themes.ts`의 `applyTheme()`가 설정한다.
  - 테마는 `ThemeSpec`(스타일 + 색 4개)으로 저장하고, 글자·강조·바탕색은 `resolvePalette()`가 매번 계산한다. 내장 프리셋만 `text`/`accent`를 직접 지정할 수 있고(그래도 대비 미달이면 밀어 올림), 사용자가 색을 바꾸면 지정값은 빠진다.
  - **글자 대비 (WCAG AA, 사용자 요청 2026-12-08)**: 모든 스타일·팔레트에서 **글자라면 전부**(보조 글자, 개수, 입력칸 안내 문구 포함) 실제 바탕 대비 **4.5 이상**. 체크 원·선 같은 물체는 엄격한 기준 없음(`CONTRAST.ink` 1.4, 회색만 3.5). 목표는 `themes.ts` `CONTRAST`(스타일별 text/sub/ink)와 `ACCENT_CONTRAST`(강조색도 글자로 쓰이므로 4.5). 글자에 `opacity`를 걸어 흐리게 하지 않는다(대비가 깎임) — 연하게 하려면 `--c-sub`를 쓴다. 비활성(disabled) 버튼만 예외. "실제 바탕"을 잘 잡을 것: 노트 블록은 바탕(surface)이 아니라 포스트잇 색(`NOTE_PAPER`에 블록 색 62%) 중 가장 어두운 것 기준. 흐리게 하는 효과(opacity)도 글자 대비를 깎으니 계산에 넣는다(지난 일 블록 0.8).
  - **새 스타일·팔레트를 넣으면** 브라우저 미리보기 콘솔에서 `import("/src/themes.ts")`로 모든 프리셋의 `resolvePalette` 결과를 돌려 글자·보조·강조 대비를 숫자로 확인한다. 눈으로만 보지 않는다.
  - 위젯 뒤 화면 맞춤: 투명도 < 0.9·사진 없음·글자색 자동이면 App이 2초마다 `sample_behind`로 화면을 재서(`readUnder`, 블록·패널 등 불투명한 부분 칸은 뺌) `Under{tone, busy}`를 `applyTheme(spec, under)`에 넘긴다. `resolvePalette`의 `backdrop`이 그 색이 된다. 휘도 차 0.04 미만은 무시(깜빡임 방지).
  - 글자 크기(`ThemeSpec.fontScale`): `.widget > header/main/footer`에 `zoom: var(--zoom)`, 그 안은 `--fs: 1`. 팝업(.panel·.menu 등, 화면 좌표로 놓임)은 확대하지 않고 `font-size: calc(Npx * var(--fs, 1))`로 글자만 키운다. **새 font-size도 이렇게 쓴다.** App의 레이아웃 계산(`winW`)은 화면 너비 / zoom, 창 크기를 정할 땐 × zoom. 확대된 영역 안에서 마우스 px로 크기를 계산하면 `uiZoom()`으로 나눈다.
  - 모서리: `ThemeSpec.radius` px(0~40, 0 = 네모). `--radius`(창), `--ctl-radius`(버튼·입력칸, 조금 작게), `--block-r`(블록). 새 둥근 요소는 App.css의 `--ctl-radius` 목록에 넣는다.
  - 사용자 지정 값: `--idle`(배경 불투명도, 테마 패널에서 조절, 모든 스타일. 유리 기본 30%, CSS엔 최소 1%), `ThemeSpec.textColor`(사용자 글자색, 대비 보정 없이 그대로), `--radius`, `--font`, `--c-on-accent`도 `applyTheme()`가 설정한다. 0.75 미만이면 위젯에 `is-sheer`(글자 테두리).
  - 구조 변수: `--panel-bg`, `--line`, `--block-bg` 등. `App.css` 맨 위에서 `:root[data-style="..."]` 스타일별로 팔레트 변수를 조합해 정의한다.
  - 스타일 id와 화면 이름이 다르다: `paper` = "기본"(첫 실행 기본, `DEFAULT_THEME`), `diary` = "노트"(7.26엔 "종이". 줄 노트 + 포스트잇 블록, 바인더 구멍은 `.widget::before`이고 상·하단 바와 내용은 구멍 오른쪽부터 시작(왼쪽 여백 넓힘), 기본 모서리 0). 저장된 테마 때문에 id는 바꾸지 않는다.
  - 체크 원 "톡" 애니메이션은 CSS가 아니라 App `toggleDone`의 `element.animate` (CSS animation은 다시 그려질 때마다 재생돼서 보기 전환 때 튀었음).
  - 새 스타일(테마)을 추가할 때는 `ThemeStyle` 타입, `STYLES`, `STYLE_PRESETS`, `DEFAULT_IDLE`/`DEFAULT_RADIUS`, `CONTRAST`에 넣고, `--pop-bg` 정의 목록(`:root[data-style="paper"], [diary], [pop]`)에도 넣고 `App.css`에 `:root[data-style="..."]` 블록을 추가한다.
  - 글자색은 세 벌: `--c-text/--c-sub`(위젯 위, 사진+가림 기준 `backdrop`), `--pop-text/--pop-sub`(팝업·입력칸·툴팁, 배경색 기준), `--block-text/--block-sub`(블록 안). 팝업류는 App.css에서 `--c-text`를 `--pop-text`로 덮어쓴다. **새 팝업 요소를 만들면 그 목록(.panel, .dialog, .menu, .field …)에 넣는다.** 대비가 모자라면 `data-halo`로 글자 테두리. `ThemeSpec.outline`("on"/"off", 없으면 자동)이 이를 덮어쓰고 `data-outline="off"`면 은은한 빛도 끈다. 테두리 색은 `ThemeSpec.outlineColor`(사용자가 고르면 outline도 "on"), 없으면 팔레트의 가장 어두운/밝은 색.
  - 팝 스타일 블록 글자색은 `--b0-on`~`--b3-on`(블록 색 위에서 흰색/검정 중 대비 좋은 쪽).
  - 체크 원·블록 왼쪽 줄은 `--bk`(목록 = `--bN-w`, 블록 = `--bN-k`, 무채색만 대비 3.5로 밈)와 체크 표시색 `--bk-on`. 블록 채우기(팝·노트)는 계속 `--bc`.
  - `--btn-bg`(버튼·칩·호버 바탕): 유리·투명 위젯에선 글자색 덧칠, 팝업 안은 팝업 글자색 기준으로 다시 정의.
- **시간 표시**: 화면에는 `formatTime`/`formatRange`, 입력칸 값·저장에는 `formatHHMM`(항상 "HH:MM"). `GridSettings.clock12`가 오전/오후 표시.
- 시간 눈금(`.time-label`)은 모두 그 시각 선에 가운데를 맞춘다. 오전/오후 표시(`.time-half`)가 붙은 눈금은 선이 "오전"과 숫자 사이를 지난다. 첫 눈금이 잘리지 않게 `.week-body` 위쪽 여백(24시간 7px, 오전/오후 11px = `.week.is-12h`).
- **배경 사진**: `ThemeSpec.image` = "preset:<id>" 또는 스티커 폴더 파일 이름, `imageVeil` = 바탕색 덮기. `.widget-bg`(App)가 그리고 투명도(`--idle`)를 따른다. 파일 정리(prune) 때 테마·내 테마의 사진 파일도 남긴다.
- **시간 표현**: 자정부터의 시간(소수). `9.5` = 09:30. 자정을 넘기면 24 이상으로 이어간다 (`25` = 다음 날 01:00). 표시할 때는 `formatTime()`을 쓴다.
- **요일**: `0` = 월요일 … `6` = 일요일.
- **할일 수정은 반드시 `lib/tasks.ts` 함수로** 한다 (`addTask`, `placeTask`, `unplaceTask`, `toggleDone`, `updateTask`, `deleteTask`, `clearDone`, `duplicateTask`).
  - `Task.repeat = true`(루틴): `slot`이 있으면 매주 그 칸에 나온다. 체크는 `doneWeek === 이번 주`일 때만이라 월요일이 되면 자동으로 풀린다.
  - `repeat = false`(한 번): `slot` + `week`가 이번 주일 때만 칸에 나온다. 체크하면 다음 주에도 완료로 남아 "완료 지우기" 전까지 목록(언젠가)에 있다. "완료" 묶음은 없다(12-08) — 끝낸 일은 원래 묶음에서 취소선. 지난 주에 놓였던 안 한 일은 칸에서 빠지고 목록 "지난 일"로 간다.
  - 주가 바뀔 때 데이터를 고치는 작업(rollover)은 없다. 전부 `weekKey`와 오늘 요일로 계산한다 (`isDone`, `isPlaced`, `gridItems`, `groupTasks`).
- 주는 월요일 날짜 문자열 `weekKey()` ("2026-12-07")로 구분한다.
- 블록 위치는 그리드 높이 대비 **퍼센트**로 계산해서 창 크기가 바뀌어도 맞게 늘어나게 한다. 한 시간이 `MIN_HOUR_PX`(28px)보다 작아지면 `.week-scroll`이 스크롤된다.
- 시간표 스티커는 `unit: "cell"`: x = `.day-cols` 너비 비율, y = 시각(소수), w = px. `geom.cols`(요일 열 상자, 스크롤 따라 움직임)·`hours`·`clip`(스크롤 중 보이는 범위)을 App이 잰다(스크롤 이벤트에도). 목록 스티커는 아래 px.
- 스티커 좌표(목록): 시간표 위로 넘어가지 않는 목록 스티커는 `unit: "rel"`(x = 목록 너비 비율, y = 콘텐츠 높이 비율, w = px, 창 크기 따라 위치만 따라감, `insideList`). 넘어가면 `unit: "px"`:  `area`(grid/list) 영역 왼쪽에서 x, 콘텐츠 영역(상·하단 바 사이) 위에서 y, 너비 w 모두 px (창 크기를 바꿔도 고정). `unit`이 없는 예전 스티커는 영역 너비 대비 x·w, 콘텐츠 높이 대비 y이고 그 보기가 화면에 나오면 `upgradeStickers`가 px로 바꾼다. App이 ResizeObserver로 `geom`을 재서 넘긴다. `view`(week/day)별로 따로 보인다 (`stickerView` = 보이는 보기. 접어도 같은 보기, 목록 스티커만 보임. 예전 "fold" 스티커는 불러올 때 `unfoldStickers`가 week로).
- 창 너비: 시간표 최소 너비(`GRID_MIN`)를 지키도록 목록 너비를 줄이고, 그래도 자리가 없으면 목록을 띠로 접어 보인다(`listSqueezed`, 저장값은 안 바꿈). 창 최소 크기는 `tauri.conf.json`의 260x320 하나뿐 (시간표 접기 때문에 작게).
- 새 창 API를 쓰면 `src-tauri/capabilities/default.json`에 권한을 추가해야 한다 (안 하면 조용히 실패한다).
- UI 문구는 한국어. 짧고 담백하게.
- 스티커 편집 모드(`stickerMode`) 중에는 그리드와 할일 목록을 잠금처럼 막는다 (`locked || stickerMode`). Ctrl+Z/Y와 Delete는 스티커에 적용된다 (스티커는 할일과 따로 `useHistory`).
- 스티커 레이어는 마우스를 받지 않는다(`pointer-events: none`). 편집은 편집 모드의 `StickerFrames`에서만 한다.
- 쌓는 순서(12-08): `main`은 쌓임 맥락(z-index)을 만들지 않는다. 그래서 그 안 요소가 위젯 전체 순서에 끼어든다: 그리드 선·오늘 칸 바탕(auto) < 블록 뒤 스티커(1) < 블록·요일 머리·시간 눈금·할일 목록·현재 시각 선(2) < 앞 스티커(5) < 패널(25) < 마우스 올린 상·하단 바(28, 툴팁이 패널 위로). **main 안에 새로 위치 지정(position) 요소를 넣으면 z-index를 정해 준다** (안 주면 블록 뒤 스티커 아래로 깔린다).
- Alt를 누르고 있으면(`altHeld`, 키보드 또는 마우스 이벤트 altKey) 스티커 편집 모드가 켜지고(`altModeRef`), 떼면 꺼진다(끌기 중이면 끝난 뒤). 버튼으로 켠 모드는 Alt와 상관없다. 우클릭 메뉴는 편집 모드에서만.
- 스티커 편집 틀은 그리는 순서(`drawOrder`: 블록 뒤 → 앞)로 놓고, 누를 때 `pick`이 그 점에 실제로 그려진 맨 위 스티커를 고른다(투명 여백은 통과).
- 엿보기: App의 `onPointerMove`가 마우스 아래 `.block`/`.task` 상자(`peekRect`)를 앞 `StickerLayer`에 넘기고, `covers()`가 그림 알파값(`alphaMask` 캐시)으로 실제로 덮는지 보고 투명하게(`PEEK_FADE`).
- ~~잠금 상태(`locked`)일 때는 편집을 막는다~~ → 7.7에서 잠금 버튼을 없앴다. `App.tsx`의 `locked`는 항상 `false`인 상수로 남아 있다 (편집 막는 코드는 스티커 편집 모드 `stickerMode`와 함께 쓰이므로 유지). 오른쪽 아래 자리는 고정(📌) 버튼.
- 대화상자·메뉴·패널 배경은 `--pop-bg`, 입력칸은 `--field-bg`. **새 스타일에도 반드시 정의한다** (팝에 빠져서 창이 투명하게 뜬 적 있음).
- 버튼 설명은 `title` 대신 `data-tip="짧은 말"` (CSS 툴팁, 0.35초 뒤 표시). 한두 단어로 짧게. 여는 방향은 `lib/tooltips.ts`가 정하므로 CSS로 좌우를 고정하지 않는다(세로 방향만 CSS).
- 할일 줄의 "요일 시간"(`.task-slot` = `.slot-day` + `.slot-time`)은 시간 칸(`.slot-time`)을, 하루 보기 시간(`.task-time`)은 그 칸을 TaskPanel이 가장 긴 글자 너비로 재서 `--slot-w`/`--time-w`로 맞춘다(요일은 한 줄, 시간은 오른쪽 끝). 블록 시간은 `formatRangeParts` 두 조각(좁으면 줄바꿈).
- 기본 창 크기: `DEFAULT_SIZE`(주간 980×620, 하루 600×620) × 글자 크기를 `defaultSize()`가 화면의 72%/45% 너비, 88% 높이로 줄인다(작은 노트북용). 기본 크기를 쓰는 곳은 모두 `defaultSize()`로.
- 하루 보기는 항상 오늘(`dayIdx = todayIdx`). 접기: 접힌 창 = 목록 너비 + `FOLD_PAD`(최소 `FOLD_MIN_W`), 펼칠 땐 `wideWidth` + 접힌 상태에서 바뀐 너비.
- 화면이 좁으면 `autoDay`: 주간을 골라도 하루 보기로 보여 준다(저장값 `viewPref`는 그대로). `view`는 실제로 보이는 보기.

## 알려진 함정

- `tauri.conf.json`의 `alwaysOnBottom`이 창 생성 시 윈도우에서 적용되지 않는다 → `App.tsx`에서 마운트 시 `setAlwaysOnBottom(true)`을 한 번 더 호출한다.
- `TimeGrid`는 블록·빈 칸을 누르면 `.day-cols`에 `setPointerCapture`를 건다. 그래서 그 뒤의 click/dblclick 대상(`e.target`)은 블록이 아니라 `.day-cols`다. 블록을 찾으려면 `document.elementFromPoint(e.clientX, e.clientY)`를 쓴다 (블록 더블클릭이 새 블록을 만들던 원인).
- `data-tauri-drag-region`은 그 속성이 붙은 요소에만 적용되고 자식에는 적용되지 않는다. 드래그 가능해야 하는 텍스트에도 속성을 붙이거나 `pointer-events: none`을 준다.
- 윈도우 아크릴 효과(`setEffects`)는 쓰지 않는다. 창이 포커스를 잃으면 회색 불투명으로 바뀌어서 "클릭 안 할 때 반투명" 요구와 반대가 된다. 투명도는 CSS `--panel-bg`(평소) / `--panel-bg-focus`(클릭해서 쓰는 중)로 만든다.
- 포커스 감지: Tauri `onFocusChanged`와 웹뷰의 focus/blur 이벤트 둘 다 윈도우에서 믿을 수 없다. `App.tsx`는 네이티브 창 포커스 또는 `document.hasFocus()`를 클릭 때마다, 그리고 300ms마다 확인한다.
- 고정 안 된 상태에서 클릭하면 바탕화면 층을 벗어나 맨 앞으로 오고(`setAlwaysOnTop(true→false)` 토글이 실제로 앞으로 올리는 방법), 포커스를 잃으면 다시 바탕화면 층으로 내려간다.
- Vite HMR로 `Stickers.tsx`(또는 그게 import하는 모듈)가 다시 로드되면 이미지 URL 캐시가 새로 비어 스티커가 빈 상자로 남았다 (사용자가 "스티커가 자꾸 사라진다"고 느낀 원인, 개발 모드만). 12-08부터 `useStickerUrls`가 "캐시에 없는 파일" 목록을 키로 써서 스스로 다시 읽는다. 스티커가 안 보이면 CDP로 `.sticker` 안에 `<img>`가 있는지부터 본다(없으면 URL 캐시, 있으면 위치·보기·숨김 조건).
- **window-state 플러그인의 `save_window_state`를 별도 스레드에서 부르면 창 크기를 바꾸는 중에 교착(응답 없음)이 생긴다.** 플러그인 잠금을 쥔 채 메인 스레드에 창 크기를 묻는데, 메인 스레드는 플러그인의 Resized 처리에서 같은 잠금을 기다린다. 반드시 `run_on_main_thread` 안에서 부른다.
- 블록 안 요소를 블록 너비로 바꾸는 건 CSS 컨테이너 쿼리(`.block { container-type: inline-size }`)로 한다. 컨테이너 자신은 못 바꾸므로 `.block-fill` 같은 자식을 둔다.
- **`setMinSize`를 실행 중에 부르면 이 창(테두리 없음·투명)은 상단 바로 끌어 옮기기가 안 된다.** 최소 크기는 `tauri.conf.json`에만 둔다. `setSize`는 괜찮다.
- 테스트할 때 computer-use 클릭은 직후 포커스를 원래 앱으로 돌려놓아서 포커스 관련 동작을 확인할 수 없다. PowerShell `SetForegroundWindow`로 위젯을 앞으로 가져와 확인한다. 겹침 테스트용 창은 직접 만든 창만 쓰고, 사용자의 기존 창(메모장 등)은 절대 옮기거나 닫지 않는다.
- 현재 바탕화면 층 모드는 Win+D(바탕화면 보기)에 같이 숨겨진다. 완전히 바탕화면에 붙이려면 WorkerW 방식이 필요하다 (로드맵 참고).
- PowerShell 스크립트에서 변수 이름은 대소문자를 안 가린다. `param($H)`와 `$h = 창 핸들`이 같은 변수라 창 높이가 65535가 된 적 있음. 테스트 스크립트 변수 이름을 겹치지 않게.
- 버튼에 기본 안쪽 여백(1px 6px)이 남아 있다. 너비를 줄인 아이콘 버튼은 `padding: 0`이 없으면 아이콘이 한쪽으로 밀린다.
- 스크롤되는 목록(overflow auto) 안 버튼의 툴팁(`data-tip` ::after)이 목록 밖으로 넘치면 스크롤바가 생겨 줄이 좁아지고, 다시 배치되며 호버가 풀려 떨린다. 그런 목록엔 `scrollbar-gutter: stable`.
- 높이 제한(max-height)된 세로 flex 목록의 항목은 `flex: none`이 없으면 찌그러져 글자가 반쯤 잘린다 (글꼴 목록).
- `<input type="time">`은 OS 언어 설정을 따라 "03:00 PM"처럼 보인다. 값 자체는 항상 "HH:MM" 24시간 형식이다.
- 저장 형식을 바꾸면 `SavedState.version`을 올리고 불러올 때 이전 버전을 변환한다. 사용자의 기존 시간표를 날리면 안 된다.
- 할일 복사·붙여넣기는 keydown이 아니라 window의 `copy`/`cut`/`paste` 이벤트로 한다. 클립보드 글자가 마지막에 복사한 할일 제목(`taskClip.text`)과 같을 때만 할일로 붙여넣는다(이미지면 스티커가 먼저). 테스트는 `new ClipboardEvent("paste", { clipboardData: new DataTransfer() })`를 직접 만들어 보낸다 — 진짜 Ctrl+C는 사용자 클립보드를 덮어쓴다.
- 웹뷰 기본 우클릭 메뉴(새로고침·검사)는 `App.tsx`에서 전역으로 막는다.
- − 버튼은 창을 최소화한다(`minimize`, 작업 표시줄에 남음). 최소화 중 웹뷰가 0 크기로 잡힐 수 있어 App의 크기 측정은 60px 미만을 무시한다. ✕ 버튼은 확인 후 Rust `quit_app`(`app.exit`)으로 종료, 트레이 메뉴 "종료"도 같다.
- window-state 플러그인은 정상 종료 때만 저장한다. 위젯은 거의 종료되지 않으므로 `lib.rs`의 `save_window_on_change`가 이동·크기 변경 0.6초 뒤에 저장한다.
- 자동 실행(autostart)은 지금 실행 중인 exe 경로를 레지스트리에 등록한다. 개발 중에 켜면 debug exe가 등록되니 테스트 후 꼭 끈다.
- 개발 모드 exe에는 아이콘 변경이 바로 반영되지 않을 수 있다 (트레이에 Tauri 기본 아이콘). 릴리스 빌드에서 확인한다.
- 위젯 상단 버튼은 작고 촘촘해서 computer-use로 누를 때 옆 버튼(고정 📌)을 누르기 쉽다. 누르기 전에 zoom으로 정확한 위치를 확인한다.
- `TaskStop`으로 `npm run tauri dev`를 멈춰도 timetable.exe와 vite(node, 1420 포트)가 남을 수 있다. PID를 확인해 직접 종료한 뒤 다시 실행한다.
- CSS 변수 안의 `var()`는 그 변수를 선언한 요소에서 계산된다. `:root`에 `--x: var(--bc)`처럼 블록마다 다른 변수를 참조하면 `:root`에는 `--bc`가 없어서 무효가 된다. 블록별 값은 `.block` 규칙에 직접 쓴다 (종이 스타일 블록 배경이 이 문제로 빠져 있었음).
- 위젯이 Claude 앱 등 다른 창에 가려져 있으면 화면 캡처(CopyFromScreen)에 위젯이 안 찍힌다. `PrintWindow(hwnd, dc, 2)`(PW_RENDERFULLCONTENT)를 쓰면 가려져 있어도 위젯 내용을 캡처할 수 있다.
- computer-use로 위젯을 처음 클릭하면 창 활성화만 되고 버튼이 안 눌릴 때가 있다. 결과가 안 바뀌었으면 한 번 더 누른다.
- computer-use의 `type`은 클립보드를 거쳐 입력해서 **사용자 클립보드를 덮어쓴다**. 꼭 필요할 때만 쓰고, 썼으면 사용자에게 알린다.
- computer-use 클릭 전에 다른 앱(카카오톡 등)이 앞에 오면 막힌다. `scripts/dev/snap.ps1 -Focus`(SetForegroundWindow)로 위젯을 먼저 앞으로 가져온다.
- 위젯의 파일 선택 창(`<input type=file>`)은 `msedgewebview2.exe` 소유라서 computer-use 권한을 따로 받아야 조작할 수 있다.
- `tauri.conf.json`의 `dragDropEnabled: false`여야 웹뷰가 HTML 파일 끌어놓기(`drop` 이벤트, `dataTransfer.files`)를 받는다. 켜져 있으면 Tauri가 가로챈다.
- 프론트에서 Rust로 큰 바이트를 보낼 때는 `invoke(cmd, Uint8Array, { headers })` + Rust `tauri::ipc::Request`(`InvokeBody::Raw`)를 쓴다. 돌려받을 때는 `tauri::ipc::Response` → JS에서 ArrayBuffer. JSON 배열로 보내면 느리다.
- Vite HMR이 "does not provide an export named …" 오류로 멈추면 새로고침해도 옛 모듈 주소가 남는다. 해당 파일을 `touch`해서 다시 변환시킨 뒤 새로고침한다.
- 윈도우 11은 테두리 없는 창도 모서리를 둥글게 깎고 얇은 테두리 선을 그린다. `lib.rs` `screen::square_corners`가 `DWMWA_WINDOW_CORNER_PREFERENCE = DONOTROUND`, `DWMWA_BORDER_COLOR = NONE`으로 끈다 (모서리는 CSS가 그림).
- 화면 샘플(`sample_behind`)에는 위젯 자신(투명한 바탕, 글자, 블록)도 찍힌다. 그래서 프론트(`readUnder`)가 블록·패널·스티커 등 불투명한 부분 칸을 빼고 평균을 낸다. 위젯이 다른 창에 가려져 있으면 그 창 색을 재지만 어차피 안 보이므로 괜찮다.
- 패널 안 입력칸에서 Esc를 자기가 처리하려면 React `onKeyDown`에서 `e.stopPropagation()` (네이티브 전파도 멈춰서 window의 패널 닫기 Esc가 안 불린다).
- 창 그림자(`shadow: true`)를 켜면 테두리 없는 창에 1px OS 테두리가 생기고, 모서리를 네모로 바꾸면 맨 위에 선이 보인다. `tauri.conf.json` `shadow: false` + `set_shadow(false)`.
- CSS `zoom` 안에서도 `getBoundingClientRect`·`clientX`는 화면 px라 비율 계산(TimeGrid)은 그대로 맞다. 하지만 px 값을 그대로 style에 넣으면(`left`, 너비) zoom배가 되니 나눈다. 마우스 좌표로 놓는 팝업은 zoom 밖(.widget 바로 아래)에 둔다.
- 캔버스 그라디언트에 `"transparent"`를 끝 색으로 쓰면 투명한 **검정**으로 섞여 밝은 그림에 회색 테두리가 생긴다. 같은 색의 alpha 0을 쓴다 (`backgrounds.ts` `clearOf`).
- 내장 브라우저 미리보기 창이 좁으면 스크린샷이 뷰포트 일부만 찍힌다. 수치는 JS로 재고, 그림은 760×500 이하로 줄여서 본다.
- `loadState()`는 파일이 없으면 null, 읽기 실패면 **throw**. App은 실패하면 다시 시도하고, 끝내 안 되면 `loadFailed`로 경고만 띄우고 `loaded`를 켜지 않는다(= 저장 안 함). 예시 데이터로 사용자 파일을 덮어쓰면 안 된다.
- 실제 위젯의 DOM·콘솔을 보려면 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223 npm run tauri dev`로 켜고 `http://127.0.0.1:9223/json`의 webSocketDebuggerUrl로 `Runtime.evaluate` (`scripts/dev/cdp/eval.mjs`).
- `npx tsc -b`는 `vite.config.js`·`*.tsbuildinfo`를 만든다(.gitignore에 있음). 타입 확인은 `npx tsc --noEmit -p tsconfig.json` 또는 `npm run build`.
- 웹뷰 화면이 창보다 최대 1px 크게 잡힐 수 있다(배율 150% 등 소수 DPI). 창 가장자리에 붙는 테두리는 오른쪽·아래가 잘린다 → 유리 스타일은 `.widget::before`로 `inset: 0 1px 1px 0`에 그린다.
- 유리 스타일의 그리드 선(`--line`, `--grid-frame`)은 `--c-sub`(자동 글자색)에서 만든다. `--c-surface`로 만들면 밝은 바탕화면에서 안 보인다. 팝업 안에서는 `--pop-sub`로 다시 정의.
- 밝은 바탕 테스트: `scripts/dev/whitebg.ps1`로 직접 만든 흰 창을 위젯 뒤에 몇 초 깔고 `snap.ps1 -Focus`로 캡처 (사용자 창은 안 건드림).
