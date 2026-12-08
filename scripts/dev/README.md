# 개발용 테스트 도구

실제 위젯을 확인할 때 쓰는 스크립트. 앱 빌드에는 포함되지 않는다.
모두 **위젯 창(제목 "랭 투두", 12-08까지 "TimeTable")만** 건드린다. 스크립트 안에서는 PowerShell 5.1이 .ps1을 ANSI로 읽어서 제목을 글자 코드(`[char]0xB7AD` …)로 만든다. 사용자의 다른 창은 옮기거나 닫지 않는다.

## 캡처·창

| 파일 | 하는 일 |
|---|---|
| `snap.ps1 -Name x [-Focus] [-Print] [-Scale 1]` | 위젯 캡처 → `%TEMP%\timetable-shots\x.png`. `-Print`는 가려져 있어도 찍힘(투명 부분은 검게), `-Focus`는 앞으로 가져와 화면 캡처(유리 확인용). 기본 배율 0.4 |
| `crop.ps1 -In a.png -Out b.png -X -Y -W -H [-Z 2]` | 캡처 일부 잘라 확대 |
| `whitebg.ps1 -X -Y -W -H [-Secs 9]` | 직접 만든 흰 창을 잠깐 띄움 (밝은 바탕화면 테스트) |
| `resize.ps1 -W 600 -H 900` | 위젯 크기 바꿈(오른쪽 끝 고정). 인자 0이면 현재 위치·크기만 출력 |
| `winstate.ps1 [-Restore]` | 최소화·작업 표시줄 여부 출력, `-Restore`는 복원 |

PowerShell은 변수 이름 대소문자를 안 가린다: `param($H)`와 `$h`가 같은 변수가 된다.

## 웹뷰 조작 (CDP)

앱을 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223 npm run tauri dev`로 켠 뒤:

| 파일 | 하는 일 |
|---|---|
| `cdp/eval.mjs "<JS 식>"` | 위젯 페이지에서 JS 실행, 결과 JSON 출력 (`location.reload()`로 새로고침) |
| `cdp/drag.mjs x0 y0 x1 y1 mod` | 진짜 마우스 끌기 입력 (mod 1 = Alt, 0 = 없음) |
| `cdp/hover.mjs x y` | 마우스를 올려 두고 1.4초 동안 첫 루틴 버튼 위치 기록 (떨림 확인) |

상단 버튼은 `document.querySelectorAll('.topbar [data-tip]')`에서 `data-tip`(테마, 스티커, 루틴, 접기/펼치기, 하루 보기 …)으로 찾아 `click()`.
