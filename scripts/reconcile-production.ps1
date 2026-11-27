$ErrorActionPreference = 'Stop'
$service = gcloud.cmd run services describe bryan-technical-afss --project=technical-afss --region=australia-southeast1 --format=json --quiet | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Cannot read production service' }
$envItems = $service.spec.template.spec.containers[0].env
$baseUrl = ($envItems | Where-Object name -eq 'SIMPRO_BASE_URL').value
$tokenEnv = $envItems | Where-Object name -eq 'SIMPRO_TOKEN'
$token = $tokenEnv.value
if (-not $token) {
    $ref = $tokenEnv.valueFrom.secretKeyRef
    $token = gcloud.cmd secrets versions access $ref.key --secret=$($ref.name) --project=technical-afss --quiet
    if ($LASTEXITCODE -ne 0) { throw 'Cannot access configured SimPRO credential' }
}
if (-not $token -or -not $baseUrl) { throw 'Missing SimPRO configuration' }
$headers = @{ Authorization = 'Bearer ' + $token.Trim(); 'Content-Type' = 'application/json' }
$summaries = @()
foreach ($company in @(1, 8, 10)) {
    foreach ($stage in @('Pending', 'Progress')) {
        $items = @()
        for ($page = 1; $page -le 10; $page++) {
            $uri = $baseUrl + '/api/v1.0/companies/' + $company + '/jobs/?pageSize=250&columns=ID,Stage,Technicians,Total,Totals&Stage=' + $stage + '&page=' + $page
            $batch = Invoke-RestMethod -Uri $uri -Headers $headers -TimeoutSec 60
            if ($batch -isnot [array]) { throw 'Unexpected SimPRO list response' }
            $items += $batch
            if ($batch.Count -lt 250) { break }
            if ($page -eq 10) { throw 'Incomplete job pagination' }
        }
        if ($company -ne 8) { $items = @($items | Where-Object { $_.Technicians.ID -contains 1126 }) }
        $key = 'gs://technical-afss-cache/afss-v4-' + $company + '-' + $stage.ToLower() + '-cache.json'
        $snapshot = gcloud.cmd storage cat $key --project=technical-afss | ConvertFrom-Json
        if ($LASTEXITCODE -ne 0) { throw 'Cannot read production snapshot' }
        $liveIds = @($items | ForEach-Object { [string]$_.ID })
        $cachedIds = @($snapshot.data | ForEach-Object { [string]$_.ID })
        $liveValue = ($items | ForEach-Object { [double]$_.Total.ExTax } | Measure-Object -Sum).Sum
        $cachedValue = ($snapshot.data | ForEach-Object { [double]$_.Total.ExTax } | Measure-Object -Sum).Sum
        $row = [pscustomobject]@{
            company=$company; stage=$stage; simproJobs=$liveIds.Count; snapshotJobs=$cachedIds.Count
            missingJobs=@($liveIds | Where-Object { $_ -notin $cachedIds }).Count
            removedJobsStillCached=@($cachedIds | Where-Object { $_ -notin $liveIds }).Count
            simproValue=[math]::Round($liveValue, 2); snapshotValue=[math]::Round($cachedValue, 2)
            snapshotUtc=[DateTimeOffset]::FromUnixTimeMilliseconds($snapshot.ts).ToString('o')
        }
        $summaries += $row
        $row | ConvertTo-Json -Compress
    }
}
$summaries | ConvertTo-Json | Set-Content -LiteralPath artifacts/release-20261117/reconciliation.json
