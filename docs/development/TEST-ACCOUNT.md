# Демонстрационные учётные записи

> Эти записи создаются командой `setup.cmd` вместе с демо-данными. Пароль
> `toir2027` — учебный; перед внешним доступом смените его или отключите
> демонстрационные учётные записи.

Учебный стенд ТОиР-Проф. Все перечисленные записи используют один
демонстрационный пароль: **`toir2027`**.

| Роль | Email | Пользователь | Область доступа |
|---|---|---|---|
| `admin` | `admin@toir-prof.ru` | Администратор системы | всё, включая пользователей |
| `manager` | `egorov@toir-prof.ru` | Егоров А.А. | главный инженер, чтение и экспорт |
| `manager` | `gromov@toir-prof.ru` | Громов В.В. | начальник РМС, чтение и экспорт |
| `engineer` | `belov@toir-prof.ru` | Белов И.А. | справочники, график, свои заявки |
| `engineer` | `zaytsev@toir-prof.ru` | Зайцев П.Н. | справочники, график, свои заявки |
| `master` | `ivanov@toir-prof.ru` | Иванов И.И. | цех WS-1 |
| `master` | `petrov@toir-prof.ru` | Петров П.П. | цех WS-2 |
| `master` | `sidorov@toir-prof.ru` | Сидоров С.С. | цех WS-3 |
| `brigade_member` | `kuznetsov@toir-prof.ru` | Кузнецов А.Н. | BR-1, бригадир |
| `brigade_member` | `volkov@toir-prof.ru` | Волков В.Н. | BR-1 |
| `brigade_member` | `sokolov@toir-prof.ru` | Соколов Д.М. | BR-1 |
| `brigade_member` | `popov@toir-prof.ru` | Попов Е.А. | BR-1 |
| `brigade_member` | `morozov@toir-prof.ru` | Морозов П.А. | BR-2, бригадир |
| `brigade_member` | `novikov@toir-prof.ru` | Новиков С.Ю. | BR-2 |
| `brigade_member` | `fedorov@toir-prof.ru` | Фёдоров К.И. | BR-2 |
| `brigade_member` | `mikhailov@toir-prof.ru` | Михайлов Р.О. | BR-2 |
| `brigade_member` | `semenov@toir-prof.ru` | Семёнов Т.В. | BR-2 |
| `brigade_member` | `lebedev@toir-prof.ru` | Лебедев Н.В. | BR-3, бригадир |
| `brigade_member` | `pavlov@toir-prof.ru` | Павлов А.С. | BR-3 |
| `brigade_member` | `krylov@toir-prof.ru` | Крылов М.Д. | BR-3 |
| `brigade_member` | `orlov@toir-prof.ru` | Орлов И.П. | BR-3 |

«Бригадир» — организационная отметка в справочнике бригад. Отдельной роли API
нет: все участники бригады могут начинать и завершать работы, загружать фото и
списывать материалы; закрытие заявки выполняет мастер.

Эти учётные записи и пароль предназначены только для локального учебного
стенда. Не используйте их во внешнем или production-развёртывании.

Источники: таблица демо-пользователей в
[README backend](../../backend/README.md#демо-пользователи) и
[README web](../../web/README.md#демо-доступы).
