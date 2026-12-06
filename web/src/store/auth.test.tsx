import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http } from '../api/client';
import { getStoredUser, getToken } from '../api/token';
import { AuthProvider, useAuth } from './auth';
import { resetMockDb } from '../test/mockTestUtils';

function Probe() {
  const { user, login, logout } = useAuth();
  const [error, setError] = useState('');

  return (
    <div>
      <span data-testid="user">{user ? user.email : 'none'}</span>
      <span data-testid="error">{error}</span>
      <button
        type="button"
        onClick={() => {
          setError('');
          void login('admin@toir-prof.ru', 'toir2027').catch((caught: unknown) => {
            setError(caught instanceof Error ? caught.message : String(caught));
          });
        }}
      >
        Войти корректно
      </button>
      <button
        type="button"
        onClick={() => {
          setError('');
          void login('admin@toir-prof.ru', 'wrong-password').catch((caught: unknown) => {
            setError(caught instanceof Error ? caught.message : String(caught));
          });
        }}
      >
        Войти с ошибкой
      </button>
      <button type="button" onClick={logout}>
        Выйти
      </button>
    </div>
  );
}

function renderAuth() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

describe('AuthProvider', () => {
  beforeEach(() => {
    resetMockDb();
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('login с корректными данными устанавливает пользователя и токены', async () => {
    renderAuth();
    expect(screen.getByTestId('user')).toHaveTextContent('none');

    fireEvent.click(screen.getByRole('button', { name: 'Войти корректно' }));

    await waitFor(() => {
      expect(screen.getByTestId('user')).toHaveTextContent('admin@toir-prof.ru');
    });
    expect(getToken()).toBeTruthy();
    expect(getStoredUser()).toContain('admin@toir-prof.ru');
    expect(screen.getByTestId('error')).toHaveTextContent('');
  });

  it('login с неверным паролем показывает ошибку и не сохраняет сессию', async () => {
    renderAuth();
    fireEvent.click(screen.getByRole('button', { name: 'Войти с ошибкой' }));

    await waitFor(() => {
      expect(screen.getByTestId('error')).toHaveTextContent('Неверный email или пароль');
    });
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(getToken()).toBeNull();
    expect(getStoredUser()).toBeNull();
  });

  it('logout очищает токен, сохранённого пользователя и состояние', async () => {
    const postSpy = vi.spyOn(http, 'post');
    renderAuth();
    fireEvent.click(screen.getByRole('button', { name: 'Войти корректно' }));
    await waitFor(() => {
      expect(screen.getByTestId('user')).toHaveTextContent('admin@toir-prof.ru');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));

    await waitFor(() => {
      expect(screen.getByTestId('user')).toHaveTextContent('none');
    });
    expect(postSpy).toHaveBeenCalledWith('/auth/logout');
    expect(getToken()).toBeNull();
    expect(getStoredUser()).toBeNull();
  });
});
