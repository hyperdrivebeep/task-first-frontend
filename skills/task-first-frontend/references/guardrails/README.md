# UI/UX 가드레일 (원본 그대로)

`ui-ux-guardrails` 패키지를 글자 하나 바꾸지 않고 옮긴 사본이다(원본 패키지(사용자 제공 ui-ux-guardrails / ui-verification), 2026-11-23). 본문은 영어다. 이 README만 이 스킬에서 덧붙였다.

## 단계 라우터가 여는 파일

| 단계 | 여는 파일 | 쓰는 곳 |
| --- | --- | --- |
| S1 계약 | [SKILL.source.md](SKILL.source.md), [references/method.md](references/method.md) | 사람·여정·이상 상태·고정 케이스(1440/390)·상태 표를 `00-contract.md`에 쓴다 |
| S4 시안 | [references/rules-components.md](references/rules-components.md)의 C-24(상자 중첩), [rules-foundations.md](references/rules-foundations.md)의 F-19·F-28 | 안티슬롭 AS-2·AS-4·AS-5의 근거 |
| S5 판정 | [rules-foundations.md](references/rules-foundations.md), [rules-patterns.md](references/rules-patterns.md)는 항상. [rules-components.md](references/rules-components.md), [rules-inputs.md](references/rules-inputs.md), [rules-technologies.md](references/rules-technologies.md)는 화면에 그 요소가 있을 때. [standards-and-scope.md](references/standards-and-scope.md)는 단위·WCAG·N/A 판단 | `04-verdicts.md`에 rule ID별 PASS/FAIL/UNVERIFIED/N/A |
| 근거 확인이 필요할 때만 | [references/coverage.md](references/coverage.md), [references/catalog/](references/catalog/) | 카탈로그는 증거 자료이며 규칙이 아니다. 통째로 읽어야 하면 S0의 분할 읽기 규칙을 따른다 |
| 참고 사례 | [references/paper-check-gounmaeum.md](references/paper-check-gounmaeum.md), [paper-source-evidence.md](references/paper-source-evidence.md) | 소스만 읽은 점검이 UNVERIFIED로 남는 방식의 예 |

## 모든 화면의 공통 규칙 43개

어떤 화면이든 적용한다. 주제 이름이 애플 기능처럼 보여도 "그 기능이 없다"는 이유로 빼지 않는다. 예를 들어 I-10의 주제는 VoiceOver지만, 뜻은 화면을 읽어 주는 기능으로도 버튼의 이름과 상태를 알 수 있어야 한다는 것이다.

| 묶음 | 규칙 |
| --- | --- |
| 읽기 | F-03, F-04, F-11, F-12, F-13, F-14, F-19, F-20, F-22 |
| 순서와 배치 | F-01, F-02, F-15, F-16, F-17, F-18, F-25, C-18, C-24, C-26 |
| 말 | F-26, F-36, F-37, F-42 |
| 누르기와 입력 | F-05, F-06, C-01, C-02, C-03, I-03, I-04, I-05, I-06, I-08, I-09, I-10, I-11 |
| 상태와 돌아오기 | P-01, P-04, P-05, P-13, F-38, F-39, F-41 |

계약에 `no`로 적으면 FAIL이다. 정말 맞지 않는 화면이면 그 규칙만 `exception` 한 행으로 적고 이유를 쓴다. `small-fix`에서는 WARN이다. 작은 정적 화면이라 버튼, 데이터, 여러 단계의 흐름이 없으면 C-03, P-05, P-13, F-38, F-39, F-41이 예외가 될 수 있다.

## 기능이 있을 때 켜지는 규칙 147개

제품 종류가 아니라 **이번 화면에 있는 기능**으로 고른다. 주제 이름이 낯설면 규칙 문장의 뜻을 본다.

