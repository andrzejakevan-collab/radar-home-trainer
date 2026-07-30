Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
projectPath = fso.GetParentFolderName(WScript.ScriptFullName)
cmd = "cmd /c cd /d """ & projectPath & """ && npm run launch"
shell.Run cmd, 0, False
