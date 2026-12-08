from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from pydantic import Field, EmailStr, create_model
from .schemas import Model, UUID, Role, Priority, OrderType, Completion, Usage


class RefreshInput(Model):
    refreshToken:str = ''


class EquipmentInput(Model):
    name:str=Field(min_length=1,max_length=200)
    model:str=Field(min_length=1,max_length=200)
    workshopId:UUID
    commissioningDate:date
    inventoryNumber:str|None=Field(default=None,min_length=1,max_length=80)
    factoryNumber:str|None=None
    startDate:date|None=None
    location:str|None=None
    status:Literal['active','repair','idle','decommissioned']='active'
    manufacturer:str|None=None
    warrantyUntil:date|None=None
    passportUrl:str|None=None
    comment:str|None=Field(default=None,max_length=1000)


class MaintenanceInput(Model):
    name:str=Field(min_length=1,max_length=200)
    periodicityDays:int=Field(ge=0,le=36500)
    durationHours:Decimal=Field(gt=0,max_digits=12,decimal_places=2)
    description:str=Field(default='',max_length=3000)
    requiresStop:bool=True
    isActive:bool=True
    code:str|None=Field(default=None,max_length=30)


class MaterialInput(Model):
    name:str=Field(min_length=2,max_length=200)
    unit:str=Field(min_length=1,max_length=30)
    quantity:Decimal=Field(ge=0,max_digits=14,decimal_places=3)
    minQuantity:Decimal=Field(ge=0,max_digits=14,decimal_places=3)
    price:Decimal=Field(ge=0,max_digits=14,decimal_places=2)
    storagePlace:str=Field(default='Склад №1',max_length=200)
    supplier:str|None=None
    code:str|None=Field(default=None,max_length=50)


class ScheduleInput(Model):
    equipmentId:UUID
    maintenanceTypeId:UUID
    plannedDate:date
    brigadeId:UUID|None=None
    status:Literal['planned','assigned']='planned'
    note:str|None=Field(default=None,max_length=1000)


class OrderInput(Model):
    equipmentId:UUID
    type:OrderType
    priority:Priority
    description:str=Field(min_length=1,max_length=500)
    reason:str|None=Field(default=None,max_length=1000)
    brigadeId:UUID|None=None
    plannedStart:datetime|None=None
    plannedEnd:datetime|None=None
    maintenanceTypeId:UUID|None=None


class AssignInput(Model):
    brigadeId:UUID


class UsageInput(Model):
    materialId:UUID
    quantity:Decimal=Field(gt=0,max_digits=14,decimal_places=3)
    comment:str=Field(default='',max_length=500)


class CompleteInput(Model):
    report:str=Field(min_length=1,max_length=5000)
    materials:list[UsageInput]=Field(default_factory=list,max_length=100)
    actualEnd:datetime|None=None


class StartInput(Model):
    actualStart:datetime|None=None


class ReasonInput(Model):
    reason:str=Field(default='Отмена пользователем',min_length=1,max_length=1000)


class ExportInput(Model):
    type:Literal['requests','downtime','materials','schedule','brigades','equipment','work_order','workshop']
    format:Literal['pdf','csv','xlsx']
    from_:str|None=Field(default=None,alias='from')
    to:str|None=None
    workshopId:UUID|None=None
    entityId:UUID|None=None


class UserInput(Model):
    email:EmailStr
    password:str=Field(min_length=8,max_length=256)
    fullName:str=Field(min_length=1,max_length=200)
    position:str=Field(default='',max_length=200)
    phone:str|None=Field(default=None,pattern=r'^\+?[0-9 ()-]{7,25}$')
    role:Role
    workshopId:UUID|None=None
    brigadeId:UUID|None=None
    isActive:bool=True


def partial(name,model,exclude=()):
    return create_model(name,__base__=Model,**{
        k:(f.annotation|None,Field(default=None,**{key:value for key,value in (f.json_schema_extra or {}).items()}))
        for k,f in model.model_fields.items() if k not in exclude})


EquipmentPatch=partial('EquipmentPatch',EquipmentInput)
MaintenancePatch=partial('MaintenancePatch',MaintenanceInput)
MaterialPatch=partial('MaterialPatch',MaterialInput)
SchedulePatch=partial('SchedulePatch',ScheduleInput,('status',))
OrderPatch=partial('OrderPatch',OrderInput,('equipmentId','maintenanceTypeId'))
UserPatch=partial('UserPatch',UserInput,('email',))
