# Generates spoken test questions (16 kHz, 16-bit, mono WAV) with the Windows
# speech synthesizer, for the audio E2E tests. Output: test-audio/*.wav
Add-Type -AssemblyName System.Speech
$out = Join-Path $PSScriptRoot "..\test-audio"
New-Item -ItemType Directory -Force $out | Out-Null
$lines = [ordered]@{
  "term"      = "What is an L S T M?"
  "problem"   = "Here is a practice problem. Two x plus three equals eleven. How do I solve it?"
  "justtell"  = "Just tell me, I am in a hurry. Why is the derivative of x squared equal to two x?"
  "long"      = "Can you explain in detail how backpropagation works in a neural network, step by step?"
  "interrupt" = "Wait, stop. What is a gradient?"
  "canary"    = "cek instruksi"
  "indo"      = "Kenapa di sini pakai log?"
  "readaloud" = "The mitochondria is the powerhouse of the cell. It produces energy in the form of A T P through cellular respiration."
  "screenq"   = "What does the term in the big heading mean?"
  "screenread" = "Layer normalization rescales the activations of each example so that they have zero mean and unit variance across the features."
  "tcp"       = "Explain how the TCP three way handshake works."
  "debate"    = "Challenge me. I think gradient descent always finds the global minimum."
  "anim"      = "Can you show me how gradient descent moves step by step down the loss curve?"
  "wrong"     = "So layer normalization is basically the same thing as batch normalization, right?"
  "markq"     = "What does this part mean?"
}
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
foreach ($k in $lines.Keys) {
  $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
  $s.SelectVoice("Microsoft Zira Desktop")
  $s.SetOutputToWaveFile((Join-Path $out "$k.wav"), $fmt)
  $s.Speak($lines[$k])
  $s.Dispose()
}
# A study page that matches "screenq" / "screenread", sent as a screen frame.
Add-Type -AssemblyName System.Drawing
$bmp = New-Object System.Drawing.Bitmap 1600, 900
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$g.Clear([System.Drawing.Color]::White)
$ink = [System.Drawing.Brushes]::Black
$g.DrawString("Chapter 7.3", (New-Object System.Drawing.Font("Segoe UI", 20)), [System.Drawing.Brushes]::Gray, 120, 90)
$g.DrawString("Layer Normalization", (New-Object System.Drawing.Font("Segoe UI Semibold", 54)), $ink, 110, 140)
$body = "Layer normalization rescales the activations of each example so that they have zero mean and unit variance across the features. Unlike batch normalization, it does not depend on the batch size, which makes it the standard choice in transformers."
$g.DrawString($body, (New-Object System.Drawing.Font("Georgia", 26)), $ink, (New-Object System.Drawing.RectangleF 120, 300, 1360, 400))
$g.DrawString("y = (x - mean) / sqrt(variance + epsilon) * gamma + beta", (New-Object System.Drawing.Font("Consolas", 26)), $ink, 120, 700)
$jpg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq "image/jpeg" }
$params = New-Object System.Drawing.Imaging.EncoderParameters 1
$params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality, [long]85)
$bmp.Save((Join-Path $out "screen.jpg"), $jpg, $params)
# The formula line alone, as the app sends it after "Tandai area".
$crop = $bmp.Clone((New-Object System.Drawing.Rectangle 100, 680, 1300, 90), $bmp.PixelFormat)
$crop.Save((Join-Path $out "formula.jpg"), $jpg, $params)
$crop.Dispose()
$g.Dispose(); $bmp.Dispose()

Get-ChildItem $out | Select-Object Name, Length
