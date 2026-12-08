from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from typing import Annotated
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

UUID = Annotated[str, Field(min_length=1,max_length=80,pattern=r'^[A-Za-z0-9_-]+$')]

Role = Literal['admin','manager','engineer','master','brigade_member']
OrderStatus = Literal['created','assigned','in_progress','awaiting_parts','completed','closed','cancelled']
EquipmentStatus = Literal['active','in_repair','idle','decommissioned']
Priority = Literal['low','medium','high','critical']
OrderType = Literal['planned','emergency','current']


class Model(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)


class Login(Model):
    email: EmailStr
    password: str = Field(min_length=8,max_length=256)


class Refresh(Model):
    refresh_token: str = Field(min_length=20,max_length=256)


class UserCreate(Model):
    email: EmailStr
    password: str = Field(min_length=8,max_length=256)
    full_name: str = Field(min_length=1,max_length=200)
    phone: str | None = Field(default=None,pattern=r'^\+?[0-9 ()-]{7,25}$')
    role: Role
    workshop_id: UUID | None = None
    brigade_id: UUID | None = None
    active: bool = True


class UserPatch(Model):
    full_name: str | None = Field(default=None,min_length=1,max_length=200)
    phone: str | None = Field(default=None,pattern=r'^\+?[0-9 ()-]{7,25}$')
    password: str | None = Field(default=None,min_length=8,max_length=256)
    role: Role | None = None
    workshop_id: UUID | None = None
    brigade_id: UUID | None = None
    active: bool | None = None


class Workshop(Model):
    code: str = Field(min_length=1,max_length=50)
    name: str = Field(min_length=1,max_length=200)


class Brigade(Model):
    code: str = Field(min_length=1,max_length=50)
    name: str = Field(min_length=1,max_length=200)
    specialization: str = Field(min_length=1,max_length=200)
    workshop_id: UUID | None = None
    active: bool = True


class Equipment(Model):
    inventory_number: str = Field(min_length=1,max_length=80)
    name: str = Field(min_length=1,max_length=200)
    model: str = Field(default='',max_length=200)
    serial_number: str | None = Field(default=None,max_length=200)
    workshop_id: UUID
    status: EquipmentStatus = 'active'
    commissioned_on: date
    started_on: date
    decommissioned_on: date | None = None
    manufacturer: str | None = Field(default=None,max_length=200)
    warranty_until: date | None = None
    passport_url: str | None = Field(default=None,max_length=1000)


class MaintenanceType(Model):
    code: str = Field(min_length=1,max_length=30)
    name: str = Field(min_length=1,max_length=200)
    description: str = Field(default='',max_length=3000)
    period_days: int | None = Field(default=None,gt=0,le=36500)
    duration_hours: Decimal = Field(gt=0,max_digits=12,decimal_places=2)
    requires_stop: bool = True
    active: bool = True


class Material(Model):
    code: str = Field(min_length=1,max_length=50)
    name: str = Field(min_length=1,max_length=200)
    unit: str = Field(min_length=1,max_length=30)
    quantity: Decimal = Field(ge=0,max_digits=14,decimal_places=3)
    min_quantity: Decimal = Field(ge=0,max_digits=14,decimal_places=3)
    price: Decimal = Field(ge=0,max_digits=14,decimal_places=2)
    location: str | None = Field(default=None,max_length=200)
    supplier: str | None = Field(default=None,max_length=200)
    active: bool = True


class Schedule(Model):
    equipment_id: UUID
    maintenance_type_id: UUID
    planned_date: date
    brigade_id: UUID | None = None


class WorkOrder(Model):
    equipment_id: UUID
    maintenance_type_id: UUID | None = None
    type: OrderType
    priority: Priority
    description: str = Field(min_length=1,max_length=500)
    cause: str | None = Field(default=None,max_length=1000)
    planned_start: datetime
    planned_end: datetime

    @model_validator(mode='after')
    def dates_and_cause(self):
        if self.planned_start.tzinfo is None or self.planned_end.tzinfo is None:
            raise ValueError('Dates must include timezone, e.g. +03:00')
        if self.planned_end <= self.planned_start:
            raise ValueError('End must be after start')
        if self.type == 'emergency' and not self.cause:
            raise ValueError('Emergency cause is required')
        return self


class OrderPatch(Model):
    description: str | None = Field(default=None,min_length=1,max_length=500)
    cause: str | None = Field(default=None,max_length=1000)
    priority: Priority | None = None
    planned_start: datetime | None = None
    planned_end: datetime | None = None


class Assignment(Model):
    brigade_id: UUID


class Usage(Model):
    material_id: UUID
    quantity: Decimal = Field(gt=0,max_digits=14,decimal_places=3)
    comment: str = Field(default='',max_length=500)


class Completion(Model):
    report: str = Field(min_length=1,max_length=5000)
    materials: list[Usage] = Field(default_factory=list,max_length=100)
    actual_end: datetime | None = None


class Reason(Model):
    reason: str = Field(min_length=1,max_length=1000)


class Export(Model):
    report: Literal['equipment','work_order','workshop','materials','brigades','maintenance']
    format: Literal['pdf','xlsx','csv']
    entity_id: UUID | None = None
    workshop_id: UUID | None = None
    start: datetime
    end: datetime

    @model_validator(mode='after')
    def period(self):
        if self.start.tzinfo is None or self.end.tzinfo is None or self.end<=self.start:
            raise ValueError('Timezone-aware start < end is required')
        if self.report in ('equipment','work_order') and self.entity_id is None:
            raise ValueError('entity_id is required')
        return self
