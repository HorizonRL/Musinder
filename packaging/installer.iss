; Built by scripts/package.mjs. Installs for the current user, so it needs no administrator rights.
[Setup]
AppId={{6C1E6E0A-6B0B-4B53-9E5B-6D7573696E64}
AppName=Musinder
AppVersion={#Version}
AppPublisher=Musinder
DefaultDirName={localappdata}\Programs\Musinder
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
OutputDir={#Out}
OutputBaseFilename=Musinder-Setup-{#Version}
SetupIconFile={#Icon}
UninstallDisplayIcon={app}\Musinder.exe
WizardStyle=modern
Compression=lzma2
SolidCompression=yes
; An open Musinder holds its own files, so an update closes it first.
CloseApplications=force
RestartApplications=no

[Tasks]
Name: desktopicon; Description: "Add an icon to the desktop"

[InstallDelete]
Type: filesandordirs; Name: "{app}\app"

[Files]
Source: "{#Files}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{userprograms}\Musinder"; Filename: "{app}\Musinder.exe"
Name: "{userdesktop}\Musinder"; Filename: "{app}\Musinder.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Musinder.exe"; Description: "Open Musinder"; Flags: nowait postinstall skipifsilent

[Code]
procedure CurUninstallStepChanged(Step: TUninstallStep);
var Data: String;
begin
  Data := GetEnv('USERPROFILE') + '\.musinder';
  if (Step = usPostUninstall) and DirExists(Data) then
    if SuppressibleMsgBox('Also delete your Apple Music sign-in and saved progress from this PC?' + #13#10#13#10 +
      'Your music is not affected.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES then
      DelTree(Data, True, True, True);
end;
