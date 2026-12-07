# TimeTable — 데스크탑 시간표 위젯

윈도우 바탕화면에 띄워두는, 꾸밀 수 있는 주간 시간표 위젯. 대학 시간표처럼 블록을 끌어서 추가·이동·늘이고, 잠금으로 확정하고, 색 팔레트와 이미지 스티커로 꾸민다.

**세션 시작 시 반드시 읽을 것**
- [docs/ROADMAP.md](docs/ROADMAP.md) — 진행 상황 체크리스트. 어디까지 했고 다음에 뭘 할지
- [docs/DECISIONS.md](docs/DECISIONS.md) — 사용자와 합의한 제품 결정사항과 그 이유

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
- 원격 저장소(GitHub 등)는 아직 없다. push는 사용자가 요청할 때만 한다.

## 기술 스택

- **Tauri 2** (Rust) — 창, OS 기능, 파일 저장. 사용자는 Rust 작업을 좋아하므로 OS 쪽 기능은 Rust로 구현해도 좋다.
- **React 19 + TypeScript + Vite** — 화면
- **lucide-react** — 아이콘
- 예정: `react-moveable` (스티커 이동·확대·회전), 로컬 JSON 저장

## 명령어

```powershell
npm run tauri dev      # 개발 실행 (프론트 수정은 바로 반영)
npm run build          # 프론트 타입체크 + 빌드
cargo build            # src-tauri 에서 Rust 컴파일 확인
npm run tauri build    # 설치 파일(.exe/.msi) 생성
```

작업 후에는 최소한 `npm run build` 가 통과하는지 확인한다. 화면 변경은 앱을 실행해 확인한다.
- 스크린샷만 필요하면: PowerShell + System.Drawing, `SetProcessDPIAware` 호출 후 창 제목 "TimeTable"로 찾기.
- 드래그 같은 상호작용 테스트는 computer-use 도구로 한다. `request_access`에 앱 이름 `timetable.exe`를 넘겨야 한다 ("TimeTable"은 못 찾음). 위젯이 4K 모니터에서 작게 보이므로 `zoom`으로 확대해서 좌표를 계산한다. 드래그는 `left_mouse_down` → `mouse_move` 여러 번 → `left_mouse_up`.
- 개발 모드에서 위젯을 클릭하고 F5를 누르면 페이지가 새로고침되어 저장본 불러오기를 확인할 수 있다.

## 구조

```
src/
  App.tsx                 앱 상태의 중심: 시간표(실행 취소 기록 포함), 보관함, 테마, 고정, 잠금, 보기(주/하루),
                          보고 있는 날짜(cursor), 수정 범위(scope), 저장, 단축키, 편집 창·메뉴·패널 열기.
                          상단 바(이동·도구)와 하단 바(수정 범위·잠금)도 여기
  App.css                 모든 스타일. 테마 레이어 → 기본 → 위젯 틀 → 그리드 → 편집 상호작용 → 대화상자 → 메뉴
  types.ts                Block, Theme, Palette, GridSettings 타입
  themes.ts               내장 테마 목록과 applyTheme()
  sampleData.ts           첫 실행 때만 쓰는 예시 블록
  components/
    TimeGrid.tsx          시간 그리드 (columns 7개 = 주간, 1개 = 하루) + 포인터 상호작용
                          (드래그 생성·이동·위아래 리사이즈, 더블클릭, 우클릭)
    BlockEditor.tsx       블록 편집 대화상자 (제목, 요일, 시간, 색, 메모)
    BlockMenu.tsx         블록 우클릭 메뉴 (편집, 복제, 색, 되돌리기, 이 주만 빼기, 삭제)
    SlotPanel.tsx         주간 시간표 보관함 패널
  hooks/
    useHistory.ts         실행 취소/다시 실행이 되는 상태
  lib/
    time.ts               시간 계산·표시 (formatTime, parseTime, snapTo, mondayOf, DAY_NAMES)
    layout.ts             겹치는 블록 나란히 배치 계산
    schedule.ts           시간표 모델: 매주 시간표(base) + 주별 변경(weeks). 모든 수정은 여기 순수 함수로
    storage.ts            저장 형식(SavedState v2), v1 변환, Rust 저장 명령 호출
src-tauri/
  tauri.conf.json         창 설정 (테두리 없음, 투명, 아크릴, alwaysOnBottom)
  capabilities/default.json  프론트에서 쓰는 창 API 권한 목록
  src/lib.rs              Tauri 진입점 + load_state / save_state 명령
                          (%APPDATA%\com.timetable.widget\state.json, 임시 파일에 쓰고 교체, 직전 저장본은 state.backup.json)
```

## 코드 규칙

