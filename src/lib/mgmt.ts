import type { Staff, Project, ManagementAllocation, SystemConfig } from '@/types';
import { calcWorkingDays, formatDate } from './calendar';

/**
 * 计算单个管理岗对单个项目的均摊工时
 */
export function calcSingleMgmtAllocation(
  staff: Staff,
  project: Project,
  totalWorkingDays: number
): number {
  // 公式：项目工期 / 全年工期 × 年工时 × mgmtWeight
  const annualDays = 240; // 年度标准工作日
  const annualHours = staff.annualHours || 1920;

  if (totalWorkingDays === 0) return 0;

  const allocation = (project.workingDays / annualDays) * annualHours * project.mgmtWeight;
  return Math.round(allocation * 100) / 100; // 保留2位小数
}

/**
 * 重新计算所有管理岗的均摊记录
 */
export function recalManagementAllocation(
  managementStaff: Staff[],
  projects: Project[],
  config: SystemConfig
): ManagementAllocation[] {
  const allocations: ManagementAllocation[] = [];
  const today = formatDate(new Date());

  // 只计算已确认项目的管理均摊
  const confirmedProjects = projects.filter(p => p.confirmStatus === 'confirmed');

  managementStaff.forEach(staff => {
    confirmedProjects.forEach(project => {
      const allocatedHours = calcSingleMgmtAllocation(staff, project, project.workingDays);

      allocations.push({
        id: `alloc-${staff.id}-${project.id}`,
        staffId: staff.id,
        projectId: project.id,
        allocatedHours,
        calcDate: today,
      });
    });
  });

  return allocations;
}

/**
 * 获取指定管理岗的总均摊工时
 */
export function getStaffTotalAllocation(
  staffId: string,
  allocations: ManagementAllocation[]
): number {
  return allocations
    .filter(a => a.staffId === staffId)
    .reduce((sum, a) => sum + a.allocatedHours, 0);
}

/**
 * 获取指定项目的总管理工时
 */
export function getProjectTotalMgmtHours(
  projectId: string,
  allocations: ManagementAllocation[]
): number {
  return allocations
    .filter(a => a.projectId === projectId)
    .reduce((sum, a) => sum + a.allocatedHours, 0);
}

/**
 * 获取管理岗对各项目的均摊明细
 */
export function getStaffAllocationDetails(
  staffId: string,
  allocations: ManagementAllocation[],
  projects: Project[]
): { projectName: string; allocatedHours: number }[] {
  return allocations
    .filter(a => a.staffId === staffId)
    .map(a => {
      const project = projects.find(p => p.id === a.projectId);
      return {
        projectName: project?.name || a.projectId,
        allocatedHours: a.allocatedHours,
      };
    })
    .sort((a, b) => b.allocatedHours - a.allocatedHours);
}

/**
 * 计算管理均摊占总工时的比例
 */
export function calcMgmtAllocationRatio(
  staffId: string,
  totalHours: number,
  allocations: ManagementAllocation[]
): number {
  if (totalHours === 0) return 0;
  const allocation = getStaffTotalAllocation(staffId, allocations);
  return Math.round((allocation / totalHours) * 100);
}
