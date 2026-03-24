import type { Staff, Assignment, Project, SystemConfig, FreeSlot } from '@/types';
import { calcWorkingDays, isInRange, formatDate } from './calendar';

/**
 * 计算指定人员在日期范围内的已分配工时
 */
export function calcStaffAllocatedHours(
  staffId: string,
  start: string,
  end: string,
  assignments: Assignment[],
  config?: SystemConfig
): number {
  const relevantAssignments = assignments.filter(a => {
    if (a.staffId !== staffId) return false;
    // 检查日期范围是否有交集
    return a.taskStart <= end && a.taskEnd >= start;
  });

  return relevantAssignments.reduce((sum, a) => {
    // 计算重叠的工作日
    const overlapStart = a.taskStart > start ? a.taskStart : start;
    const overlapEnd = a.taskEnd < end ? a.taskEnd : end;
    const workingDays = calcWorkingDays(overlapStart, overlapEnd, config);
    return sum + (workingDays * a.dailyHours);
  }, 0);
}

/**
 * 计算指定人员在指定日期的饱和度
 */
export function calcSaturationRate(
  staffId: string,
  date: string,
  assignments: Assignment[],
  staff?: Staff
): number {
  const dayAssignments = assignments.filter(a =>
    a.staffId === staffId &&
    a.taskStart <= date &&
    a.taskEnd >= date
  );

  if (dayAssignments.length === 0) return 0;

  const totalHours = dayAssignments.reduce((sum, a) => sum + a.dailyHours, 0);
  const standardHours = staff?.dailyHours || 8;

  return Math.round((totalHours / standardHours) * 100) / 100;
}

/**
 * 查找人员的空闲时段
 */
export function calcFreeSlots(
  staffId: string,
  year: number,
  assignments: Assignment[],
  staff: Staff,
  config: SystemConfig
): FreeSlot[] {
  const slots: FreeSlot[] = [];
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const staffAssignments = assignments
    .filter(a => a.staffId === staffId)
    .sort((a, b) => a.taskStart.localeCompare(b.taskStart));

  // 构建已分配日期集合
  const busyDates = new Set<string>();
  staffAssignments.forEach(a => {
    let current = new Date(a.taskStart);
    const endDate = new Date(a.taskEnd);
    while (current <= endDate) {
      busyDates.add(formatDate(current));
      current.setDate(current.getDate() + 1);
    }
  });

  // 查找30天以上的空闲时段
  let slotStart: string | null = null;
  let slotDays = 0;
  const current = new Date(yearStart);
  const end = new Date(yearEnd);

  while (current <= end) {
    const dateStr = formatDate(current);
    const isWeekend = current.getDay() === 0 || current.getDay() === 6;
    const isHoliday = config.holidays.includes(dateStr);

    if (!busyDates.has(dateStr) && !isWeekend && !isHoliday) {
      if (!slotStart) slotStart = dateStr;
      slotDays++;
    } else {
      if (slotDays >= 30) {
        const prevDate = new Date(current);
        prevDate.setDate(prevDate.getDate() - 1);
        slots.push({
          staffId,
          startDate: slotStart,
          endDate: formatDate(prevDate),
          availableHours: slotDays * (staff.dailyHours || 8),
          suggestedProjects: [],
        });
      }
      slotStart = null;
      slotDays = 0;
    }
    current.setDate(current.getDate() + 1);
  }

  // 检查年末是否有足够长度的空闲时段
  if (slotDays >= 30) {
    const prevDate = new Date(current);
    prevDate.setDate(prevDate.getDate() - 1);
    slots.push({
      staffId,
      startDate: slotStart!,
      endDate: formatDate(prevDate),
      availableHours: slotDays * (staff.dailyHours || 8),
      suggestedProjects: [],
    });
  }

  return slots;
}

/**
 * 任务分配变更后的联动重算
 * 返回更新后的warnings列表
 */
export function recalcAfterAssignmentChange(
  changedAssignmentId: string,
  assignments: Assignment[],
  projects: Project[],
  staff: Staff[],
  config: SystemConfig
): { warnings: string[]; allocations: any[] } {
  const warnings: string[] = [];
  const today = formatDate(new Date());

  // 1. 检查工时冲突
  const staffIds = [...new Set(assignments.map(a => a.staffId))];
  staffIds.forEach(staffId => {
    const staffInfo = staff.find(s => s.id === staffId);
    if (!staffInfo) return;

    // 按日期分组统计工时
    const dateHours = new Map<string, number>();
    assignments
      .filter(a => a.staffId === staffId)
      .forEach(a => {
        let current = new Date(a.taskStart);
        const endDate = new Date(a.taskEnd);
        while (current <= endDate) {
          const dateStr = formatDate(current);
          dateHours.set(dateStr, (dateHours.get(dateStr) || 0) + a.dailyHours);
          current.setDate(current.getDate() + 1);
        }
      });

    // 检查超载
    dateHours.forEach((hours, date) => {
      if (hours > staffInfo.dailyHours) {
        warnings.push(`[${staffInfo.name}] 在 ${date} 的工时超过标准 (${hours}h > ${staffInfo.dailyHours}h)`);
      }
    });
  });

  // 2. 检查延期项目
  projects.forEach(project => {
    const endDate = new Date(project.planEnd);
    const todayDate = new Date(today);
    if (endDate < todayDate && project.execStatus !== 'completed') {
      const daysOverdue = Math.ceil((todayDate.getTime() - endDate.getTime()) / (1000 * 60 * 60 * 24));
      if (!project.confirmStatus || project.confirmStatus === 'confirmed') {
        warnings.push(`[${project.name}] 已延期 ${daysOverdue} 天`);
      }
    }
  });

  // 3. 检查未分配人员
  staff.filter(s => s.status === 'active').forEach(s => {
    const staffAssignments = assignments.filter(a => a.staffId === s.id);
    if (staffAssignments.length === 0) {
      warnings.push(`[${s.name}] 当前无任务分配`);
    }
  });

  // 4. 检查缺少合同编号的项目
  projects.filter(p => p.confirmStatus === 'confirmed').forEach(p => {
    if (!p.contractNo) {
      warnings.push(`[${p.name}] 缺少合同编号`);
    }
  });

  return { warnings, allocations: [] };
}

/**
 * 计算人员的年度饱和度
 */
export function calcYearSaturation(
  staffId: string,
  year: number,
  assignments: Assignment[],
  staffInfo: Staff
): number {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  const totalHours = calcStaffAllocatedHours(staffId, yearStart, yearEnd, assignments);
  const annualHours = staffInfo.annualHours || 1920;

  return Math.round((totalHours / annualHours) * 100);
}

/**
 * 获取人员在某月的饱和度
 */
export function calcMonthSaturation(
  staffId: string,
  year: number,
  month: number,
  assignments: Assignment[],
  staffInfo: Staff
): number {
  const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
  const monthEnd = `${year}-${String(month).padStart(2, '0')}-${new Date(year, month, 0).getDate()}`;

  const totalHours = calcStaffAllocatedHours(staffId, monthStart, monthEnd, assignments);
  const monthlyHours = (staffInfo.annualHours || 1920) / 12;

  return Math.round((totalHours / monthlyHours) * 100);
}
