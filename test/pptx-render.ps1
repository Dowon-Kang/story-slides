# PowerPoint로 PPTX를 열어 장마다 PNG로 내보냄 (읽기 전용, 창 없이)
param([string]$Dir)
$ppt = New-Object -ComObject PowerPoint.Application
try {
  foreach ($f in Get-ChildItem -Path $Dir -Filter *.pptx) {
    $outDir = Join-Path $Dir ($f.BaseName)
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
    $pres = $ppt.Presentations.Open($f.FullName, -1, 0, 0)
    $n = $pres.Slides.Count
    for ($i = 1; $i -le $n; $i++) {
      $pres.Slides.Item($i).Export((Join-Path $outDir ("s{0:D2}.png" -f $i)), 'PNG', 1280, 720)
    }
    Write-Output ("{0}: {1} slides" -f $f.Name, $n)
    $pres.Close()
  }
} finally {
  $ppt.Quit()
  [System.Runtime.Interopservices.Marshal]::ReleaseComObject($ppt) | Out-Null
}
