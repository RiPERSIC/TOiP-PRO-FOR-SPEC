#ifndef AppVersion
  #define AppVersion "0.1.0"
#endif
#ifndef PackageOutput
  #define PackageOutput "..\Готовая поставка"
#endif
#ifndef PackageAppId
  #define PackageAppId "{{FCA58951-22B6-4FBC-9F15-A9675AF1189B}"
#endif

[Setup]
AppId={#PackageAppId}
AppName=ТОиР-Проф
AppVersion={#AppVersion}
AppVerName=ТОиР-Проф {#AppVersion}
AppPublisher=Проект ТОиР-Проф
VersionInfoVersion={#AppVersion}.0
VersionInfoDescription=Установка клиента мастера цеха ТОиР-Проф
VersionInfoProductName=ТОиР-Проф
DefaultDirName={localappdata}\Programs\ToirProf
DefaultGroupName=ТОиР-Проф
DisableProgramGroupPage=yes
DisableWelcomePage=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0.17763
WizardStyle=modern
Compression=lzma2/max
SolidCompression=yes
OutputDir={#PackageOutput}
OutputBaseFilename=ToirProf-{#AppVersion}-Setup
Uninstallable=yes
UninstallDisplayName=ТОиР-Проф
UninstallDisplayIcon={app}\toir-prof.exe
UninstallFilesDir={app}
CreateUninstallRegKey=yes
UsePreviousAppDir=yes
UsePreviousTasks=yes
CloseApplications=yes
RestartApplications=no
SetupLogging=yes
InfoBeforeFile=install-info.txt
InfoAfterFile=installed-info.txt

[Languages]
Name: "russian"; MessagesFile: "compiler:Languages\Russian.isl"

[Tasks]
Name: "desktopicon"; Description: "Создать ярлык на рабочем столе"; GroupDescription: "Ярлыки:"; Flags: unchecked

[Files]
Source: "..\dist\toir-prof.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "user-guide.txt"; DestDir: "{app}"; DestName: "Руководство.txt"; Flags: ignoreversion

[Icons]
Name: "{group}\ТОиР-Проф"; Filename: "{app}\toir-prof.exe"; WorkingDir: "{app}"
Name: "{group}\Руководство ТОиР-Проф"; Filename: "{app}\Руководство.txt"
Name: "{group}\Удалить ТОиР-Проф"; Filename: "{uninstallexe}"
Name: "{autodesktop}\ТОиР-Проф"; Filename: "{app}\toir-prof.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\toir-prof.exe"; Description: "Запустить ТОиР-Проф"; Flags: nowait postinstall skipifsilent

; Данные в LOCALAPPDATA\ToirProf намеренно не входят в Files/UninstallDelete.
; Удалитель убирает установленную программу, её ярлыки и запись Windows,
; сохраняя пользовательские записи, настройки, черновики и отчёты.

