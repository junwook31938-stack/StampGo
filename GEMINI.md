---
description: "《도장 찍고 출격!》 프로젝트 인수인계 기준 규칙 및 불변 제약 (2027-01-02 동기화)"
---

# 《도장 찍고 출격!》 프로젝트 작업 규칙 (Antigravity 기준선)

이 파일은 `docs/ANTIGRAVITY_HANDOFF.md`(및 `인수인계/ANTIGRAVITY_HANDOFF_270102.md`)의 최신 설계와 사용자 확정 사항을 Antigravity 세션에 상시 반영하기 위한 워크스페이스 규칙입니다. 문서와 소스 코드가 다르면 **항상 실제 소스 코드를 기준으로 삼습니다.**

## 1. 브랜치·배포·작업 안전 규칙
- 현재 작업 기준 브랜치는 `claude/project-thread-ug2iys` (`7eec3bb` 이후)입니다. `main`에 푸시하면 GitHub Pages에 공개 배포되므로 **커밋·푸시·머지·배포는 사용자가 명시적으로 요청할 때만** 실행합니다.
- `git checkout .`, `git reset --hard`, `git clean`, `git stash` 등 작업 내용을 날리거나 치우는 명령은 사전에 `git status`를 확인하고 사용자 동의 없이 사용하지 않습니다.
- Windows PowerShell 환경에서는 `npm.cmd` / `npx.cmd`를 사용하고, 검증은 `npx.cmd tsc --noEmit` 및 `npm.cmd run build`로 수행합니다.
- 파일별 줄바꿈(CRLF/LF)을 일괄 변환하지 않습니다.
- 게임 UI 문구는 자연스러운 한국어를 유지하며, **검은색이나 어두운 전장 배경을 사용하지 않습니다.**

## 2. 사용자 확정 사항 (사전 질문 없이 변경 금지)
- **전투 방식:** X·Y + 높이(Z) 전장(횡스크롤 아님). 편성이 곧 전술이며 전투 중 실시간 조작은 없음.
- **마지막 퍼즐 구조:** 의뢰에 미리 배정된 아군 병사/타 길드 용병의 빈 역할을 내 용병이 채우는 구조 유지.
- **적 정보 표시:** `고블린 ×3, 오크 ×4` + 미확인 적은 `?` 표기 (`?`에서 보스·라이벌 용병 등장 가능). 기본 승률 예측에서는 `?` 적을 제외하되, 첩보실·스카우트 해독력(`intelLevel` Lv.1 추정, Lv.2+ 완전 해독) 달성 시 정체 공개 및 예측에 반영(`src/rules/intel.ts`).
- **밸런스 원칙:** "근거리 + 원거리면 무조건 이김"이 되지 않도록 상성과 높이 규칙 유지.
- **용병 인연 & 영구 이탈:** 함께 싸운 타 길드 용병은 생존 시 영입 후보 또는 추후 적으로 재등장. 중상 시스템 없이 쓰러지면 **사망**, 이탈 사유는 **사망·은퇴(부상 한계/번아웃/급여 체불)·해고(계약 해지 도장+퇴직금)·이적(라이벌 길드 매각)**이며 결과를 명확히 표시.
- **피로 리스크 & 매니징:** 피로 4단계(양호/지침/탈진/한계) 페널티 및 피로 90+ **[강행 출격]** 도장 승인·번아웃 위험 유지. 길드 시설 레벨 실효과·유료 결재 관리 액션·일일 결재 서류(승인/반려) 및 같은 턴 의뢰 즉시 리필 차단 유지.
- **산적왕 추적 & 총력 출격:** 의뢰 승리·중간보스·첩보실·스카우트·밀고서로 추적도(0→100%)를 쌓아 중간보스(40%)와 3전선 스테이지 보스전(**총력 출격 / GRAND ASSAULT**, 100% 또는 35턴)을 조기 해금하는 구조 유지. 양익 전선 승리 시 본진 적 전용 약화(`enemyPowerMult`) 적용.
- **상점 · 암시장 & 보급 가방:** 전투 승리 전리품 장물(`lootBag`)·여유 무기 매각, 보급품 구매 후 길드 본부 가방(`consumableBag`) 보관·드래그 앤 드롭 또는 선택 사용, 라이벌 길드 용병 이적 매각(`src/rules/shop.ts`, 지하 암시장 보너스 연동) 및 대륙 사건(`축제/한파/기근/마물/전쟁`)의 보수·피로·비용·시세·적 전력 실효과(`src/rules/worldEvents.ts`), 수배서(`WANTED`) 포스터형 의뢰 게시판 유지.
- **전투 목표 다양성 · 침공 · 원한/기벽 · 메인 메뉴:** 섬멸 외 특수 목표 의뢰(**상단 마차 호위 `escort`**, **성문 방어전 `defend_gate`**, `src/rules/objectives.ts`), 중반부(10턴+) 기한 내 미수행 시 리스크가 발생하는 **적 침공 미션(`kind: 'invasion'`, 패배 시 게시판 복귀)**, 용병 원한(`grudges`)·성격 기벽의 실제 전투 성능·만화 대사(`bark`) 발동 유지. 타이틀 메인 메뉴(`MainMenuView.tsx`, 이어서 하기/새로 시작/가이드) 및 상단바·결과 화면 `[메인 메뉴]` 복귀 버튼 유지.
- **특성 슬롯 상한 & 레벨 성장:** 용병별 종족·성격에 따라 개인 특성 슬롯 상한 **1~3칸**(`perkSlotCap`) 바리에이션을 두고, 각 특성을 **Lv.1~Lv.10**까지 강화(`src/rules/perks.ts`, `perkLevels`, 유물 무기 특성은 슬롯 미차지 +1Lv 보너스)할 수 있는 구조 유지.
- **페이퍼 스탠디(종이 인형) 아트 규격:** 아군 길드원 16종(빈손 포즈 `sprites/allies/`), 적군 16종(`sprites/enemies/`), 무기 16종(`sprites/weapons/`)에 균일한 크림화이트 다이컷 종이 테두리(`add_paper_diecut_border`)를 적용하고, 전투·길드 본부에서는 원목 스탠드 받침대·3D 종이 뒤집기(Paper Flip)·분리 종이 무기 360° 휘두르기·성격/전투 종이 스티커 연출을 유지(`allySprites.ts`, `SdAvatar.tsx`, `PixiArenaRenderer.ts`, `GuildSceneRenderer.ts`). 모듈형 아바타 폴백(`builtInSleeves`, `avatarAnchors.ts`, `avatarLayout.ts`)은 `[외형 편집]` 스튜디오 오버라이드용으로 보존.
- **보상 & 결정론:** 승리 시 3택 1 보상 (**리롤 금지**, 저난도 관리 보상 위주·인재는 할인 영입 추천서·고난도에서 유물 무기/특성). `battleSeed`와 고정 틱(`1/60`초)으로 관전·스킵·새로고침 결과가 항상 동일해야 함.
- **연출:** 만화 FX는 상호작용·이벤트 발생 시에만 머리 위에 표시.
- **보류·허점 정책:** `docs/known-holes.md`에 기록된 허점은 사용자가 요청하기 전에 임의로 고치지 않음. `src/App.tsx`의 `ENABLE_WORLD_MAP = false`와 `GuildMapView.tsx`는 삭제 금지.