- **색은 컴포넌트에 하드코딩하지 않는다.** 모든 색은 CSS 변수로만 쓴다.
  - 팔레트 변수: `--c-text`, `--c-sub`, `--c-accent`, `--c-surface`, `--b0`~`--b3`(블록 색). `themes.ts`의 `applyTheme()`가 설정한다.
  - 구조 변수: `--panel-bg`, `--line`, `--block-bg` 등. `App.css`에서 `:root[data-style="glass|paper"]`별로 팔레트 변수를 조합해 정의한다.
  - 새 스타일(테마)을 추가할 때는 `ThemeStyle` 타입에 이름을 추가하고 `App.css`에 `:root[data-style="..."]` 블록 하나를 추가하면 되도록 유지한다.
- **시간 표현**: 자정부터의 시간(소수). `9.5` = 09:30. 자정을 넘기면 24 이상으로 이어간다 (`25` = 다음 날 01:00). 표시할 때는 `formatTime()`을 쓴다.
- **요일**: `0` = 월요일 … `6` = 일요일.
- **시간표 수정은 반드시 `lib/schedule.ts` 함수로** 한다 (`updateBlock`, `createBlock`, `deleteBlock`, `skipThisWeek`, `revertBlock` …). 화면의 블록은 `DisplayBlock`(source: base / changed / added)이고, 수정 범위(`EditScope`: all / week)에 따라 매주 시간표 또는 그 주의 변경으로 들어간다. App에서 `schedule.base`를 직접 바꾸지 않는다.
- 주는 월요일 날짜 문자열 `weekKey()` ("2026-12-07")로 구분한다.
- 블록 위치는 그리드 높이 대비 **퍼센트**로 계산해서 창 크기가 바뀌어도 맞게 늘어나게 한다.
- 새 창 API를 쓰면 `src-tauri/capabilities/default.json`에 권한을 추가해야 한다 (안 하면 조용히 실패한다).
- UI 문구는 한국어. 짧고 담백하게.
- 잠금 상태(`locked`)일 때는 블록과 스티커의 모든 편집 상호작용을 막아야 한다. 새 편집 기능을 만들 때 항상 잠금 상태를 확인한다.

## 알려진 함정

- `tauri.conf.json`의 `alwaysOnBottom`이 창 생성 시 윈도우에서 적용되지 않는다 → `App.tsx`에서 마운트 시 `setAlwaysOnBottom(true)`을 한 번 더 호출한다.
- `data-tauri-drag-region`은 그 속성이 붙은 요소에만 적용되고 자식에는 적용되지 않는다. 드래그 가능해야 하는 텍스트에도 속성을 붙이거나 `pointer-events: none`을 준다.
- 윈도우 아크릴 효과(`setEffects`)는 쓰지 않는다. 창이 포커스를 잃으면 회색 불투명으로 바뀌어서 "클릭 안 할 때 반투명" 요구와 반대가 된다. 투명도는 CSS `--panel-bg`(평소) / `--panel-bg-focus`(클릭해서 쓰는 중)로 만든다.
- 포커스 감지: Tauri `onFocusChanged`와 웹뷰의 focus/blur 이벤트 둘 다 윈도우에서 믿을 수 없다. `App.tsx`는 네이티브 창 포커스 또는 `document.hasFocus()`를 클릭 때마다, 그리고 300ms마다 확인한다.
- 고정 안 된 상태에서 클릭하면 바탕화면 층을 벗어나 맨 앞으로 오고(`setAlwaysOnTop(true→false)` 토글이 실제로 앞으로 올리는 방법), 포커스를 잃으면 다시 바탕화면 층으로 내려간다.
- 테스트할 때 computer-use 클릭은 직후 포커스를 원래 앱으로 돌려놓아서 포커스 관련 동작을 확인할 수 없다. PowerShell `SetForegroundWindow`로 위젯을 앞으로 가져와 확인한다. 겹침 테스트용 창은 직접 만든 창만 쓰고, 사용자의 기존 창(메모장 등)은 절대 옮기거나 닫지 않는다.
- 현재 바탕화면 층 모드는 Win+D(바탕화면 보기)에 같이 숨겨진다. 완전히 바탕화면에 붙이려면 WorkerW 방식이 필요하다 (로드맵 참고).
- PowerShell로 스크린샷을 찍을 때 DPI 인식을 켜지 않으면 좌표가 어긋나 잘린다.
- `<input type="time">`은 OS 언어 설정을 따라 "03:00 PM"처럼 보인다. 값 자체는 항상 "HH:MM" 24시간 형식이다.
- 저장 형식을 바꾸면 `SavedState.version`을 올리고 불러올 때 이전 버전을 변환한다. 사용자의 기존 시간표를 날리면 안 된다.
- 웹뷰 기본 우클릭 메뉴(새로고침·검사)는 `App.tsx`에서 전역으로 막는다.
