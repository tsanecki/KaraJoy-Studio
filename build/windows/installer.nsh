!macro customInstall
  DetailPrint "Preparing KaraJoy Studio local AI environment (CPU x64)..."
  StrCpy $0 "-SkipModels"
  IfSilent kj_models_done
  MessageBox MB_YESNO|MB_ICONQUESTION "Download the default Whisper small and Demucs htdemucs models now? This requires internet and additional disk space. Choose No to download models from the AI Assistant later." IDNO kj_models_done
  StrCpy $0 ""
  MessageBox MB_YESNO|MB_ICONQUESTION "Also download the experimental MMS forced-alignment model? Check the MMS model license before commercial use (see README)." IDNO kj_models_done
  StrCpy $0 "-IncludeMMS"
  kj_models_done:
  StrCpy $1 1
  ClearErrors
  ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "$INSTDIR\resources\win-ai\setup-ai.ps1" $0' $1
  IfErrors kj_ai_failed
  StrCmp $1 0 kj_ai_done
  kj_ai_failed:
    MessageBox MB_OK|MB_ICONSTOP "AI setup failed. See %LOCALAPPDATA%\KaraJoyStudio\AI\setup.log. Run the installer again to repair." /SD IDOK
    SetErrorLevel 1
    Abort
  kj_ai_done:
!macroend