| 화면에 이것이 있으면 | 규칙 |
| --- | --- |
| 제스처, 시간이 지나면 사라지는 안내 | F-07, F-08, I-01 |
| 움직임 | F-10, F-28, F-29, F-30 |
| 어두운 화면, 비치는 배경, 여러 언어의 방향 | F-21, F-23, F-27, F-35 |
| 사진, 영상, 소리, 진동 | F-09, F-24, C-27, C-47, P-24, P-25, P-26, P-40, T-13, T-30, T-34, T-36 |
| 개인정보, 권한, 신원 확인 | F-31, F-32, F-33, F-34, T-25, T-28 |
| 계정과 로그인 | P-14, P-15, P-16, T-37 |
| 입력, 편집, 저장, 동기화 | F-40, P-08, P-09, P-10, P-11, P-12, C-10, C-28, C-45, C-46, I-12, I-13, T-27 |
| 값 고르기와 켜고 끄기 | C-08, C-39, C-40, C-41, C-42, C-43, C-44, C-50 |
| 메뉴, 탭, 옆 메뉴, 쪽 이동 | C-04, C-05, C-06, C-07, C-09, C-11, C-12, C-13, C-14, C-15, C-16, C-25 |
| 목록, 표, 검색, 여러 단계의 자료 | C-17, C-19, C-20, C-21, C-22, C-23, P-17, P-18 |
| 확인 창, 겹쳐 뜨는 창, 보조 칸 | C-30, C-31, C-32, C-33, C-34, C-35, C-36, C-37, C-38, T-10 |
| 전체 화면, 몰입 화면, 다른 웹페이지 넣기 | C-29, C-51, P-38, P-39, T-22 |
| 진행 표시, 도움말, 첫 안내, 설정, 의견 요청, 인쇄 | P-02, P-03, P-06, P-07, P-19, P-36, P-37, C-48 |
| 차트, 게이지, 지도 | P-27, P-28, C-49, C-52, T-32 |
| 알림, 요약 표시, 실시간 상태 | P-20, P-21, T-03, T-04, T-05, T-06, T-07, T-08, T-09 |
| AI가 만들거나 추측한 결과, 말로 하는 명령 | P-29, P-30, P-31, P-32, P-33, P-34, P-35, T-01, T-02, T-38 |
| 결제, 구독, 주문 추적 | T-16, T-17, T-18, T-19, T-39, T-40 |
| 함께 쓰기, 초대, 순위, 되풀이하는 일정 | P-22, P-23, T-24, T-41 |
| 설치 없이 잠깐 쓰는 화면, 연구 참여, 연결된 기기 | T-14, T-15, T-26, T-35 |
| 마우스 모양, 펜, 시선, 게임기, 기울기, 근접, 리모컨, 스캔, 증강현실, 운전 | I-07, I-14, I-15, I-16, I-19, I-20, I-21, I-22, T-20, T-21, T-23, T-33 |

## 이 스킬과의 관계

- S1에서 190개 규칙의 적용 여부와 이유를 계약에 적는다. 선언한 기능 주제의 규칙은 개별 예외 사유가 있어야 제외할 수 있다. S4의 시안별 결정, S5의 검증 문서·기대값, S6의 구현 근거는 같은 규칙 ID를 사용한다. [작업 폴더 형식](../work-folder.md#가드레일-적용-범위)
- 패키지 SKILL.source.md가 말하는 `design-taste`, `frontend`, `generative-ui`, `visual-qa` 스킬이 없으면 이 스킬의 S3·S4(레퍼런스·아트 디렉션), S2·S6과 [../verification/](../verification/README.md)(캡처·판정)가 그 역할을 맡는다.
- 설계에서 판정 가능한 항목은 S5에서 확인한다. 실행이 필요한 가드레일은 S5에서 검증 계획을 기록하고, 구현 작업은 S6에서 적용 항목마다 PASS와 실제 근거 파일을 확인한다.
- `SKILL.source.md`는 원본 패키지의 SKILL.md를 이름만 바꿔 보존한 것이다(스킬 로더가 별도 스킬로 등록하지 않게). 단독 스킬로 쓰려면 원본 패키지를 설치한다.
