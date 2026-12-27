# WPTypia A/B Test Block 제출 안내

## 최초 제출

[WordPress.org 플러그인 제출 페이지](https://wordpress.org/plugins/developers/add/)에는 **wptypia-ab-test-block.zip** 하나를 올립니다. ZIP 내부 최상위 폴더는 `wptypia-ab-test-block/`입니다. 신청 계정이 기여자 `imjlk`와 일치하는지 확인하세요. 최종 슬러그는 WordPress.org에서 결정합니다. 제출 준비 단계에서는 외부 업로드나 배포를 하지 않습니다.

| 파일 | 용도 |
| --- | --- |
| `wptypia-ab-test-block.zip` | 최초 제출과 워드프레스 관리자의 플러그인 설치 |
| `wordpress-org-assets.zip` | 승인 후 SVN의 최상위 assets 폴더에 놓을 배너, 아이콘, 스크린샷, 데모 |
| `guide.ko.html` | 브라우저로 여는 한국어 가이드. 별도 서버나 인터넷 연결이 필요하지 않습니다. |
| `소개문.ko.md` | 한국어 소개와 출시 공지 초안 |
| `svn/` | 승인 후에 사용할 trunk, tags 및 assets 구조 |
| `wp-cli.php` | 별도 개발자 도구. `wp --require=/path/to/wp-cli.php abtest-block experiments --format=json`으로 실행 |

## 검토자가 확인할 수 있는 동작

> Activate WPTypia A/B Test Block, open a post and insert A/B Test. In Quick button test, enter two labels and a shared destination, then choose Create buttons. Try Edit buttons together and undo the change. To start from a single plain WordPress button, select Create A/B Test and change the prefilled B label. For a complete section, expand Quick-start templates and choose Newsletter signup. Use Apply link to replace only the sample links. Publish the post. Preview links exclude this experiment from counting. Visit the regular URL to generate a viewable impression and a click, then open View results in the editor. No external service or account is required. Source and build instructions are included in the plugin ZIP.

## 승인 후

1. WordPress.org가 부여한 슬러그와 SVN 주소를 확인합니다. 신청한 슬러그와 다르면 텍스트 도메인, 패키징 경로, 미리보기 설정을 함께 점검합니다.
2. 공식 SVN 체크아웃과 준비된 `svn/`의 차이를 검토합니다. 기존 버전 태그를 덮어쓰지 않습니다. 현재 버전 태그와 `readme.txt`의 Stable tag가 일치해야 합니다.
3. [디렉터리 자산 안내](https://developer.wordpress.org/plugins/wordpress-org/plugin-assets/)에 따라 이미지와 데모는 SVN 최상위 `assets/`에서 관리합니다. 영어 기본 배너와 19개 현지화 배너가 두 가지 해상도로 포함되어 있습니다.
4. [Playground 미리보기 안내](https://developer.wordpress.org/plugins/wordpress-org/previews-and-blueprints/)에 따라 디렉터리에서 데모를 확인하고 공개 미리보기를 활성화할 수 있습니다. 데모는 WordPress.org가 설치한 플러그인을 사용합니다.

## GitHub에서 배포하기

- `main`에 푸시하면 [WordPress.org Deploy](https://github.com/imjlk/ab-test-block/actions/workflows/wordpress-org-deploy.yml)가 임시 SVN 저장소에 커밋하고 내보낸 태그 파일을 설치 패키지와 비교합니다. [Playground 체험 링크](https://playground.wordpress.net/?blueprint-url=https://raw.githubusercontent.com/imjlk/ab-test-block/playground-build/demo.json)도 별도 워크플로로 갱신됩니다.
- 공식 승인 후 할당된 슬러그가 `wptypia-ab-test-block`인지 확인하세요. [GitHub Actions 시크릿](https://github.com/imjlk/ab-test-block/settings/secrets/actions)에 [SVN 전용 비밀번호](https://make.wordpress.org/meta/handbook/tutorials-guides/svn-access/)를 `WPORG_SVN_PASSWORD`로 저장하세요. 커미터는 기본적으로 `imjlk`이며 다른 계정을 쓸 때만 `WPORG_SVN_USERNAME`을 지정합니다.
- 승인 후 검증된 `main` 커밋에 `v1.0.0` 태그를 푸시하면 GitHub 릴리스와 공식 SVN 배포가 실행됩니다. 수동 재시도는 같은 워크플로의 **Run workflow**에서 **publish**를 선택합니다. 기존 SVN 태그는 덮어쓰지 않습니다. WordPress.org의 릴리스 확인 요청이 있으면 커미터가 완료해야 합니다.
- 이전 로컬 플러그인 `ab-test-block`을 사용하던 사이트에서는 먼저 이전 플러그인을 비활성화한 뒤 새 ZIP을 설치하세요. 기존 글, 통계, 두 블록의 저장 형식을 유지합니다.

## 블록 디렉터리 등록

[워드프레스 공식 등록 절차](https://developer.wordpress.org/plugins/wordpress-org/add-your-plugin-to-the-block-directory/)에 따라 일반 플러그인 저장소에 승인 및 등록된 뒤 커미터 계정으로 [Block Plugin Checker](https://wordpress.org/plugins/developers/block-plugin-validator/)에 접속합니다. 실제 부여된 슬러그로 검사하고, 등록 가능 판정이 나온 경우 블록 디렉터리에 추가합니다. 이 검사는 일반 Plugin Check와 별개입니다.

- [블록 전용 지침](https://developer.wordpress.org/plugins/wordpress-org/block-specific-plugin-guidelines/)에 맞춰 편집기에서 독립 삽입할 수 있는 최상위 블록을 `abtest-block/test` 하나로 유지합니다. `abtest-block/variant`는 이 부모 안에만 쓰며 삽입기에서 숨겼습니다. 블록 삽입기 안의 분류는 디자인입니다.
- 다른 관리자 메뉴, 도구 페이지, 별도 설정 화면, 대시보드 위젯이 없습니다. 실험 목록, 이력과 CSV는 글 편집기에서 엽니다. 기본 콘텐츠와 실험을 표시하고 방문자의 행동을 측정하는 코드는 사이트에서 동작합니다.
- 편집기와 방문자 페이지를 지원하도록 PHP에서 블록 등록, 렌더링, 배정, 집계, 권한 검사, REST 처리 및 이력 저장을 수행합니다. PHP 최소화 및 기존 블록 네임스페이스는 공식 검사 결과를 확인하세요. 명칭은 저장된 글과의 호환성을 위해 유지했습니다. 일반 저장소 승인만으로 블록 디렉터리 편입이 보장되지는 않습니다.
- WooCommerce는 선택 사항입니다. 블록에서 지정한 상품만 주문 처리 훅과 연동하며 별도 상점 메뉴나 설정 페이지를 등록하지 않습니다. 상품 목표를 사용하지 않으면 주문 집계 테이블을 만들지 않습니다. 선택 연동과 PHP 사용 범위는 블록 전용 지침 5, 7항을 참고하세요.
- 개발용 PHP 검증기와 읽기 전용 WP-CLI 도구는 설치 ZIP에서 분리했습니다. 전체 키트의 `wp-cli.php`, HTML 안내서와 검증 기록은 SVN에 올리지 않습니다.

## 업데이트 시 유의점

- 업데이트 후 전체 페이지 및 CDN 캐시를 비우세요. 기본 모드는 캐시에서 제외하고, 모든 안을 공개해도 되는 페이지에만 공유 페이지 캐시 모드를 선택하세요. REST 요청은 캐시에서 제외하세요.
- 기존 실험 ID, 게시물 내용, 일별 집계 테이블과 승자 메타데이터를 유지합니다. 같은 글 안에서 블록을 복제하면 새 실험 ID를 부여합니다.
- 브라우저로 집계 수치를 내보내려면 **추적 → 방문자에게 집계 통계 공개**를 켜야 합니다. 사이트 전체 실험 합계가 공개될 수 있으므로 필요한 경우에만 사용하세요.
- 실제 사이트의 동의 방식, 분석 도구, 개인정보 처리방침은 운영자가 설정합니다. 자동 선택은 모든 안이 설정한 기준을 충족한 뒤 선택한 지표의 구간을 비교합니다. 기본 지표는 클릭률입니다.
- Plugin Check는 제출 전 자동 검사입니다. [공식 가이드라인](https://developer.wordpress.org/plugins/wordpress-org/detailed-plugin-guidelines/)에 따른 최종 승인과 공개는 WordPress.org 심사 과정에서 이루어집니다.

## 1.0.0 설치 및 업데이트 검증

기본 자동 판정은 최근 14일 동안 각 안에 노출 100회, 클릭 1회, 노출 일수 3일이 쌓인 뒤 보정된 클릭률 구간을 비교합니다. 확정된 승자를 유지하고, 잠그지 않은 후보는 추천만 합니다. 이전 측정 방식과 분리하려면 새 실험으로 시작하세요. 전환 목표를 선택한 경우 같은 탭에서 1시간 이내의 완료 신호를 집계합니다. 전환 목표가 있으면 승자 선정 지표를 전환율로 바꿀 수 있습니다. 이때 안별 최소 전환 수의 기본값은 1회입니다. 클릭률 기준으로 잠근 승자는 전환율 판정에 쓰지 않습니다.

실험 대상이나 상품 ID를 바꾸고 저장하면 기존 실험은 이력에 남습니다. 조건에 맞지 않으면 A안을 보여 주고 측정하지 않습니다. WooCommerce 연동 시 같은 브라우저에서 1시간 내 주문을 연결하는 쿠키와 주문 참조값 보관 사실을 개인정보 안내에 반영하세요. 결제일 기준으로 취소·상품별 환불을 반영하며, 배송비와 세금은 제외합니다. 주문 전체에만 적용한 부분 환불은 상품별로 배분할 수 없습니다.

제출 준비본의 버전은 `1.0.0`으로 고정합니다. 같은 버전의 이전 시험본을 사용 중이면 설치 ZIP을 업로드해 현재 플러그인을 교체하고 캐시를 비우세요. [워드프레스의 버전 비교](https://developer.wordpress.org/reference/functions/wp_update_plugins/)에서 같은 번호는 신규 업데이트로 처리되지 않습니다. 준비본은 `SHA256SUMS`의 체크섬으로 구별할 수 있습니다.

0.7.0에서 업데이트하면 게시물과 집계, 이미 잠근 승자를 유지합니다. 0.5.1로 작성한 게시물을 다시 열었을 때 실험 이름, 트래픽 비율, 미리보기 키, 통계와 승자 설정을 확인합니다. 그룹 안에서 블록을 복제하면 복제본은 독립적으로 집계를 시작합니다. 실험 이름은 유니코드 코드 포인트 120개까지 저장할 수 있습니다.

## 실험과 복원 점검

- 전환 목표에는 노출마다 무작위 전환 ID를 사용합니다. 일시적인 전송 오류에는 최대 세 번 더 요청합니다. 사이트의 `abtest_block_receipts` 테이블에는 중복 확인용 참조값과 만료 시각만 보관합니다. 첫 대상 전환에 생성되며 만료된 항목은 후속 요청에서 정리합니다.
- 새 무작위 배정의 유효 노출에 대해 현재 설정한 비율별로 Pearson 카이제곱 검정을 적용합니다. 각 안의 기대값이 5 이상이고 유의수준 0.001 기준을 넘으면 새 자동 승자 선정을 보류합니다. 이전 빌드의 노출은 이 진단에 소급 적용하지 않습니다.
- 표본 계산기는 새 실험을 가정해 검정력 80%, 양측 유의수준 5%로 계산합니다. 세 안이면 A와 비교할 두 쌍에 유의수준을 나눕니다. 실제 자동 판정과 종료일을 보장하지 않습니다.
- 승자 적용 시 원래 실험과 결과 블록, 위치가 편집 전용 글 메타에 남습니다. 기존 백업이 없는 과거 실험에는 복원 버튼이 없습니다. 백업에는 공개하지 않은 안의 내용도 포함되므로 데이터 보관 안내에 반영하세요.
- 데모 예약과 가이드 다운로드 템플릿은 실제 완료 신호 연결이 필요합니다. 대상 시뮬레이터는 입력한 조건만 검사하며, 브라우저의 실제 기기 감지나 동의 설정과 다를 수 있습니다.

## 다국어 자료

영어 원문에 19개 언어의 번역을 더했습니다. 한국어, 일본어, 중국어 간체, 독일어, 스페인어, 프랑스어, 브라질 포르투갈어, 이탈리아어, 네덜란드어, 폴란드어, 러시아어, 튀르키예어, 베트남어, 페르시아어, 인도네시아어, 스웨덴어, 체코어, 헝가리어, 아랍어를 지원합니다.

- **최초 플러그인 제출**에는 기존과 같이 `wptypia-ab-test-block.zip` 하나만 사용합니다. 제출 ZIP과 SVN의 trunk, tags에는 번역 파일이 없습니다. WordPress.org 언어팩이 있으면 워드프레스가 설치하며 번역이 없는 문자열은 영어로 표시합니다. 개인 프로필의 언어를 변경하면 편집기 언어가 바뀝니다. 방문자에게 표시하는 안내는 사이트 언어를 따릅니다. 작성자가 저장한 콘텐츠는 그대로 둡니다.
- **승인 후 디렉터리 자료**는 `wordpress-org-assets.zip` 안의 `assets/`를 SVN 최상위에 배치합니다. 기본 및 고해상도 배너 40장, 스크린샷 140장, 아이콘 2장과 데모 설정이 들어 있습니다. 이미지 7장의 순서는 모든 언어에서 동일합니다. 제목 및 캡션 등 디렉터리의 텍스트 번역은 별도로 관리합니다.
- **번역 검수용** `localization-review.ko.html`은 인터넷 연결 없이 20개 언어의 배너, 화면과 435개 원문을 비교할 수 있습니다. `translation-sources.zip`에는 POT 서식과 19개 PO 원본이 있습니다. 검수 자료는 SVN에 올리지 않습니다. `bun run i18n:test-packs`로 만든 `dist/test-language-packs/plugins/` 파일은 테스트 사이트의 `wp-content/languages/plugins/`에서만 확인하세요.
- **공식 언어팩**은 별도 절차입니다. AI가 작성한 번역 초안은 해당 언어에 능통한 사람이 검수하기 전에 translate.wordpress.org에 제출하지 마세요. [Polyglots 작성자 지침](https://make.wordpress.org/polyglots/handbook/plugin-theme-authors-guide/)에 따라 지역별 용어집과 문맥을 확인합니다. 공식 언어팩과 동봉 번역이 함께 설치되면 워드프레스가 공식 파일을 먼저 읽습니다.
- **실제 표시 확인**은 승인 후 언어별 디렉터리에서 배너와 스크린샷을 점검합니다. WordPress.org의 이미지 캐시 갱신에는 시간이 걸릴 수 있습니다. 심사 승인, 공식 언어팩 생성, 현지어 검수는 이번 로컬 테스트의 범위에 포함되지 않습니다.
