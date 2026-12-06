import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { MOCK_TODAY } from '../../utils/demoClock';
import {
  Button,
  Checkbox,
  Field,
  IconEye,
  IconWrench,
  Input,
  Modal,
} from '../../components/ui';
import { ROUTES } from '../../routes';
import { useAuth } from '../../store/auth';
import { LoginSchematic } from './LoginSchematic';
import './login.css';

const DEMO_PASSWORD = 'toir2027';
const REMEMBER_KEY = 'toir.remember';

const DEMO_ACCOUNTS = [
  { role: 'Администратор', email: 'admin@toir-prof.ru' },
  { role: 'Руководитель', email: 'egorov@toir-prof.ru' },
  { role: 'Начальник РМС', email: 'gromov@toir-prof.ru' },
  { role: 'Инженер', email: 'belov@toir-prof.ru' },
  { role: 'Мастер', email: 'ivanov@toir-prof.ru' },
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FromLocation {
  pathname?: string;
  search?: string;
  hash?: string;
}

function validateEmail(value: string): string | null {
  const email = value.trim();
  if (!email) return 'Введите email.';
  if (!EMAIL_PATTERN.test(email)) return 'Введите корректный email.';
  return null;
}

function validatePassword(value: string): string | null {
  if (!value) return 'Введите пароль.';
  if (value.length < 8) return 'Пароль должен содержать не менее 8 символов.';
  return null;
}

function readRemember(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== '0';
  } catch {
    return true;
  }
}

/** Упрощение по ТЗ: флаг «Запомнить меня» хранится в localStorage и используется слоем сессии. */
function storeRemember(value: boolean): void {
  try {
    localStorage.setItem(REMEMBER_KEY, value ? '1' : '0');
  } catch {
    // Недоступное хранилище не должно блокировать вход.
  }
}

