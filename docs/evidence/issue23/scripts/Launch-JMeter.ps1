param([Parameter(Mandatory=$true)][string]$JMeter,[Parameter(Mandatory=$true)][string]$ArgsJson)
$ErrorActionPreference='Stop'
if(-not(Test-Path -LiteralPath $JMeter -PathType Leaf)){throw 'JMeter executable missing'}
$arguments=@(Get-Content -LiteralPath $ArgsJson -Raw | ConvertFrom-Json)
& $JMeter @arguments
exit $LASTEXITCODE