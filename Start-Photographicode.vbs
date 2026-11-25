' Starts Photographicode publicly (Cloudflare tunnel + server) with no console window.
' Public link is written to data\PUBLIC-URL.txt. Copy this file to shell:startup to start on boot.
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.Run "node public-launch.mjs", 0, False