## 3. 폐기된 기능 (되살리지 말 것)
- 이동 턴 및 길 위 돌발 이벤트, 전투 도착 승인 모달(`ArrivalModal`) — 출격 도장 즉시 `BattleView` 진입.
- 수동 파티 전술 선택 — 직업·성향 기반 자동 성향(`src/rules/battleStance.ts`) 유지.
- 보상 리롤, 모든 무기 무료 장착(`src/rules/armory.ts` 보유 무기만 장착), 의뢰별 적 특징 7종.
- "파티 절반 쓰러지면 철수" 규칙, 200~400명 테스트 전투 모드(개발 도구는 `?test`), 횡스크롤 시험판.

## 4. 코드 작성 필수 규칙
1. **`BattleSimulator.ts` 내 `Math.random()` 금지:** 반드시 시드 기반 `this.rng()`만 사용.
2. **렌더러 로직 분리:** 전투 결과에 영향을 주는 계산은 `PixiArenaRenderer.ts` / `GuildSceneRenderer.ts`에 넣지 않고 `BattleSimulator.ts`와 `src/rules/`에 배치.
3. **수치 중앙화:** 난이도·경제·보상·특성·부대·피로·결재·총력 출격·대륙 사건·첩보·상점·특수 목표/원한 수치는 반드시 `src/rules/`(`stage.ts`, `forces.ts`, `perks.ts`, `rewards.ts`, `guests.ts`, `guildRooms.ts`, `fatigue.ts`, `petitions.ts`, `raid.ts`, `worldEvents.ts`, `intel.ts`, `shop.ts`, `objectives.ts`)에 정의.
4. **저장 호환성:** 저장 키는 `stampgo-stage-save` (현재 `version: 9`). 구조 변경 시 버전을 올리고 `migrate`와 `partialize`를 함께 갱신. 구버전 키 `stampgo-save-v1`은 삭제하지 않음.
5. **스프라이트 경로:** 적은 `getEnemySpriteUrl`, `minion_` 접두 아군 병사는 `getNpcSpriteUrl` 사용(`src/utils/assetUrls.ts`).
