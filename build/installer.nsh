!macro customFinishPage
  !ifndef HIDE_RUN_AFTER_FINISH
    Function StartApp
      ; Hide the installer window immediately so clicking Finish never appears stuck
      HideWindow
      SetOutPath "$INSTDIR"
      ; Delegate launch to the signed Windows shell (explorer.exe) so CreateProcess returns
      ; immediately without blocking the NSIS UI thread during AV/EDR scans or de-elevation
      Exec '"$WINDIR\explorer.exe" "$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
    FunctionEnd

    !define MUI_FINISHPAGE_RUN
    !define MUI_FINISHPAGE_RUN_FUNCTION "StartApp"
  !endif
  !insertmacro MUI_PAGE_FINISH
!macroend
