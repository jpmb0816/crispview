; CrispView Windows installer (Inno Setup 6). Built by `npm run package`:
;   ISCC /DAppVersion=<ver> /DSrcDir=<abs dist> /O<abs release> installer\crispview.iss
; Installs per user (no admin) to %LOCALAPPDATA%\Programs\CrispView\extension. The folder never changes,
; so Chrome keeps the same unpacked-extension ID and the user's settings across updates.
#ifndef AppVersion
  #define AppVersion "0.0.0"
#endif
#ifndef SrcDir
  #define SrcDir "..\dist"
#endif
#define AppGuid "8F3C2A51-6B7D-4E2F-9C1A-3D5E7B9A0C42"

[Setup]
AppId={{{#AppGuid}}
AppName=CrispView
AppVersion={#AppVersion}
AppVerName=CrispView {#AppVersion}
AppPublisher=jpmb0816
AppPublisherURL=https://github.com/jpmb0816/crispview
AppSupportURL=https://github.com/jpmb0816/crispview/issues
DefaultDirName={autopf}\CrispView
DisableDirPage=auto
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputBaseFilename=CrispView-Setup-{#AppVersion}
SetupIconFile=crispview.ico
UninstallDisplayIcon={app}\crispview.ico
UninstallDisplayName=CrispView (Chrome extension)
VersionInfoVersion={#AppVersion}
VersionInfoDescription=CrispView setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=no

[InstallDelete]
; Start from a clean extension folder so files removed in a new version don't linger.
Type: filesandordirs; Name: "{app}\extension"
; Leftovers from the earlier PowerShell installer.
Type: files; Name: "{app}\installer.ps1"
Type: files; Name: "{app}\Uninstall CrispView.cmd"

[Files]
Source: "{#SrcDir}\*"; DestDir: "{app}\extension"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "crispview.ico"; DestDir: "{app}"; Flags: ignoreversion

[UninstallDelete]
Type: filesandordirs; Name: "{app}\extension"

[Code]
const
  UninstKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\{{#AppGuid}}_is1';
  OldUninstKey = 'Software\Microsoft\Windows\CurrentVersion\Uninstall\CrispView';
  CRLF = #13#10;

var
  Mode: string; // install, update, repair or downgrade
  InstalledVer: string;
  GuidePage: TWizardPage;
  GuideText: TNewStaticText;
  PathEdit: TNewEdit;
  CopyBtn, OpenBtn: TNewButton;

function ExtensionDir(): string;
begin
  Result := ExpandConstant('{app}\extension');
end;

// Chrome first, then Edge, from the App Paths registry keys.
function FindBrowser(var Exe, Page: string): Boolean;
begin
  Result := True;
  Page := 'chrome://extensions';
  if RegQueryStringValue(HKCU, 'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe', '', Exe) and FileExists(Exe) then Exit;
  if RegQueryStringValue(HKLM, 'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe', '', Exe) and FileExists(Exe) then Exit;
  Page := 'edge://extensions';
  if RegQueryStringValue(HKCU, 'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe', '', Exe) and FileExists(Exe) then Exit;
  if RegQueryStringValue(HKLM, 'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe', '', Exe) and FileExists(Exe) then Exit;
  Result := False;
end;

procedure OpenExtensionsPage();
var Exe, Page: string; Code: Integer;
begin
  if FindBrowser(Exe, Page) then
    ShellExec('', Exe, Page, '', SW_SHOWNORMAL, ewNoWait, Code)
  else
    MsgBox('Chrome was not found. Open chrome://extensions in your browser.', mbInformation, MB_OK);
end;

procedure CopyPath();
var Code: Integer; P: string;
begin
  P := ExtensionDir();
  StringChangeEx(P, '''', '''''', True);
  Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
    '-NoProfile -NonInteractive -Command "Set-Clipboard -Value ''' + P + '''"', '', SW_HIDE, ewWaitUntilTerminated, Code);
end;

procedure CopyClick(Sender: TObject);
begin
  CopyPath();
  MsgBox('Copied:' + CRLF + ExtensionDir(), mbInformation, MB_OK);
end;

procedure OpenClick(Sender: TObject);
begin
  OpenExtensionsPage();
end;

procedure RunUninstaller();
var S: string; Code: Integer;
begin
  if RegQueryStringValue(HKCU, UninstKey, 'UninstallString', S) then
    Exec(RemoveQuotes(S), '', '', SW_SHOWNORMAL, ewNoWait, Code);
end;

function InitializeSetup(): Boolean;
var R, Cmp: Integer; Cur, Inst: Int64;
begin
  Result := True;
  Mode := 'install';
  if not RegQueryStringValue(HKCU, UninstKey, 'DisplayVersion', InstalledVer) then begin
    // Installed by the earlier PowerShell installer: treat it as an update.
    if RegQueryStringValue(HKCU, OldUninstKey, 'DisplayVersion', InstalledVer) then Mode := 'update';
    Exit;
  end;
  if not (StrToVersion(InstalledVer, Inst) and StrToVersion('{#AppVersion}', Cur)) then begin
    Mode := 'update';
    Exit;
  end;
  Cmp := ComparePackedVersion(Cur, Inst);
  if Cmp > 0 then begin
    Mode := 'update';
    if not WizardSilent then
      Result := MsgBox('CrispView ' + InstalledVer + ' is installed.' + CRLF + CRLF +
        'Update it to {#AppVersion}? Your settings in Chrome are kept.', mbConfirmation, MB_OKCANCEL) = IDOK;
    Exit;
  end;
  if Cmp = 0 then Mode := 'repair' else Mode := 'downgrade';
  if WizardSilent then Exit;
  if Cmp = 0 then
    R := MsgBox('CrispView {#AppVersion} is already installed.' + CRLF + CRLF +
      'Yes: Repair (reinstall the extension files)' + CRLF + 'No: Uninstall CrispView' + CRLF + 'Cancel: Exit',
      mbConfirmation, MB_YESNOCANCEL)
  else
    R := MsgBox('A newer CrispView (' + InstalledVer + ') is installed.' + CRLF + CRLF +
      'Yes: Install {#AppVersion} anyway' + CRLF + 'No: Uninstall CrispView' + CRLF + 'Cancel: Exit',
      mbConfirmation, MB_YESNOCANCEL);
  if R = IDNO then RunUninstaller();
  Result := R = IDYES;
end;

procedure InitializeWizard();
begin
  GuidePage := CreateCustomPage(wpInstalling, 'Add CrispView to Chrome', 'One more step in your browser.');
  GuideText := TNewStaticText.Create(GuidePage);
  GuideText.Parent := GuidePage.Surface;
  GuideText.WordWrap := True;
  GuideText.Width := GuidePage.SurfaceWidth;
  PathEdit := TNewEdit.Create(GuidePage);
  PathEdit.Parent := GuidePage.Surface;
  PathEdit.ReadOnly := True;
  PathEdit.Width := GuidePage.SurfaceWidth;
  CopyBtn := TNewButton.Create(GuidePage);
  CopyBtn.Parent := GuidePage.Surface;
  CopyBtn.Caption := 'Copy path';
  CopyBtn.Width := ScaleX(110);
  CopyBtn.Height := ScaleY(26);
  CopyBtn.OnClick := @CopyClick;
  OpenBtn := TNewButton.Create(GuidePage);
  OpenBtn.Parent := GuidePage.Surface;
  OpenBtn.Caption := 'Open Chrome extensions';
  OpenBtn.Width := ScaleX(170);
  OpenBtn.Height := ScaleY(26);
  OpenBtn.Left := CopyBtn.Width + ScaleX(8);
  OpenBtn.OnClick := @OpenClick;
  // Vertical layout is finished in CurPageChanged, once the text (and its height) is known.
end;

procedure CurPageChanged(CurPageID: Integer);
begin
  if CurPageID <> GuidePage.ID then Exit;
  if Mode = 'install' then
    GuideText.Caption :=
      '1. Click "Open Chrome extensions" below (or go to chrome://extensions).' + CRLF +
      '2. Turn on "Developer mode" (top right).' + CRLF +
      '3. Click "Load unpacked".' + CRLF +
      '4. In the folder picker, click the address bar, paste the path below (Ctrl+V, it is already copied), press Enter, then click "Select Folder".' + CRLF +
      '5. Pin CrispView: puzzle-piece icon > pin. Reload tabs that already have a video.' + CRLF + CRLF +
      'Keep this folder: Chrome loads CrispView from it.'
  else
    GuideText.Caption :=
      '1. Click "Open Chrome extensions" below (or go to chrome://extensions).' + CRLF +
      '2. Click the reload arrow on the CrispView card (or restart Chrome).' + CRLF +
      '3. Reload tabs that already have a video. Your settings are kept.' + CRLF + CRLF +
      'If CrispView is not listed, turn on "Developer mode", click "Load unpacked" and paste this folder (already copied):';
  PathEdit.Text := ExtensionDir();
  PathEdit.Top := GuideText.Top + GuideText.Height + ScaleY(12);
  CopyBtn.Top := PathEdit.Top + PathEdit.Height + ScaleY(10);
  OpenBtn.Top := CopyBtn.Top;
  CopyPath();
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    RegDeleteKeyIncludingSubkeys(HKCU, OldUninstKey);
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
begin
  if (CurUninstallStep = usPostUninstall) and not UninstallSilent then
    if MsgBox('CrispView files were removed.' + CRLF + CRLF +
      'Last step, remove it from Chrome:' + CRLF +
      '1. Open chrome://extensions (Edge: edge://extensions).' + CRLF +
      '2. Find CrispView (it may show an error now that its folder is gone).' + CRLF +
      '3. Click "Remove" and confirm.' + CRLF +
      '4. Optional: turn off "Developer mode" if you use no other unpacked extensions.' + CRLF + CRLF +
      'Open the extensions page now?', mbInformation, MB_YESNO) = IDYES then
      OpenExtensionsPage();
end;
