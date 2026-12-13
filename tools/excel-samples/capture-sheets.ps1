# Excelの見本（works/files/*.xlsx）を本物のExcelで開き、シートの一部を画像にする
# 使い方：powershell -ExecutionPolicy Bypass -File tools\excel-samples\capture-sheets.ps1
# 画像は tools\excel-samples\work\ に PNG で出る（ここから webp にして images/ へ置く）
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$out  = Join-Path $PSScriptRoot 'work'
New-Item -ItemType Directory -Force $out | Out-Null

# ファイル名, シート名, 撮る範囲
$targets = @(
  @('shogo-6items-sample',  '照合',          'A1:D18'),
  @('iryo-shogo-sample',    '3_照合結果',    'A1:J9'),
  @('survey-input-sample',  '入力シート',    'A1:J11'),
  @('buppan-input-sample',  '出品データ',    'A1:K12'),
  @('inquiry-log-sample',   '対応記録',      'A1:J9'),
  @('koumuten-jimu-sample', '2_見学会の予約', 'A1:L7'),
  @('buppan-renkei-sample', '4_在庫',        'A1:I13'),
  @('buppan-renkei-sample', '3_販売',        'A1:K12'),
  @('buppan-renkei-sample', '5_月別の集計',  'A1:H7')
)

$excel = New-Object -ComObject Excel.Application
$excel.Visible = $false
$excel.DisplayAlerts = $false
try {
  foreach ($t in $targets) {
    $path = Join-Path $root ("works\files\" + $t[0] + ".xlsx")
    $wb = $excel.Workbooks.Open($path, 0, $true)   # 読み取り専用で開く
    $excel.CalculateFull()
    $ws = $wb.Worksheets.Item($t[1])
    $ws.Activate()
    $excel.ActiveWindow.DisplayGridlines = $true
    $rng = $ws.Range($t[2])
    # 画面に見えるとおりに（条件付き書式の色も入る）クリップボードへコピー
    $rng.CopyPicture(1, 2) | Out-Null   # 1=xlScreen, 2=xlBitmap
    Start-Sleep -Milliseconds 400
    $img = [System.Windows.Forms.Clipboard]::GetImage()
    if ($img -eq $null) { Write-Output ("失敗: " + $t[0]) }
    else {
      $name = $t[0]
      if ($t[0] -eq 'buppan-renkei-sample') { $name = $t[0] + '-' + $t[1].Substring(0,1) }
      $png = Join-Path $out ($name + ".png")
      $img.Save($png, [System.Drawing.Imaging.ImageFormat]::Png)
      Write-Output ("保存: " + $png + " (" + $img.Width + "x" + $img.Height + ")")
    }
    $wb.Close($false)
  }
}
finally {
  $excel.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel) | Out-Null
}
