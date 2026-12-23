$ErrorActionPreference = "Stop"
if (Test-Path ./build/shiying-key.pk8) {throw 'Existing signing key'}
$rsa = [System.Security.Cryptography.RSA]::Create(3072)
$req = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new('CN=Shiying Android Local', $rsa, [Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
$cert = $req.CreateSelfSigned([DateTimeOffset]::UtcNow.AddYears(-3),[DateTimeOffset]::UtcNow.AddYears(30))
[IO.File]::WriteAllBytes((Join-Path (Get-Location) './build/shiying-key.pk8'),$rsa.ExportPkcs8PrivateKey())
[IO.File]::WriteAllBytes((Join-Path (Get-Location) './build/shiying-cert.der'),$cert.RawData)
$cert.Subject
