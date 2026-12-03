# 단우 대전 스프라이트 사용 추적

기준 게임은 `4dfab12`다. 다음 `45579bc`는 앞 잡기 원화 한 장을 inbox에 추가했다. 추적은 실제 표시된 방향의 엔진 ID와 로더가 설치한 PNG 경로를 짝지었다. [파일별 전체 분류](inventory.csv) · [교체 예정 자세와 공용 제작 원본](../../docs/FIGHTER_ACTION_LIST.md#단우-예전-그림-교체-목록)

## 무엇을 비교했나

- 양방향 21개 기술에 키 입력을 보내고 엔진이 선택한 기술 ID를 확인했다. 서서·앉은 8종, WS 3종, 방향기 3종, 공중 손·발, 잡기, 양손 내려치기, 고유기 2종, 초필살기다. 상대의 가드·피격, 일반 넘어짐과 띄워짐, 착지·기상, 양쪽 구르기도 재생했다.
- 아케이드는 상대 체력을 1로 설정한 뒤 공격으로 두 라운드의 KO와 승리·패배 화면에 도달했다. 단우 대 단우 그림자전의 대진표도 포함했다. 태그는 단우가 파트너로 빠졌다가 다시 들어오는 장면을 확인했다.
- 서장을 끝까지 재생하고 제단 결전 294틱을 별도로 집계했다. 단우 편과 무영 편 2장의 대화에서 실제 전투에 진입해 단우가 서는 쪽을 바꿨다. 온라인은 두 로컬 클라이언트에 대전 시작과 상대 입력 패킷을 전달해 실제 온라인 대전 화면을 그렸고 양측의 130개 상태 해시를 방향마다 비교했다. 인터넷 매칭 서버 접속은 이 검사 범위 밖이다.
- 로컬 테스트 서버에서만 두 렌더 함수와 PNG 설치 지점을 계측한다. 모든 시뮬레이션 프레임을 그리며, 장면 첫 화면과 이후 32프레임마다 전체 캔버스의 픽셀을 표본으로 읽는다. 분리 전후 116장면의 20,523프레임, 단우 그리기 23,112회가 일치했다. 정상 재생에서 누락·빈 그림, 실패한 요청, 브라우저 오류, 앱 경고는 각각 0건이었다.

## 로그 읽기

| 파일 | 내용 |
|---|---|
| [분리 전 기준 기록](before.json.gz) | 장면별 인물, 렌더 ID별 최초·마지막 프레임과 횟수, 그리기 호출·화면 표본의 해시. ID별 원본 경로·크기·발 원점·픽셀 해시 |
| [그리기 호출 원본](draws.jsonl.gz) | 장면마다 한 줄. 각 호출은 장면 프레임, 방향 선택 후 ID, 추가 반전 여부, 원래 그리기 함수의 위치·방향·색 등 인자 순. 분리 후 기록과 바이트 단위 일치 |
| [공용 기술 그림](shared-kits.json) | 철산, 스토리 단우, 흑사의 15개 기술이 참조하는 준비·활성 그림과 준비·활성·회수 애니메이션의 분리 전 ID |
| [파일별 전체 분류](inventory.csv) | 262개 PNG 각각의 실제 경로, 직접 그린 장면, 제작 참조와 후속 작화 작업 |

분리 전·후 결과의 SHA-256은 다음과 같다. 재실행 시 `run.cjs`는 압축 해제한 기준 JSON의 내용까지 대조한다.

| 파일 | 분리 전 | 분리 후 |
|---|---|---|
| 장면·픽셀 보고서 JSON | `6fad7130955e9453ad2d40ee30cd0c496f22b8a96c15ade6076eaf33f3bbbd00` | `6fad7130955e9453ad2d40ee30cd0c496f22b8a96c15ade6076eaf33f3bbbd00` |
| 호출 원본 JSONL.gz | `a3ce69a8c9413c746ef7f63f9190558020853584c45aa6bc6fbeed540c32712b` | `a3ce69a8c9413c746ef7f63f9190558020853584c45aa6bc6fbeed540c32712b` |

## 다시 실행하기

`web`의 npm 의존성과 Node에서 불러올 수 있는 Playwright, Chromium이 필요하다. 저장소 루트에서 실행한다.

```sh
CHECK_MISSING=1 CHROME_PATH=/usr/bin/chromium TRACE_CALLS=/tmp/danwoo-draws.jsonl.gz \
  node tools/harness/web/danwoo-trace/run.cjs /tmp/danwoo-trace.json evidence/danwoo-sprite-usage/before.json.gz
cmp /tmp/danwoo-draws.jsonl.gz evidence/danwoo-sprite-usage/draws.jsonl.gz
npm --prefix web run build
python3 tools/check_danwoo_size.py --warnings
```

`CHECK_MISSING=1`은 별도 브라우저에서 승인된 약손 준비 양방향, 강손 첫 활성 왼쪽, 기상 오른쪽을 매니페스트에서 숨긴다. 누락한 쪽은 투명하고 해당 ID의 개발 경고가 한 번씩 나오며, 남은 강손 오른쪽과 철산의 약손은 정상이다. 보관한 52장은 이전 PNG와 바이트가 같고, 단우 시트를 다시 빌드한 210장의 픽셀과 발 원점도 설치본과 같았다.

배포 빌드에서 `prologue_run.js`, `danwoo_launched.cjs`, `training_shots.js`도 실행했다. 서장 완료와 6개 개인 편 열림, 단우 띄우기·다운·기상의 양방향 130프레임 락스텝, 트레이닝 캡처를 확인했다. [추적 실행기](../../tools/harness/web/danwoo-trace/run.cjs) · [장면 및 입력](../../tools/harness/web/danwoo-trace/scenarios.js)
