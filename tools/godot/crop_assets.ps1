param(
    [string]$RepoRoot = "E:\StampGo_Project",
    [string]$RawAssetDir = "E:\StampGo_Project\에셋",
    [string]$GodotExe = "godot"
)

$ErrorActionPreference = "Continue"

$ScriptPath = Join-Path $RepoRoot "tools\godot\crop_sheets.gd"
$OutRoot = Join-Path $RepoRoot "public\assets"
$ExpectedCount = 157

Write-Host "=== 《도장 찍고 출격!》 Godot 4 에셋 크롭 파이프라인 ==="
Write-Host "RepoRoot    : $RepoRoot"
Write-Host "RawAssetDir : $RawAssetDir"
Write-Host "GodotExe    : $GodotExe"

if (-not (Test-Path $RawAssetDir)) {
    Write-Error "원본 에셋 디렉터리를 찾을 수 없습니다: $RawAssetDir"
    exit 1
}

if (-not (Test-Path $ScriptPath)) {
    Write-Error "GDScript 파일을 찾을 수 없습니다: $ScriptPath"
    exit 1
}

# 1단계: 헤드리스 SceneTree로 시트 크롭 및 투명화 실행 ($LASTEXITCODE만으로 중단하지 않음)
& $GodotExe --headless --script $ScriptPath -- --raw="$RawAssetDir" --out="$OutRoot"
$CropExit = $LASTEXITCODE
Write-Host "crop_sheets.gd 종료 코드: $CropExit (파일 수 검증으로 성공 여부를 판정합니다)"

# 2단계: 예상 PNG 개수 검증
$PngFiles = Get-ChildItem -Path $OutRoot -Filter "*.png" -Recurse -ErrorAction SilentlyContinue
$ActualCount = if ($PngFiles) { $PngFiles.Count } else { 0 }
Write-Host "생성된 PNG 개수: $ActualCount / 예상: $ExpectedCount"

if ($ActualCount -lt $ExpectedCount) {
    Write-Warning "일부 PNG가 누락되었습니다 ($ActualCount / $ExpectedCount)."
} else {
    Write-Host "PNG 개수 검증 통과!"
}

# 3단계: 별도 단계로 Godot 프로젝트 리소스 임포트 수행
$GodotProjectFile = Join-Path $RepoRoot "project.godot"
if (Test-Path $GodotProjectFile) {
    Write-Host "Godot 프로젝트 임포트 실행 중..."
    & $GodotExe --headless --path $RepoRoot --import --quit
    Write-Host "Godot --import 종료 코드: $LASTEXITCODE"
} else {
    Write-Host "project.godot이 없어 --import 단계를 건너뜁니다. (Godot 4 프로젝트 이식 시 자동 실행)"
}

if ($ActualCount -ne $ExpectedCount) {
    exit 2
}
exit 0
