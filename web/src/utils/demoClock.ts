const today = new Date();
today.setHours(12, 0, 0, 0);

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export const MOCK_TODAY = today;
export const TODAY_DAY =
  today.getFullYear() + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate());
