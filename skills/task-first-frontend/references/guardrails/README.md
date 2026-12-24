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

계약에 `no`로 적으면 FAIL이다. 정말 맞지 않는 화면이면 그 규칙만 `exception` 한 행으로 적고 이유를 쓴다. `small-fix`에서는 WARN이다. 나머지 147개는 그 기능이 화면에 있을 때 적용한다.

## 이 스킬과의 관계

- S1에서 190개 규칙의 적용 여부와 이유를 계약에 적는다. 선언한 기능 주제의 규칙은 개별 예외 사유가 있어야 제외할 수 있다. S4의 시안별 결정, S5의 검증 문서·기대값, S6의 구현 근거는 같은 규칙 ID를 사용한다. [작업 폴더 형식](../work-folder.md#가드레일-적용-범위)
- 패키지 SKILL.source.md가 말하는 `design-taste`, `frontend`, `generative-ui`, `visual-qa` 스킬이 없으면 이 스킬의 S3·S4(레퍼런스·아트 디렉션), S2·S6과 [../verification/](../verification/README.md)(캡처·판정)가 그 역할을 맡는다.
- 설계에서 판정 가능한 항목은 S5에서 확인한다. 실행이 필요한 가드레일은 S5에서 검증 계획을 기록하고, 구현 작업은 S6에서 적용 항목마다 PASS와 실제 근거 파일을 확인한다.
- `SKILL.source.md`는 원본 패키지의 SKILL.md를 이름만 바꿔 보존한 것이다(스킬 로더가 별도 스킬로 등록하지 않게). 단독 스킬로 쓰려면 원본 패키지를 설치한다.
