import { useEffect, useMemo, useState } from 'react';
import { ApiError, http } from '../../../api/client';
import {
  describeApiError,
  extractFieldErrors,
  pickFieldError,
} from '../../../api/errors';
import {
  Button,
  ErrorState,
  Field,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '../../../components/ui';
import { IconCheck, IconPlus, IconTrash } from '../../../components/ui';
import { useApiQuery } from '../../../hooks/useApiQuery';
import type { Material, WorkOrder } from '../../../types';
import { formatMoney, formatNumber } from '../../../utils/format';
import '../workorders.css';

export interface CompleteWorkOrderModalProps {
  open: boolean;
  onClose: () => void;
  workOrderId: string;
  workOrderNumber: string;
  onCompleted: () => void;
}

interface MaterialLine {
  materialId: string;
  quantity: number;
}

function parseQuantity(value: string): number {
  return Number(value.replace(',', '.'));
}

/** Завершение заявки: отчёт о работах и списание материалов. */
export function CompleteWorkOrderModal({
  open,
  onClose,
  workOrderId,
  workOrderNumber,
  onCompleted,
}: CompleteWorkOrderModalProps) {
  const toast = useToast();
  const materialsQuery = useApiQuery<Material[]>(open ? '/materials' : null);
  const materials = materialsQuery.data ?? [];

  const [report, setReport] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const [materialId, setMaterialId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [materialError, setMaterialError] = useState<string | null>(null);
  const [lines, setLines] = useState<MaterialLine[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReport('');
    setReportError(null);
    setMaterialId('');
    setQuantity('1');
    setMaterialError(null);
    setLines([]);
    setSubmitError(null);
    setSaving(false);
  }, [open]);

  const materialById = useMemo(() => {
    const map = new Map<string, Material>();
    for (const material of materials) map.set(material.id, material);
    return map;
  }, [materials]);

  const selectedMaterial = materialId ? materialById.get(materialId) : undefined;

  const total = useMemo(
    () =>
      lines.reduce((sum, line) => {
        const material = materialById.get(line.materialId);
        return sum + (material ? material.price * line.quantity : 0);
      }, 0),
    [lines, materialById],
  );

  const materialOptions = useMemo(
    () =>
      materials
        .filter((material) => material.quantity > 0)
        .map((material) => ({
          value: material.id,
          label:
            material.name +
            ' · остаток ' +
            formatNumber(material.quantity, 2) +
            ' ' +
            material.unit +
            ' · ' +
            formatMoney(material.price) +
            '/' +
            material.unit,
        })),
    [materials],
  );

  const addLine = () => {
    if (!selectedMaterial) {
      setMaterialError('Выберите материал.');
      return;
    }
    const value = parseQuantity(quantity);
    if (!Number.isFinite(value) || value <= 0) {
      setMaterialError('Количество должно быть больше нуля.');
      return;
    }
    if (value > selectedMaterial.quantity) {
      setMaterialError(
        'Недостаточно на складе: остаток ' +
          formatNumber(selectedMaterial.quantity, 2) +
          ' ' +
          selectedMaterial.unit +
          '.',
      );
      return;
    }
    if (lines.some((line) => line.materialId === selectedMaterial.id)) {
      setMaterialError('Этот материал уже добавлен — измените количество в списке.');
      return;
    }
    setLines((current) => [...current, { materialId: selectedMaterial.id, quantity: value }]);
    setMaterialId('');
    setQuantity('1');
    setMaterialError(null);
  };

  const removeLine = (id: string) => {
    setLines((current) => current.filter((line) => line.materialId !== id));
  };

  const handleSubmit = async () => {
    if (!report.trim()) {
      setReportError('Заполните отчёт о работах.');
      return;
    }
    for (const line of lines) {
      const material = materialById.get(line.materialId);
      if (!material) {
        toast.error('Материал не найден на складе. Обновите список материалов.');
        materialsQuery.refresh();
        return;
      }
      if (line.quantity > material.quantity) {
        toast.error(
          'Недостаточно материала «' +
            material.name +
            '»: остаток ' +
            formatNumber(material.quantity, 2) +
            ' ' +
            material.unit +
            '.',
        );
        materialsQuery.refresh();
        return;
      }
    }

    setSaving(true);
    setSubmitError(null);
    try {
      await http.post<WorkOrder>('/work-orders/' + encodeURIComponent(workOrderId) + '/complete', {
        report: report.trim(),
        materials: lines.map((line) => ({
          materialId: line.materialId,
          quantity: line.quantity,
        })),
      });
      toast.success('Заявка выполнена');
      onCompleted();
      onClose();
    } catch (error) {
      const message = describeApiError(error, 'Не удалось завершить заявку.');
      const details = extractFieldErrors(error instanceof ApiError ? error.details : undefined);
      const reportMessage = pickFieldError(details, 'report');
      const materialMessage = pickFieldError(
        details,
        'materials',
        'materialId',
        'material_id',
        'quantity',
      );
      if (reportMessage) setReportError(reportMessage);
      if (materialMessage) setMaterialError(materialMessage);
      setSubmitError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Завершить заявку"
      size="lg"
      onClose={saving ? () => undefined : onClose}
      closeOnBackdrop={!saving}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button
            icon={<IconCheck size={16} />}
            onClick={handleSubmit}
            loading={saving}
          >
            Завершить работы
          </Button>
        </>
      }
    >
      <div className="wo-complete">
        <p className="wo-complete__lead">
          Заявка <span className="mono">{workOrderNumber}</span>. Укажите отчёт о работах и
          списанные материалы.
        </p>

        {submitError ? (
          <div className="wo-create__alert" role="alert">
            {submitError}
          </div>
        ) : null}

        <Field
          label="Отчёт о работах"
          required
          htmlFor="wo-complete-report"
          error={reportError}
        >
          <Textarea
            id="wo-complete-report"
            rows={4}
            value={report}
            onChange={(event) => {
              setReport(event.target.value);
              setReportError(null);
            }}
            placeholder="Что сделано, какие узлы заменены, результат проверки…"
            invalid={Boolean(reportError)}
          />
        </Field>

        <div className="wo-complete__divider" />

        <div className="wo-complete__section-head">
          <h3 className="wo-complete__section-title">Материалы</h3>
          <span className="wo-complete__section-hint">Списание со склада</span>
        </div>

        {materialsQuery.error ? (
          <ErrorState message={materialsQuery.error} onRetry={materialsQuery.refresh} />
        ) : materialsQuery.loading ? (
          <div className="stack">
            <Skeleton h={38} radius="var(--radius-sm)" />
            <Skeleton h={64} radius="var(--radius-sm)" />
          </div>
        ) : (
          <>
            <div className="wo-materials-picker">
              <Field label="Материал" htmlFor="wo-complete-material">
                <Select
                  id="wo-complete-material"
                  value={materialId}
                  onChange={(value) => {
                    setMaterialId(value);
                    setMaterialError(null);
                  }}
                  options={materialOptions}
                  placeholder={
                    materialOptions.length > 0 ? 'Выберите материал' : 'Материалы отсутствуют'
                  }
                  invalid={Boolean(materialError && !materialId)}
                />
              </Field>
              <Field label={'Количество' + (selectedMaterial ? ', ' + selectedMaterial.unit : '')} htmlFor="wo-complete-quantity">
                <Input
                  id="wo-complete-quantity"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={quantity}
                  onChange={(event) => {
                    setQuantity(event.target.value);
                    setMaterialError(null);
                  }}
                  invalid={Boolean(materialError)}
                />
              </Field>
              <div className="wo-materials-picker__action">
                <Button
                  variant="secondary"
                  icon={<IconPlus size={16} />}
                  onClick={addLine}
                  disabled={materialOptions.length === 0}
                >
                  Добавить
                </Button>
              </div>
            </div>

            {selectedMaterial ? (
              <div className="wo-material-stock">
                На складе: {formatNumber(selectedMaterial.quantity, 2)} {selectedMaterial.unit} ·
                цена {formatMoney(selectedMaterial.price)} за {selectedMaterial.unit}.
              </div>
            ) : null}
            {materialError ? (
              <div className="wo-material-error" role="alert">
                {materialError}
              </div>
            ) : null}

            {lines.length > 0 ? (
              <div className="wo-materials-list">
                <table className="wo-material-table">
                  <thead>
                    <tr>
                      <th>Материал</th>
                      <th className="wo-material-table__num">Кол-во</th>
                      <th className="wo-material-table__num">Цена</th>
                      <th className="wo-material-table__num">Сумма</th>
                      <th className="wo-material-table__del" aria-label="Удаление" />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line) => {
                      const material = materialById.get(line.materialId);
                      if (!material) return null;
                      return (
                        <tr key={line.materialId}>
                          <td>{material.name}</td>
                          <td className="wo-material-table__num">
                            {formatNumber(line.quantity, 2)} {material.unit}
                          </td>
                          <td className="wo-material-table__num">
                            {formatMoney(material.price)}
                          </td>
                          <td className="wo-material-table__num">
                            {formatMoney(material.price * line.quantity)}
                          </td>
                          <td className="wo-material-table__del">
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={<IconTrash size={15} />}
                              aria-label={'Удалить материал ' + material.name}
                              onClick={() => removeLine(line.materialId)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <div className="wo-materials-total-modal">
                  Итого к списанию:
                  <strong>{formatMoney(total)}</strong>
                </div>
              </div>
            ) : (
              <p className="wo-materials-empty">
                Материалы не добавлены — заявку можно завершить без списания.
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
