[Setup]
AppId=ResearchWorkbench.Desktop
AppName=研序
AppVersion={#AppRelease}
VersionInfoVersion={#AppRelease}
VersionInfoProductVersion={#AppRelease}
DefaultDirName={localappdata}\Programs\ResearchWorkbench
DefaultGroupName=研序
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
SetupIconFile=..\public\icons\default.ico
UninstallDisplayIcon={app}\ResearchWorkbench.exe
Compression=lzma2/fast
SolidCompression=yes
OutputDir=..\release
OutputBaseFilename=研序-Setup-{#AppRelease}-x64
WizardStyle=modern

[Languages]
Name: "chinesesimp"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; Flags: unchecked

[Files]
Source: "..\node_modules\electron\dist\*"; DestDir: "{app}"; Excludes: "electron.exe,default_app.asar"; Flags: ignoreversion recursesubdirs
Source: "..\.test-work\windows-package\ResearchWorkbench.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\.test-work\windows-package\package.json"; DestDir: "{app}\resources\app"; Flags: ignoreversion
Source: "..\electron\*"; DestDir: "{app}\resources\app\electron"; Flags: ignoreversion recursesubdirs
Source: "..\dist\*"; DestDir: "{app}\resources\app\dist"; Flags: ignoreversion recursesubdirs
Source: "..\public\icons\*.ico"; DestDir: "{app}\resources\icons"; Flags: ignoreversion

[Icons]
Name: "{group}\研序"; Filename: "{app}\ResearchWorkbench.exe"; AppUserModelID: "ResearchWorkbench.Desktop"
Name: "{userdesktop}\研序"; Filename: "{app}\ResearchWorkbench.exe"; AppUserModelID: "ResearchWorkbench.Desktop"; Tasks: desktopicon
