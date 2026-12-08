import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, http } from '../../../api/client';
import {
  describeApiError,
  extractFieldErrors,
  pickFieldError,
} from '../../../api/errors';
import {
  Button,
  Field,
  Input,
  Modal,
  useToast,
} from '../../../components/ui';
import type { Material } from '../../../types';
import type { MaterialFormValues } from './types';

interface MaterialFormModalProps {
  open: boolean;
  item: Material | null;
  onClose: () => void;
  onSaved: (material: Material) => void;
}

interface FormErrors {
  code?: string;
  name?: string;
  unit?: string;
  quantity?: string;
  minQuantity?: string;
  price?: string;
  storagePlace?: string;
  supplier?: string;
}

function serverFieldErrors(error: unknown): FormErrors {
  const details = extractFieldErrors(error instanceof ApiError ? error.details : undefined);
  const next: FormErrors = {};
  const take = (field: keyof FormErrors, ...names: string[]) => {
    const message = pickFieldError(details, ...names);
    if (message) next[field] = message;
  };
  take('code', 'code');
  take('name', 'name');
  take('unit', 'unit');
  take('quantity', 'quantity');
  take('minQuantity', 'minQuantity', 'min_quantity');
  take('price', 'price');
  take('storagePlace', 'storagePlace', 'storage_place', 'location');
  take('supplier', 'supplier');
  return next;
}

function parseNumber(value: string): number {
  return Number(value.replace(',', '.'));
}

/** Модал создания и редактирования материала. */
export function MaterialFormModal({
  open,
  item,
  onClose,
  onSaved,
}: MaterialFormModalProps) {
  const toast = useToast();
  const isEdit = item !== null;

  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [minQuantity, setMinQuantity] = useState('0');
  const [price, setPrice] = useState('0');
  const [storagePlace, setStoragePlace] = useState('');
  const [supplier, setSupplier] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(item?.name ?? '');
    setUnit(item?.unit ?? '');
    setQuantity(String(item?.quantity ?? 0));
    setMinQuantity(String(item?.minQuantity ?? 0));
    setPrice(String(item?.price ?? 0));
    setStoragePlace(item?.storagePlace ?? '');
    setSupplier(item?.supplier ?? '');
    setErrors({});
    setSubmitError(null);
    setSaving(false);
  }, [open, item]);

  const validate = (): boolean => {
    const next: FormErrors = {};
    if (!name.trim()) next.name = 'Укажите наименование материала.';
    if (!unit.trim()) next.unit = 'Укажите единицу измерения.';

    const quantityValue = parseNumber(quantity);
    if (quantity.trim() === '' || !Number.isFinite(quantityValue) || quantityValue < 0) {
      next.quantity = 'Остаток должен быть неотрицательным числом.';
    }

    const minValue = parseNumber(minQuantity);
    if (minQuantity.trim() === '' || !Number.isFinite(minValue) || minValue < 0) {
      next.minQuantity = 'Минимальный остаток должен быть неотрицательным числом.';
    }

    const priceValue = parseNumber(price);
    if (price.trim() === '' || !Number.isFinite(priceValue) || priceValue < 0) {
      next.price = 'Цена должна быть неотрицательным числом.';
    }

    if (!storagePlace.trim()) next.storagePlace = 'Укажите склад хранения.';

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!validate()) return;

    setSaving(true);
    setSubmitError(null);
    try {
      const values: MaterialFormValues = {
        name: name.trim(),
        unit: unit.trim(),
        quantity: parseNumber(quantity),
        minQuantity: parseNumber(minQuantity),
        price: parseNumber(price),
        storagePlace: storagePlace.trim(),
        supplier: supplier.trim() || undefined,
      };
      const response = item
        ? await http.put<Material>('/materials/' + encodeURIComponent(item.id), values)
        : await http.post<Material>('/materials', values);
      if (!response.data) {
        throw new ApiError(response.message || 'Сервер не вернул данные материала.', 400, response.error_code);
      }
      onSaved(response.data);
      toast.success(
        response.message || (isEdit ? 'Материал обновлён.' : 'Материал добавлен в справочник.'),
      );
      onClose();
    } catch (caught) {
      const message = describeApiError(caught, 'Не удалось сохранить материал.');
      setErrors((current) => ({ ...current, ...serverFieldErrors(caught) }));
      setSubmitError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={isEdit ? 'Редактирование материала' : 'Новый материал'}
      size="md"
      closeOnBackdrop={!saving}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button type="submit" form="material-form" loading={saving}>
            {isEdit ? 'Сохранить' : 'Добавить материал'}
          </Button>
        </>
      }
    >
      <form id="material-form" className="ref-form" onSubmit={handleSubmit} noValidate>
        <div className="ref-form__grid">
          <Field
            label="Код"
            htmlFor="material-code"
            hint={isEdit ? undefined : 'Присваивается автоматически'}
            error={errors.code}
          >
            <Input
              id="material-code"
              value={item?.code ?? ''}
              placeholder="М-…"
              disabled
              readOnly
              invalid={Boolean(errors.code)}
            />
          </Field>
          <Field label="Единица измерения" htmlFor="material-unit" required error={errors.unit}>
            <Input
              id="material-unit"
              value={unit}
              onChange={(event) => setUnit(event.target.value)}
              placeholder="л, кг, шт, м…"
              invalid={Boolean(errors.unit)}
            />
          </Field>

          <Field label="Наименование" htmlFor="material-name" required error={errors.name} className="ref-form__full">
            <Input
              id="material-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Например, Масло индустриальное И-20"
              invalid={Boolean(errors.name)}
              autoFocus
            />
          </Field>

          <Field label="Остаток" htmlFor="material-quantity" required error={errors.quantity}>
            <Input
              id="material-quantity"
              type="number"
              min={0}
              step="any"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              invalid={Boolean(errors.quantity)}
            />
          </Field>
          <Field label="Минимальный остаток" htmlFor="material-min" required error={errors.minQuantity}>
            <Input
              id="material-min"
              type="number"
              min={0}
              step="any"
              value={minQuantity}
              onChange={(event) => setMinQuantity(event.target.value)}
              invalid={Boolean(errors.minQuantity)}
            />
          </Field>

          <Field label="Цена за единицу, ₽" htmlFor="material-price" required error={errors.price}>
            <Input
              id="material-price"
              type="number"
              min={0}
              step={0.01}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
              invalid={Boolean(errors.price)}
            />
          </Field>
          <Field label="Склад" htmlFor="material-storage" required error={errors.storagePlace}>
            <Input
              id="material-storage"
              value={storagePlace}
              onChange={(event) => setStoragePlace(event.target.value)}
              placeholder="Склад №3"
              invalid={Boolean(errors.storagePlace)}
            />
          </Field>

          <Field label="Поставщик" htmlFor="material-supplier" className="ref-form__full" error={errors.supplier}>
            <Input
              id="material-supplier"
              value={supplier}
              onChange={(event) => setSupplier(event.target.value)}
              placeholder="Необязательно"
              invalid={Boolean(errors.supplier)}
            />
          </Field>
        </div>

        {submitError ? (
          <div className="ref-form__error" role="alert">
            {submitError}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
