import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BrigadesTab } from './BrigadesTab';
const mocks = vi.hoisted(() => ({ put: vi.fn(), refresh: vi.fn(), role: 'admin' }));
vi.mock('../../../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api/client')>();
  return { ...actual, http: { ...actual.http, put: mocks.put } };
});
vi.mock('../../../store/auth', () => ({ useAuth: () => ({ user: { role: mocks.role } }) }));
vi.mock('../../../hooks/useApiQuery', () => ({ useApiQuery: () => ({
  data: [{ id: 'crew-1', code: 'БР-01', name: 'Механики', specialization: 'Ремонт', isActive: true, activeOrders: 1,
    leaderId: 'current', members: [
      { id: 'current', fullName: 'Петров', isActive: true, role: 'brigade_member', brigadeId: 'crew-1' },
      { id: 'next', fullName: 'Иванов', isActive: true, role: 'brigade_member', brigadeId: 'crew-1' },
      { id: 'inactive', fullName: 'Неактивный', isActive: false, role: 'brigade_member', brigadeId: 'crew-1' },
      { id: 'foreign', fullName: 'Чужая бригада', isActive: true, role: 'brigade_member', brigadeId: 'crew-2' },
      { id: 'master', fullName: 'Мастер', isActive: true, role: 'master', brigadeId: 'crew-1' },
    ] }], loading: false, error: null, refresh: mocks.refresh,
}) }));
describe('Назначение бригадира', () => {
  beforeEach(() => { mocks.role = 'admin'; mocks.put.mockReset(); mocks.refresh.mockReset(); });
  it('назначает только активного участника своей бригады и снимает назначение', async () => {
    mocks.put.mockResolvedValue({ success: true }); render(<BrigadesTab />);
    for (const name of ['Неактивный', 'Чужая бригада', 'Мастер']) expect(screen.queryByRole('option', { name })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Бригадир БР-01'), { target: { value: 'next' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить бригадира' }));
    await waitFor(() => expect(mocks.put).toHaveBeenCalledWith('/brigades/crew-1/leader', { leaderId: 'next' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Бригадир сохранён');
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Бригадир: Иванов')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Бригадир БР-01'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить бригадира' }));
    await waitFor(() => expect(mocks.put).toHaveBeenLastCalledWith('/brigades/crew-1/leader', { leaderId: null }));
  });
  it('при отказе сервера сохраняет прежнее назначение и разрешает повтор', async () => {
    mocks.put.mockRejectedValue(new Error('Назначение запрещено')); render(<BrigadesTab />);
    fireEvent.change(screen.getByLabelText('Бригадир БР-01'), { target: { value: 'next' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить бригадира' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Назначение запрещено');
    expect(screen.getByText('Бригадир: Петров')).toBeInTheDocument();
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Сохранить бригадира' })).toBeEnabled();
  });
  it('другой роли доступен только просмотр', () => {
    mocks.role = 'engineer'; render(<BrigadesTab />);
    expect(screen.getByText('Бригадир: Петров')).toBeInTheDocument();
    expect(screen.queryByLabelText('Бригадир БР-01')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сохранить бригадира' })).not.toBeInTheDocument();
  });
});
