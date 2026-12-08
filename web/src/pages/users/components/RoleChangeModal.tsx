import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, http } from '../../../api/client';
import {
  describeApiError,
  extractFieldErrors,
  pickFieldError,
} from '../../../api/errors';
import {
  Badge,
  Button,
  Field,
  Modal,
  Select,
  useToast,
} from '../../../components/ui';
import { ROLE_LABELS } from '../../../types';
import type { User, UserRole } from '../../../types';
import { ROLE_BADGE_COLORS } from './roleMeta';

interface RoleChangeModalProps {
  open: boolean;
  user: User | null;
  /** Меняется ли роль текущего администратора. */
  self?: boolean;
  onClose: () => void;
  onSaved: (userId: string, role: UserRole) => void;
}

const ROLE_OPTIONS = (Object.keys(ROLE_LABELS) as UserRole[]).map((value) => ({
  value,
  label: ROLE_LABELS[value],
}));

/** Модал изменения роли пользователя. */
export function RoleChangeModal({ open, user, self = false, onClose, onSaved }: RoleChangeModalProps) {
  const toast = useToast();
  const [role, setRole] = useState<UserRole>('brigade_member');
  const [roleError, setRoleError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !user) return;
    setRole(user.role);
    setRoleError(null);
    setSubmitError(null);
    setSaving(false);
  }, [open, user]);

  if (!user) return null;

  const unchanged = role === user.role;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitError(null);
    if (unchanged) return;

    setSaving(true);
    try {
      // isActive сохраняет текущий статус: mock-бэкенд требует это поле в PUT /users/:id.
      const response = await http.put<User>('/users/' + encodeURIComponent(user.id), {
        isActive: user.isActive,
        role,
      });
      if (!response.success) {
        throw new ApiError(response.message || 'Не удалось изменить роль.', 400, response.error_code);
      }
      onSaved(user.id, role);
      toast.success(
        'Роль пользователя ' + user.fullName + ' изменена: ' + ROLE_LABELS[role] + '.',
      );
      onClose();
    } catch (caught) {
      const message = describeApiError(caught, 'Не удалось изменить роль.');
      const details = extractFieldErrors(caught instanceof ApiError ? caught.details : undefined);
      setRoleError(pickFieldError(details, 'role') ?? null);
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
      title="Изменение роли"
      size="sm"
      closeOnBackdrop={!saving}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          <Button
            type="submit"
            form="user-role-form"
            loading={saving}
            disabled={unchanged}
          >
            Сохранить
          </Button>
        </>
      }
    >
      <form id="user-role-form" className="users-form" onSubmit={handleSubmit}>
        <div className="users-form__person">
          <div className="users-form__person-name">{user.fullName}</div>
          <div className="users-form__person-role">
            <Badge color={ROLE_BADGE_COLORS[user.role]}>{ROLE_LABELS[user.role]}</Badge>
            <span className="faint">{user.email}</span>
          </div>
        </div>

        <Field
          label="Новая роль"
          htmlFor="user-role-select"
          error={roleError}
          hint={
            unchanged
              ? 'Выберите роль, отличную от текущей.'
              : 'Права доступа будут изменены сразу после сохранения.'
          }
        >
          <Select
            id="user-role-select"
            value={role}
            onChange={(value) => {
              setRole(value as UserRole);
              setRoleError(null);
            }}
            options={ROLE_OPTIONS}
            invalid={Boolean(roleError)}
            autoFocus
          />
        </Field>

        {self ? (
          <div className="users-form__note">
            Вы меняете собственную роль. После повторного входа доступ к разделу «Пользователи»
            может быть ограничен.
          </div>
        ) : null}

        {submitError ? (
          <div className="users-form__error" role="alert">
            {submitError}
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