function describeLoginError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'Неверный email или пароль';
    if (error.status === 429) {
      return error.message || 'Слишком много попыток входа. Попробуйте через минуту.';
    }
    if (error.status === 500) return 'Сервер временно недоступен. Попробуйте позже.';
    if (error.status === 0) return 'Ошибка соединения с сервером. Проверьте доступность сети.';
    return error.message || 'Не удалось выполнить вход.';
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Ошибка соединения с сервером. Проверьте доступность сети.';
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState<boolean>(readRemember);
  const [showPassword, setShowPassword] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [justLoggedIn, setJustLoggedIn] = useState(false);

  const fromState = (location.state as { from?: FromLocation } | null)?.from;
  const redirectTo = fromState?.pathname
    ? fromState.pathname + (fromState.search ?? '') + (fromState.hash ?? '')
    : ROUTES.dashboard;

  useEffect(() => {
    if (!isAuthenticated) return;
    navigate(justLoggedIn ? redirectTo : ROUTES.dashboard, { replace: true });
  }, [isAuthenticated, justLoggedIn, redirectTo, navigate]);

  const handleEmailBlur = () => {
    setEmailError(validateEmail(email));
  };

  const handlePasswordBlur = () => {
    setPasswordError(validatePassword(password));
  };

  const handleRememberChange = (checked: boolean) => {
    setRemember(checked);
    storeRemember(checked);
  };

  const handleDemoFill = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword(DEMO_PASSWORD);
    setEmailError(null);
    setPasswordError(null);
    setServerError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const emailMessage = validateEmail(email);
    const passwordMessage = validatePassword(password);
    setEmailError(emailMessage);
    setPasswordError(passwordMessage);
    setServerError(null);
    if (emailMessage || passwordMessage) return;

    storeRemember(remember);
    setLoading(true);
    try {
      await login(email.trim(), password);
      setJustLoggedIn(true);
    } catch (err) {
      setServerError(describeLoginError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="page-login">
      <aside className="page-login__brand">
        <div className="page-login__brand-top">
          <span className="page-login__logo" aria-hidden="true">
            <IconWrench size={26} />
          </span>
          <span className="page-login__brand-name">
            <strong>ТОиР-Проф</strong>
            <span>АО «ПМЗ»</span>
          </span>
        </div>

        <div className="page-login__brand-main">
          <span className="page-login__eyebrow">Система управления ТОиР · АО «ПМЗ»</span>
          <h1>Оборудование и ремонты — в одном контуре</h1>
          <p>
            Рабочее место руководителя ремонтной службы: график ТО, простои,
            материалы и заявки цехов без разрозненных таблиц
          </p>
        </div>

        <figure className="page-login__drawing">
          <LoginSchematic />
        </figure>

        <div className="page-login__brand-foot">
          © {MOCK_TODAY.getFullYear()} АО «ПМЗ» · ТОиР-Проф
        </div>
      </aside>

      <main className="page-login__panel">
        <div className="page-login__mobile-brand">
          <span className="page-login__logo page-login__logo--small" aria-hidden="true">
            <IconWrench size={20} />
          </span>
          <span className="page-login__brand-name">
            <strong>ТОиР-Проф</strong>
            <span>АО «ПМЗ»</span>
          </span>
        </div>

        <section className="page-login__card" aria-labelledby="login-title">
          <header className="page-login__card-head">
            <span className="page-login__eyebrow">Система управления ТОиР</span>
            <h2 id="login-title">Вход в систему</h2>
            <p>Учётные данные выданы администратором</p>
          </header>

          <form className="page-login__form" onSubmit={handleSubmit} noValidate>
            <Field label="Email" htmlFor="login-email" error={emailError} required>
              <Input
                id="login-email"
                type="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (emailError) setEmailError(null);
                  if (serverError) setServerError(null);
                }}
                onBlur={handleEmailBlur}
                placeholder="Введите email"
                autoComplete="username"
                autoFocus
                disabled={loading}
                invalid={Boolean(emailError)}
              />
            </Field>

            <Field label="Пароль" htmlFor="login-password" error={passwordError} required>
              <div className="page-login__password">
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    if (passwordError) setPasswordError(null);
                    if (serverError) setServerError(null);
                  }}
                  onBlur={handlePasswordBlur}
                  placeholder="Введите пароль"
                  autoComplete="current-password"
                  disabled={loading}
                  invalid={Boolean(passwordError)}
                />
                <button
                  type="button"
                  className={
                    'page-login__eye' + (showPassword ? ' is-visible' : '')
                  }
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  title={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  tabIndex={0}
                >
                  <IconEye size={17} />
                </button>
              </div>
            </Field>

            <div className="page-login__options">
              <Checkbox
                checked={remember}
                onChange={handleRememberChange}
                label="Запомнить меня"
                disabled={loading}
              />
              <button
                type="button"
                className="page-login__link"
                onClick={() => setForgotOpen(true)}
              >
                Восстановить пароль
              </button>
            </div>

            <Button type="submit" size="lg" block loading={loading} disabled={loading}>
              Войти
            </Button>

            {serverError ? (
              <div className="page-login__error" role="alert">
                {serverError}
              </div>
            ) : null}
          </form>

          <div className="page-login__demo">
            <div className="page-login__demo-head">
              <span className="page-login__demo-title">Демо-доступ</span>
              <span className="page-login__demo-pass">
                пароль <code>toir2027</code>
              </span>
            </div>
            <div className="page-login__demo-list">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  className="page-login__demo-row"
                  onClick={() => handleDemoFill(account.email)}
                  title={'Подставить ' + account.email + ' / ' + DEMO_PASSWORD}
                  disabled={loading}
                >
                  <span className="page-login__demo-role">{account.role}</span>
                  <span className="page-login__demo-email">{account.email}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <div className="page-login__foot">
          © {MOCK_TODAY.getFullYear()} АО «ПМЗ» · ТОиР-Проф
        </div>
      </main>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Восстановление пароля"
        size="sm"
        footer={
          <Button variant="secondary" onClick={() => setForgotOpen(false)}>
            Закрыть
          </Button>
        }
      >
        <p className="page-login__modal-text">
          Для восстановления пароля обратитесь к администратору системы
        </p>
      </Modal>
    </div>
  );
}
