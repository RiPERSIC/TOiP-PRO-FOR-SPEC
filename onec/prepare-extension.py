"""Build native-extension source from Designer-generated metadata and the shared EPF code.

No vendor configuration is bundled or patched. Run after changing the shared BSL/forms.
"""
from pathlib import Path
import shutil

root=Path(__file__).resolve().parent
source=root/'extension-src'
old='Расш1_Обработка1'
new='TOIR_Integration'
old_xml=source/'DataProcessors'/f'{old}.xml'
new_xml=source/'DataProcessors'/f'{new}.xml'
text=(old_xml if old_xml.exists() else new_xml).read_text(encoding='utf-8-sig').replace(old,new)
text=text.replace('<DefaultForm/>',f'<DefaultForm>DataProcessor.{new}.Form.Form</DefaultForm>')
text=text.replace('<ChildObjects/>','<ChildObjects><Form>Form</Form></ChildObjects>')
text=text.replace('<Synonym/>','<Synonym><v8:item><v8:lang>ru</v8:lang><v8:content>ТОиР — размещённый API</v8:content></v8:item></Synonym>')
new_xml.write_text(text,encoding='utf-8')
if old_xml.exists():old_xml.unlink()
config=source/'Configuration.xml'
text=config.read_text(encoding='utf-8-sig').replace(old,new).replace('Расш1_','TOIR_')
text=text.replace('<Version/>','<Version>2.0.0</Version>').replace('<Vendor/>','<Vendor>ТОиР-Проф — учебный проект</Vendor>')
config.write_text(text,encoding='utf-8')
role_old=source/'Roles'/'Расш1_ОсновнаяРоль.xml'
role_new=source/'Roles'/'TOIR_ОсновнаяРоль.xml'
if role_old.exists():
    role_new.write_text(role_old.read_text(encoding='utf-8-sig').replace('Расш1_','TOIR_'),encoding='utf-8')
    role_old.unlink()
target=source/'DataProcessors'/new
shutil.copytree(root/'src'/'TOIRIntegration'/'Forms',target/'Forms',dirs_exist_ok=True)
for path in (target/'Forms').rglob('*.xml'):
    path.write_text(path.read_text(encoding='utf-8-sig').replace('ExternalDataProcessorObject.TOIRIntegration',f'DataProcessorObject.{new}'),encoding='utf-8')
(target/'Ext').mkdir(parents=True,exist_ok=True)
shutil.copyfile(root/'src'/'TOIRIntegration'/'Ext'/'ObjectModule.bsl',target/'Ext'/'ObjectModule.bsl')
info=source/'ConfigDumpInfo.xml'
if info.exists():
    info.write_text(info.read_text(encoding='utf-8-sig').replace(old,new).replace('Расш1_','TOIR_'),encoding='utf-8')
print('Native extension source prepared: '+str(source))
