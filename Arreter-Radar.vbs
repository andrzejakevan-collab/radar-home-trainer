Set shell = CreateObject("WScript.Shell")
cmd = "cmd /c for /f ""tokens=5"" %a in ('netstat -ano ^| findstr :5173 ^| findstr LISTENING') do taskkill /PID %a /F"
shell.Run cmd, 0, True
