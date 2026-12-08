"""Public JSON vocabulary from the supplied API-CONTRACT.md (revision 1.0)."""
from decimal import Decimal
from datetime import datetime,timezone
from .security import now

SPECIAL = {
 'inventory_number':'inventoryNumber','serial_number':'factoryNumber','commissioned_on':'commissioningDate',
 'started_on':'startDate','decommissioned_on':'decommissionedOn','period_days':'periodicityDays',
 'active':'isActive','cause':'reason','report':'completionReport','schedule_id':'scheduleEntryId',
 'created_by':'createdById','location':'storagePlace','unit_price':'priceAtWriteOff',
 'material_name':'materialName','equipment_inventory_number':'equipmentInventoryNumber',
}


def camel(name):
    parts=name.split('_')
    return parts[0]+''.join(p[:1].upper()+p[1:] for p in parts[1:])


def state(value,entity):
    if value=='cancelled': return 'canceled'
    if value=='in_repair': return 'repair'
    if value=='completed' and entity=='schedule': return 'done'
    return value


def wire(row,entity=''):
    if row is None: return None
    result={}
    for k,v in row.items():
        if k in ('password_hash','session_id','refresh_hash','deleted_at','token_hash','content'): continue
        key=SPECIAL.get(k,camel(k))
        if entity=='equipment' and k=='location': key='location'
        if entity=='usage' and k=='created_by': key='writtenOffById'
        if k=='status': v=state(v,entity)
        if k=='period_days' and v is None: v=0
        if isinstance(v,datetime): v=v.astimezone(timezone.utc)
        result[key]=float(v) if isinstance(v,Decimal) else v
    if entity=='order':
        end=row.get('actual_end')
        begin=row.get('actual_start')
        result['downtimeHours']=round(max(0,((end or now())-begin).total_seconds()/3600),3) if begin else 0
        result['isOverdue']=bool(row.get('planned_end') and row['planned_end']<now() and row['status'] not in ('completed','closed','cancelled'))
    return result


def token_wire(data):
    return {'accessToken':data['access_token'],'refreshToken':data['refresh_token'],
            'expiresIn':data['expires_in'],'user':wire(data['user'],'user')}
