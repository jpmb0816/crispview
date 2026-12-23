; CrispView Windows installer (Inno Setup 6). Built by `npm run package`:
;   ISCC /DAppVersion=<ver> /DSrcDir=<abs dist> /O<abs release> installer\crispview.iss
; Installs per user (no admin) to %LOCALAPPDATA%\Programs\CrispView\extension. The folder never changes,
; so the browser keeps the same unpacked-extension ID and the user's settings across updates.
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
UninstallDisplayName=CrispView (browser extension)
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

// Extensions page URL for a Chromium browser exe; '' if the exe isn't a known Chromium browser.
function PageFor(Exe: string): string;
var N: string;
begin
  N := Lowercase(ExtractFileName(Exe));
  if N = 'msedge.exe' then Result := 'edge://extensions'
  else if N = 'brave.exe' then Result := 'brave://extensions'
  else if (N = 'opera.exe') or (N = 'launcher.exe') then Result := 'opera://extensions'
  else if N = 'vivaldi.exe' then Result := 'vivaldi://extensions'
  else if (N = 'chrome.exe') or (N = 'chromium.exe') then Result := 'chrome://extensions'
  else Result := '';
end;

// The user's default browser if it is Chromium-based, else the first installed one of Chrome, Edge, Brave, Vivaldi, Opera.
function FindBrowser(var Exe, Page: string): Boolean;
var ProgId, Cmd: string; I, P: Integer; Names: TArrayOfString;
begin
  Result := True;
  if RegQueryStringValue(HKCU, 'Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice', 'ProgId', ProgId) and
     RegQueryStringValue(HKCR, ProgId + '\shell\open\command', '', Cmd) then begin
    Cmd := Trim(Cmd);
    if (Length(Cmd) > 0) and (Cmd[1] = '"') then begin
      Delete(Cmd, 1, 1);
      P := Pos('"', Cmd);
    end else
      P := Pos(' ', Cmd);
    if P > 0 then Exe := Copy(Cmd, 1, P - 1) else Exe := Cmd;
    Page := PageFor(Exe);
    if (Page <> '') and FileExists(Exe) then Exit;
  end;
  SetArrayLength(Names, 5);
  Names[0] := 'chrome.exe'; Names[1] := 'msedge.exe'; Names[2] := 'brave.exe'; Names[3] := 'vivaldi.exe'; Names[4] := 'opera.exe';
  for I := 0 to GetArrayLength(Names) - 1 do begin
    Page := PageFor(Names[I]);
    if RegQueryStringValue(HKCU, 'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\' + Names[I], '', Exe) and FileExists(Exe) then Exit;
    if RegQueryStringValue(HKLM, 'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\' + Names[I], '', Exe) and FileExists(Exe) then Exit;
  end;
  Result := False;
end;

procedure OpenExtensionsPage();
var Exe, Page: string; Code: Integer;
begin
  if FindBrowser(Exe, Page) then
    ShellExec('', Exe, Page, '', SW_SHOWNORMAL, ewNoWait, Code)
  else
    MsgBox('No Chromium browser was found. Open your browser''s extensions page (for example chrome://extensions or edge://extensions).', mbInformation, MB_OK);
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
        'Update it to {#AppVersion}? Your settings in the browser are kept.', mbConfirmation, MB_OKCANCEL) = IDOK;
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
  GuidePage := CreateCustomPage(wpInstalling, 'Add CrispView to your browser', 'Chrome, Edge, Brave, Opera, Vivaldi or another Chromium browser.');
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
  OpenBtn.Caption := 'Open extensions page';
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
      '1. Click "Open extensions page" below (or go to chrome://extensions, edge://extensions, brave://extensions...).' + CRLF +
      '2. Turn on "Developer mode" (top right; on the left in Edge).' + CRLF +
      '3. Click "Load unpacked".' + CRLF +
      '4. In the folder picker, click the address bar, paste the path below (Ctrl+V, it is already copied), press Enter, then click "Select Folder".' + CRLF +
      '5. Pin CrispView: puzzle-piece icon > pin. Reload tabs that already have a video.' + CRLF + CRLF +
      'Keep this folder: the browser loads CrispView from it. Repeat these steps in each browser you want to use.'
  else
    GuideText.Caption :=
      '1. Click "Open extensions page" below.' + CRLF +
      '2. Click the reload arrow on the CrispView card (or restart the browser).' + CRLF +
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
      'Last step, remove it from your browser (each one you added it to):' + CRLF +
      '1. Open the extensions page (chrome://extensions, edge://extensions, brave://extensions...).' + CRLF +
      '2. Find CrispView (it may show an error now that its folder is gone).' + CRLF +
      '3. Click "Remove" and confirm.' + CRLF +
      '4. Optional: turn off "Developer mode" if you use no other unpacked extensions.' + CRLF + CRLF +
      'Open the extensions page now?', mbInformation, MB_YESNO) = IDYES then
      OpenExtensionsPage();
end;
