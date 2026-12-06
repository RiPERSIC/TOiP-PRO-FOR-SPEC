import { useEffect, useState } from 'react';
import { ROLE_LABELS } from '../../types';
import { useAuth } from '../../store/auth';
import { Avatar } from '../ui/Avatar';
import { Badge } from '../ui/Badge';
import { Modal } from '../ui/Modal';
import { Tabs } from '../ui/Tabs';
import { IconSettings, IconUser } from '../ui/icons';
import './ProfileModal.css';

export type ProfileTab = 'profile' | 'settings';

export interface ProfileModalProps {
  open: boolean;
  tab: ProfileTab;
  onTabChange: (tab: ProfileTab) => void;
  onClose: () => void;
}

interface UiSettings {
  density: 'comfortable' | 'compact';
  reduceMotion: boolean;
}

const UI_SETTINGS_KEY = 'toir.uiSettings';

const DEFAULT_UI_SETTINGS: UiSettings = {
  density: 'comfortable',
  reduceMotion: false,
};

function readUiSettings(): UiSettings {
  if (typeof localStorage === 'undefined') return DEFAULT_UI_SETTINGS;
  try {
    const raw = localStorage.getItem(UI_SETTINGS_KEY);
    if (!raw) return DEFAULT_UI_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UiSettings>;
    return {
      density: parsed.density === 'compact' ? 'compact' : 'comfortable',
      reduceMotion: parsed.reduceMotion === true,
    };
  } catch {
    return DEFAULT_UI_SETTINGS;
  }
}

function applyUiSettings(settings: UiSettings): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.density = settings.density;
  document.documentElement.dataset.reduceMotion = settings.reduceMotion ? 'true' : 'false';
}

/** Профиль сотрудника и локальные настройки интерфейса. */
export function ProfileModal({ open, tab, onTabChange, onClose }: ProfileModalProps) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<UiSettings>(readUiSettings);

  useEffect(() => {
    applyUiSettings(settings);
    try {
      localStorage.setItem(UI_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* localStorage может быть недоступен в приватном режиме */
    }
  }, [settings]);

  if (!user) return null;

  return (
    <Modal open={open} onClose={onClose} title="Профиль и настройки" size="md">
      <Tabs
        tabs={[
          { id: 'profile', label: 'Профиль' },
          { id: 'settings', label: 'Настройки' },
        ]}
        active={tab}
        onChange={(id) => onTabChange(id as ProfileTab)}
      />

      {tab === 'profile' ? (
        <div className="profile-sheet">
          <div className="profile-sheet__head">
            <Avatar name={user.fullName} size="lg" />
            <div className="profile-sheet__identity">
              <strong>{user.fullName}</strong>
              <span>{user.position}</span>
              <Badge color={user.role === 'admin' ? 'blue' : 'gray'}>{ROLE_LABELS[user.role]}</Badge>
            </div>
          </div>

          <dl className="profile-facts">
            <div className="profile-facts__row">
              <dt>
                <IconUser size={16} /> Email
              </dt>
              <dd>{user.email}</dd>
            </div>
            <div className="profile-facts__row">
              <dt>Телефон</dt>
              <dd>{user.phone || '—'}</dd>
            </div>
            <div className="profile-facts__row">
              <dt>Подразделение</dt>
              <dd>{user.workshopId ? 'Цех ' + user.workshopId.replace('WS-', '№') : 'Ремонтная служба'}</dd>
            </div>
            <div className="profile-facts__row">
              <dt>Учётная запись</dt>
              <dd>{user.isActive ? 'Активна' : 'Заблокирована'}</dd>
            </div>
          </dl>

          <p className="profile-sheet__note">
            Данные профиля назначает администратор. Изменение роли и контактов доступно в разделе
            «Пользователи».
          </p>
        </div>
      ) : (
        <div className="profile-settings">
          <div className="profile-settings__row">
            <div className="profile-settings__text">
              <strong>Плотность таблиц</strong>
              <span>Компактный режим показывает больше строк на экране.</span>
            </div>
            <div className="profile-segment" role="group" aria-label="Плотность таблиц">
              <button
                type="button"
                className={settings.density === 'comfortable' ? 'is-active' : ''}
                aria-pressed={settings.density === 'comfortable'}
                onClick={() => setSettings((current) => ({ ...current, density: 'comfortable' }))}
              >
                Обычная
              </button>
              <button
                type="button"
                className={settings.density === 'compact' ? 'is-active' : ''}
                aria-pressed={settings.density === 'compact'}
                onClick={() => setSettings((current) => ({ ...current, density: 'compact' }))}
              >
                Компактная
              </button>
            </div>
          </div>

          <div className="profile-settings__row">
            <div className="profile-settings__text">
              <strong>Анимации</strong>
              <span>Отключить переходы и движение элементов интерфейса.</span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.reduceMotion}
              className={'profile-switch' + (settings.reduceMotion ? ' is-on' : '')}
              onClick={() => setSettings((current) => ({ ...current, reduceMotion: !current.reduceMotion }))}
            >
              <span className="profile-switch__thumb" />
              <span className="sr-only">{settings.reduceMotion ? 'Включено' : 'Выключено'}</span>
            </button>
          </div>

          <div className="profile-settings__hint">
            <IconSettings size={16} />
            Настройки сохраняются в этом браузере и не влияют на других пользователей.
          </div>
        </div>
      )}
    </Modal>
  );
}
