# BudgetPro 1.1

계정별 예산과 집행 금액을 입력하고 보고용 문장을 복사하는 Windows 데스크톱 앱입니다.

## 실행 및 빌드

Python 3.13과 Microsoft Edge WebView2 Runtime을 사용합니다.

```powershell
py -m venv .venv
.venv\Scripts\python -m pip install -r requirements-build.txt
.venv\Scripts\python main.py
.venv\Scripts\python -m PyInstaller --noconfirm BudgetPro.spec
```

실행 파일: `dist/BudgetPro/BudgetPro.exe`. 배포할 때는 `BudgetPro` 폴더 전체를 전달합니다. 실행 중 패키지를 설치하거나 다운로드하지 않습니다.

## 저장과 복구

- 금액 또는 계정을 변경한 후 **저장** 버튼이나 `Ctrl+S`로 확정합니다. 저장하지 않은 변경은 상태 표시와 종료 확인으로 안내합니다.
- 원본 데이터는 프로젝트의 `Data/budget_config.json`입니다. 소스 실행과 프로젝트의 `dist/BudgetPro/BudgetPro.exe` 실행은 같은 `Data` 폴더를 사용합니다.
- 실행 파일 폴더만 다른 위치에 배포하면 실행 파일 옆에 `Data`를 생성합니다. 기존 데이터를 함께 옮기려면 해당 폴더에 `Data`도 복사합니다.
- 첫 실행 시 `Data`에 데이터가 없으면 기존 `%APPDATA%/BudgetPro/budget_config.json`, 프로젝트 루트의 `budget_config.json` 순서로 이전합니다. 원본과 `budget_config.migration.json`을 보존합니다.
- 저장은 임시 파일 기록 후 교체하며, 직전 저장 상태를 `budget_config.json.bak`에 보관합니다.
- 데이터 읽기에 실패하면 자동으로 빈 데이터로 덮어쓰지 않습니다. 백업이 있으면 화면에서 복구할 수 있고, 복구 전 파일은 `.damaged` 파일로 보존합니다.
- 계정은 고유 ID로 관리합니다. 이름 변경은 금액을 유지하며, 삭제한 계정은 재시작 시 다시 추가되지 않습니다.
- 여러 앱 창이 같은 데이터를 저장하면 먼저 저장한 변경을 유지하고, 나중 저장에는 다시 불러오기를 요구합니다.
- 구형 브라우저 저장소에만 남은 값은 자동 이전하지 않습니다. 업데이트 전 기존 앱의 파일 저장값을 확인해야 합니다.

## 계산 기준

금액은 0~999,999,999,999원의 정수입니다. 공란은 0원으로 처리합니다. 쉼표는 천 단위 표기만 허용하며 소수, 음수, 지수 표기는 거부합니다. 미집행액은 원 단위로 뺀 뒤 보고 문장에서 천 원 미만을 0 방향으로 절사합니다. 원 단위 결과는 정확한 잔액을 표시합니다. 예산이 0원이면 집행률은 산정 불가로 표시합니다.

## 검증

```powershell
py -m unittest discover -s tests -v
npm install
npm test
npm run test:ui
py tests/native_smoke.py
```

UI 테스트는 설치된 Microsoft Edge를 사용합니다. 임시 브라우저 데이터로 검증하며 사용자 예산 파일을 수정하지 않습니다. 화면 캡처는 `test-results/`에 생성됩니다.

## GitHub 백업

소스, 테스트, 의존성 버전, 빌드 설정을 Git으로 관리합니다. `Data` 폴더 전체와 빌드 결과는 커밋하지 않습니다. 사용자 데이터의 별도 장기 백업은 `Data` 폴더를 대상으로 합니다.

프로젝트에는 소스·테스트·빌드 설정과 최신 `dist`를 유지합니다. `build`, `test-results`, `__pycache__`는 다시 생성할 수 있는 중간 결과입니다. 이전 위치에서 수집한 데이터 사본은 `Data/legacy`에 보관합니다.

```powershell
git add main.py storage.py ui tests README.md requirements*.txt package*.json BudgetPro.spec .gitignore
git commit -m "Describe the update"
git push origin main
```

아이콘: Lucide 1.8.0, ISC 라이선스 (`ui/vendor/lucide.LICENSE`). 앱 아이콘은 기존 프로젝트 자산을 사용합니다.
