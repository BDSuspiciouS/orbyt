; Extra installer steps for Orbyt.
; Earlier test builds were called "Nova" (appId app.nova.iptv). Windows sees that as a different app,
; so the normal in-place update does not catch it. Here we find it, close it and uninstall it silently.
; Its data folder (%APPDATA%\Nova) is kept: Orbyt copies login, favourites and progress from it on first start.
; Orbyt itself (same appId, higher version) is updated in place by electron-builder's own logic.

!define NOVA_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\752fecc9-fab2-5599-90a0-d000c5fae216"

!macro customInit
  Push $0
  Push $1
  StrCpy $1 "HKCU"
  ReadRegStr $0 HKCU "${NOVA_KEY}" "QuietUninstallString"
  StrCmp $0 "" 0 orbyt_nova_found
  StrCpy $1 "HKLM"
  ReadRegStr $0 HKLM "${NOVA_KEY}" "QuietUninstallString"
  StrCmp $0 "" orbyt_nova_done orbyt_nova_found

  orbyt_nova_found:
    nsExec::Exec 'taskkill /F /T /IM Nova.exe'
    Pop $R9
    ExecWait '$0'
    ; the uninstaller may hand off to a temp copy: wait until its registry entry is gone (max ~20 s)
    StrCpy $R8 0
  orbyt_nova_wait:
    StrCmp $1 "HKLM" 0 +3
      ReadRegStr $R7 HKLM "${NOVA_KEY}" "DisplayName"
      Goto +2
      ReadRegStr $R7 HKCU "${NOVA_KEY}" "DisplayName"
    StrCmp $R7 "" orbyt_nova_done
    IntOp $R8 $R8 + 1
    IntCmp $R8 40 orbyt_nova_done
    Sleep 500
    Goto orbyt_nova_wait

  orbyt_nova_done:
  Pop $1
  Pop $0
!macroend
