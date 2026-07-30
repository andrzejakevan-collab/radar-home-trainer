Set shell = CreateObject("WScript.Shell")
' Ferme la fenêtre RadarVite + process sur le port 5173
shell.Run "cmd /c taskkill /FI ""WINDOWTITLE eq RadarVite*"" /F", 0, True
shell.Run "cmd /c for /f ""tokens=5"" %a in ('netstat -ano ^| findstr :5173 ^| findstr LISTENING') do taskkill /PID %a /F", 0, True
