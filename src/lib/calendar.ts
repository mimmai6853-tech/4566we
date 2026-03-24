import type { SystemConfig } from '@/types';
import { HOLIDAYS_2026, WORKDAY_OVERRIDES_2026 } from '@/data/holidays';

/**
 * 计算两个日期之间的工作日数量
 */
export function calcWorkingDays(
  start: string,
  end: string,
  config?: Partial<SystemConfig>
): number {
  const holidays = config?.holidays || HOLIDAYS_2026;
  const workdayOverrides = config?.workdayOverrides || WORKDAY_OVERRIDES_2026;

  const startDate = new Date(start);
  const endDate = new Date(end);

  if (startDate > endDate) return 0;

  let count = 0;
  const current = new Date(startDate);

  while (current <= endDate) {
    if (isWorkingDay(current, holidays, workdayOverrides)) {
      count++;
    }
    current.setDate(current.getDate() + 1);
  }

  return count;
}

/**
 * 判断指定日期是否为工作日
 */
export function isWorkingDay(
  date: Date | string,
  holidays?: string[],
  workdayOverrides?: string[]
): boolean {
  const dateStr = typeof date === 'string' ? date : formatDate(date);
  const h = holidays || HOLIDAYS_2026;
  const w = workdayOverrides || WORKDAY_OVERRIDES_2026;

  // 检查调休上班日
  if (w.includes(dateStr)) {
    return true;
  }

  // 检查法定节假日
  if (h.includes(dateStr)) {
    return false;
  }

  // 检查周末
  const d = typeof date === 'string' ? new Date(date) : date;
  const dayOfWeek = d.getDay();
  return dayOfWeek !== 0 && dayOfWeek !== 6;
}

/**
 * 获取日期范围内所有工作日列表
 */
export function getWorkingDayList(
  start: string,
  end: string,
  config?: Partial<SystemConfig>
): string[] {
  const holidays = config?.holidays || HOLIDAYS_2026;
  const workdayOverrides = config?.workdayOverrides || WORKDAY_OVERRIDES_2026;

  const startDate = new Date(start);
  const endDate = new Date(end);
  const result: string[] = [];

  const current = new Date(startDate);

  while (current <= endDate) {
    if (isWorkingDay(current, holidays, workdayOverrides)) {
      result.push(formatDate(current));
    }
    current.setDate(current.getDate() + 1);
  }

  return result;
}

/**
 * 格式化日期为 YYYY-MM-DD
 */
export function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * 解析日期字符串
 */
export function parseDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/**
 * 计算两个日期之间的天数（包含首尾日）
 */
export function daysBetween(start: string, end: string): number {
  const startDate = new Date(start);
  const endDate = new Date(end);
  const diffTime = endDate.getTime() - startDate.getTime();
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
}

/**
 * 判断是否在日期范围内
 */
export function isInRange(date: string, start: string, end: string): boolean {
  return date >= start && date <= end;
}

/**
 * 获取今天的日期字符串
 */
export function getToday(): string {
  return formatDate(new Date());
}

/**
 * 获取当前月份的工作日列表
 */
export function getCurrentMonthWorkingDays(config?: Partial<SystemConfig>): string[] {
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const start = formatDate(new Date(year, month, 1));
  const end = formatDate(new Date(year, month + 1, 0));
  return getWorkingDayList(start, end, config);
}

/**
 * 获取本周的起始和结束日期
 */
export function getWeekRange(date: Date = new Date()): { start: string; end: string } {
  const dayOfWeek = date.getDay();
  const start = new Date(date);
  start.setDate(date.getDate() - (dayOfWeek === 0 ? 6 : dayOfWeek - 1));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return {
    start: formatDate(start),
    end: formatDate(end)
  };
}

/**
 * 获取指定年的所有月份
 */
export function getYearMonths(year: number): { month: number; label: string }[] {
  const months = [];
  for (let i = 1; i <= 12; i++) {
    const date = new Date(year, i - 1, 1);
    months.push({
      month: i,
      label: `${year}年${i}月`
    });
  }
  return months;
}
