; Per user, no administrator: Luna must be able to replace itself when updating.
; makensis -DVERSION=x.y.z -DEXE=... -DOUT=... installer.nsi
Unicode true
Name "Luna"
OutFile "${OUT}"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\Luna"
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\Luna"

Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Section
  SetOutPath "$INSTDIR"
  File "/oname=luna.exe" "${EXE}"
  WriteUninstaller "$INSTDIR\uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Luna.lnk" "$INSTDIR\luna.exe"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "Luna (beta)"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\luna.exe"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\uninstall.exe"'
SectionEnd

; The user's data in %LOCALAPPDATA%\luna is kept.
Section "Uninstall"
  Delete "$INSTDIR\luna.exe"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\Luna.lnk"
  DeleteRegKey HKCU "${UNINSTALL}"
SectionEnd
