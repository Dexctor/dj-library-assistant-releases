# slskd tiers gratuit, séparé de DJ Assistant. Aucun service Windows installé.
$ErrorActionPreference = 'Stop'
try {
    $djConnectorRoot = Join-Path $env:LOCALAPPDATA 'DJLibraryAssistant-slskd'
    $djConnectorBinary = Join-Path $djConnectorRoot '0.26.2'
    $djConnectorData = Join-Path $djConnectorRoot 'donnees'
    $djConnectorDownloads = Join-Path ([Environment]::GetFolderPath('MyMusic')) 'DJ Assistant - Soulseek'
    $djConnectorConfig = Join-Path $djConnectorData 'slskd.yml'
    $djConnectorKeyFile = Join-Path $djConnectorData 'cle-api.txt'
    New-Item -ItemType Directory -Path $djConnectorRoot,$djConnectorData,$djConnectorDownloads -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $djConnectorData 'incomplets') -Force | Out-Null
    $djExisting = Get-CimInstance Win32_Process -Filter "name='slskd.exe'" | Where-Object { $_.ExecutablePath -eq (Join-Path $djConnectorBinary 'slskd.exe') }
    if ($djExisting) { Write-Host 'Le connecteur est déjà démarré.' }
    else {
        if (-not (Test-Path -LiteralPath (Join-Path $djConnectorBinary 'slskd.exe'))) {
            Write-Host 'Téléchargement gratuit de slskd 0.26.2 depuis GitHub (environ 56 Mo)...'
            $djArchive = Join-Path $djConnectorRoot 'slskd-0.26.2-win-x64.zip'
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -UseBasicParsing -Uri 'https://github.com/slskd/slskd/releases/download/0.26.2/slskd-0.26.2-win-x64.zip' -OutFile $djArchive
            $djExpectedHash = 'ffe186ecbedce15bf19b6a690c6213c669f34acc793ef53aa92390a5cd9c48f0'
            if ((Get-FileHash -LiteralPath $djArchive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $djExpectedHash) { throw "L'empreinte de la publication slskd ne correspond pas. Installation arrêtée." }
            Expand-Archive -LiteralPath $djArchive -DestinationPath $djConnectorBinary -Force
        }
        if (-not (Test-Path -LiteralPath $djConnectorConfig)) {
            $djRandom = [Security.Cryptography.RandomNumberGenerator]::Create()
            $djRandomBytes = New-Object byte[] 32
            $djRandom.GetBytes($djRandomBytes); $djConnectorKey = [Convert]::ToBase64String($djRandomBytes)
            $djRandom.GetBytes($djRandomBytes); $djWebPassword = [Convert]::ToBase64String($djRandomBytes)
            $djRandom.Dispose()
            $djYamlDownloads = $djConnectorDownloads.Replace("'", "''")
            $djIncomplete = (Join-Path $djConnectorData 'incomplets').Replace("'", "''")
            @"
flags:
  no_version_check: true
web:
  port: 5030
  ip_address: 127.0.0.1
  https:
    disabled: true
  authentication:
    username: djassistant
    password: '$djWebPassword'
    api_keys:
      djassistant:
        key: '$djConnectorKey'
        role: administrator
        cidr: 127.0.0.1/32
directories:
  downloads: '$djYamlDownloads'
  incomplete: '$djIncomplete'
"@ | Set-Content -LiteralPath $djConnectorConfig -Encoding UTF8
            Set-Content -LiteralPath $djConnectorKeyFile -Value $djConnectorKey -Encoding UTF8
            $djConnectorKey = $null; $djWebPassword = $null
        }
        Write-Host 'Le compte Soulseek et les règles de ce réseau sont indépendants de Spotify.'
        Write-Host 'Utilisez uniquement des fichiers dont le téléchargement et le partage sont autorisés.'
        $djUsername = Read-Host 'Votre identifiant Soulseek'
        if ([string]::IsNullOrWhiteSpace($djUsername)) { throw 'Identifiant vide : aucune connexion lancée.' }
        $djSecret = Read-Host 'Votre mot de passe Soulseek (non enregistré)' -AsSecureString
        $djBstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($djSecret)
        $djOldUsername = $env:SLSKD_SLSK_USERNAME
        $djOldPassword = $env:SLSKD_SLSK_PASSWORD
        try {
            $env:SLSKD_SLSK_USERNAME = $djUsername
            $env:SLSKD_SLSK_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($djBstr)
            $djProcess = Start-Process -FilePath (Join-Path $djConnectorBinary 'slskd.exe') -ArgumentList @('--app-dir',('"' + $djConnectorData + '"'),'--config',('"' + $djConnectorConfig + '"')) -WorkingDirectory $djConnectorBinary -WindowStyle Hidden -PassThru
            Write-Host "Connecteur démarré (processus $($djProcess.Id)). Aucun service permanent installé."
        }
        finally {
            $env:SLSKD_SLSK_USERNAME = $djOldUsername
            $env:SLSKD_SLSK_PASSWORD = $djOldPassword
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($djBstr)
            $djSecret.Dispose()
        }
    }
    Write-Host ''
    Write-Host 'Dans Mes playlists > Soulseek > Connexion locale :'
    Write-Host 'Adresse : http://127.0.0.1:5030'
    Write-Host "Clé API : copiez le contenu du fichier $djConnectorKeyFile"
    Write-Host "Dossier downloads : $djConnectorDownloads"
    Write-Host "Configuration et journaux slskd : $djConnectorData"
    Write-Host 'Ne partagez pas ce dossier de configuration : il contient la clé API locale.'
    Write-Host 'Pour arrêter le connecteur, terminez slskd dans le Gestionnaire des tâches.'
}
catch { Write-Host "Impossible de démarrer le connecteur : $($_.Exception.Message)" -ForegroundColor Red }
Read-Host 'Entrée pour fermer'
