import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import type { Staff, Project, Assignment, ManagementAllocation } from '@/types';

// 导出类型
export type ExportType = 'projects' | 'assignments' | 'allocations' | 'staff';

/**
 * 导出为Excel
 */
export function exportToExcel(
  data: any[],
  filename: string,
  sheetName: string = 'Sheet1'
): void {
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], { type: 'application/octet-stream' });
  saveAs(blob, `${filename}.xlsx`);
}

/**
 * 导出为CSV
 */
export function exportToCSV(data: any[], filename: string): void {
  const ws = XLSX.utils.json_to_sheet(data);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  saveAs(blob, `${filename}.csv`);
}

/**
 * 导出看板为PDF
 */
export function exportToPDF(elementId: string, filename: string): void {
  const element = document.getElementById(elementId);
  if (!element) {
    console.error('Element not found');
    return;
  }

  const pdf = new jsPDF('p', 'mm', 'a4');
  const imgWidth = 190;
  const pageHeight = 277;

  html2canvas(element, { scale: 2 }).then(canvas => {
    const imgData = canvas.toDataURL('image/png');
    const imgHeight = (canvas.height * imgWidth) / canvas.width;

    let heightLeft = imgHeight;
    let position = 10;

    pdf.addImage(imgData, 'PNG', 10, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    while (heightLeft >= 0) {
      position = heightLeft - imgHeight;
      pdf.addPage();
      pdf.addImage(imgData, 'PNG', 10, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;
    }

    pdf.save(`${filename}.pdf`);
  });
}

/**
 * 解析上传的Excel/CSV文件
 */
export function parseUploadedFile(file: File): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
        const jsonData = XLSX.utils.sheet_to_json(firstSheet);
        resolve(jsonData);
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

/**
 * 验证并关联人员数据
 */
export function validateAndLinkStaff(
  parsedData: any[],
  existingStaff: Staff[]
): { valid: any[]; errors: string[] } {
  const valid: any[] = [];
  const errors: string[] = [];

  parsedData.forEach((row, index) => {
    const name = row['姓名'] || row['name'];
    const staff = existingStaff.find(s => s.name === name);

    if (staff) {
      valid.push({ ...row, _staffId: staff.id });
    } else {
      errors.push(`第${index + 2}行：未找到人员 "${name}"`);
    }
  });

  return { valid, errors };
}

/**
 * 验证并关联项目数据
 */
export function validateAndLinkProject(
  parsedData: any[],
  existingProjects: Project[]
): { valid: any[]; errors: string[] } {
  const valid: any[] = [];
  const errors: string[] = [];

  parsedData.forEach((row, index) => {
    const projectName = row['项目名称'] || row['name'];
    const project = existingProjects.find(p => p.name === projectName);

    if (project) {
      valid.push({ ...row, _projectId: project.id });
    } else {
      errors.push(`第${index + 2}行：未找到项目 "${projectName}"`);
    }
  });

  return { valid, errors };
}

/**
 * 导入任务分配数据
 */
export async function importAssignments(
  file: File,
  existingProjects: Project[],
  existingStaff: Staff[]
): Promise<{ success: number; warnings: number; errors: number; data: Assignment[] }> {
  const parsedData = await parseUploadedFile(file);
  const assignments: Assignment[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  parsedData.forEach((row, index) => {
    try {
      // 解析项目ID
      const projectId = row['所属项目编号'] || row['projectId'];
      const project = existingProjects.find(p => p.id === projectId || p.name === projectId);

      if (!project) {
        errors.push(`第${index + 2}行：未找到项目 "${projectId || row['项目名称']}"`);
        return;
      }

      // 解析人员ID
      const staffName = row['人员姓名'] || row['staffName'];
      const staffId = row['staffId'] || row['人员ID'];
      const staff = existingStaff.find(s => s.id === staffId || s.name === staffName);

      if (!staff) {
        errors.push(`第${index + 2}行：未找到人员 "${staffName || staffId}"`);
        return;
      }

      // 解析日期
      const taskStart = row['任务开始日期'] || row['taskStart'];
      const taskEnd = row['任务结束日期'] || row['taskEnd'];

      if (!taskStart || !taskEnd) {
        errors.push(`第${index + 2}行：任务时间不完整`);
        return;
      }

      // 计算总工时
      const dailyHours = Number(row['每日投入工时(h)']) || Number(row['dailyHours']) || 8;
      const startDate = new Date(taskStart);
      const endDate = new Date(taskEnd);
      const days = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      const totalHours = days * dailyHours;

      // 生成ID
      const id = row['id'] || `A-${projectId}-${staffId}-${Date.now()}`;

      assignments.push({
        id,
        projectId: project.id,
        staffId: staff.id,
        workRole: row['工作环节'] || row['workRole'] || '',
        taskContent: row['任务内容'] || row['taskContent'] || '',
        taskStart,
        taskEnd,
        dailyHours,
        totalHours,
        staffNature: (row['人员性质'] === '外包' || row['staffNature'] === 'outsource') ? 'outsource' : 'internal',
        phase: row['所属阶段'] || row['phase'] || 'production',
        isOvertime: false,
        note: row['备注'] || row['note'] || '',
      });
    } catch (err) {
      errors.push(`第${index + 2}行：解析失败 - ${err}`);
    }
  });

  return {
    success: assignments.length,
    warnings: warnings.length,
    errors: errors.length,
    data: assignments,
  };
}

/**
 * 导入项目数据
 */
export async function importProjects(
  file: File,
  existingStaff: Staff[]
): Promise<{ success: number; warnings: number; errors: number; data: Project[] }> {
  const parsedData = await parseUploadedFile(file);
  const projects: Project[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  parsedData.forEach((row, index) => {
    try {
      const id = row['项目编号'] || row['id'] || `PRJ-2026-${String(index + 1).padStart(3, '0')}`;
      const name = row['项目名称'] || row['name'];

      if (!name) {
        errors.push(`第${index + 2}行：项目名称不能为空`);
        return;
      }

      // 解析负责人
      const pmName = row['项目负责人姓名'] || row['pmName'];
      const pmId = row['pmId'] || row['项目负责人ID'];
      let pm = existingStaff.find(s => s.id === pmId || s.name === pmName);

      if (!pm) {
        warnings.push(`第${index + 2}行：未找到负责人 "${pmName || pmId}"，将设为空`);
      }

      // 类型映射
      const typeMap: Record<string, Project['type']> = {
        '长片动画': 'feature',
        'feature': 'feature',
        'PV': 'pv',
        'pv': 'pv',
        '文旅': 'tourism',
        'tourism': 'tourism',
        '广告': 'ad',
        'ad': 'ad',
        '零碎项目': 'misc',
        'misc': 'misc',
      };

      const type = typeMap[row['项目类型'] || row['type'] || 'misc'] || 'misc';

      projects.push({
        id,
        name,
        type,
        boardScope: row['板块归属'] === '数字文旅板' ? 'tourism' : row['板块归属'] === '跨板块' ? 'cross' : 'animation',
        confirmStatus: row['确认状态'] === '已确认' || row['confirmStatus'] === 'confirmed' ? 'confirmed' : 'pending',
        execStatus: (row['执行状态'] || row['execStatus'] || 'not_started') as Project['execStatus'],
        priority: Number(row['优先级']) || 1 as 1 | 2 | 3,
        pmId: pm?.id || '',
        planStart: row['计划开始日期'] || row['planStart'] || '',
        planEnd: row['计划结束日期'] || row['planEnd'] || '',
        workingDays: 0,
        progressPct: Number(row['完成进度(%)']) || Number(row['progressPct']) || 0,
        colorTag: row['项目颜色'] || row['colorTag'] || '#1890ff',
        mgmtWeight: Number(row['管理均摊权重']) || Number(row['mgmtWeight']) || 1,
        contractNo: row['合同编号'] || row['contractNo'],
        note: row['备注'] || row['note'],
      });
    } catch (err) {
      errors.push(`第${index + 2}行：解析失败 - ${err}`);
    }
  });

  return {
    success: projects.length,
    warnings: warnings.length,
    errors: errors.length,
    data: projects,
  };
}

/**
 * 格式化导出文件名
 */
export function formatExportFilename(type: ExportType): string {
  const date = new Date().toISOString().split('T')[0].replace(/-/g, '');
  const typeMap: Record<ExportType, string> = {
    projects: '项目总表',
    assignments: '人员任务排期',
    allocations: '管理均摊明细',
    staff: '人员花名册',
  };
  return `制片小管家_${typeMap[type]}__${date}`;
}

/**
 * 导出项目总表
 */
export function exportProjects(projects: Project[]): void {
  const data = projects.map(p => ({
    '项目编号': p.id,
    '项目名称': p.name,
    '项目类型': p.type,
    '板块归属': p.boardScope === 'animation' ? '动画影视板' : p.boardScope === 'tourism' ? '数字文旅板' : '跨板块',
    '确认状态': p.confirmStatus === 'confirmed' ? '已确认' : '待确认',
    '执行状态': p.execStatus,
    '优先级': p.priority,
    '计划开始': p.planStart,
    '计划结束': p.planEnd,
    '完成进度(%)': p.progressPct,
    '合同编号': p.contractNo || '',
    '颜色标签': p.colorTag,
    '备注': p.note || '',
  }));

  exportToExcel(data, formatExportFilename('projects'), '项目总表');
}

/**
 * 导出人员花名册
 */
export function exportStaff(staff: Staff[]): void {
  const data = staff.map(s => ({
    '序号': s.seq,
    '区域': s.region || '',
    '一级部门': s.dept1,
    '二级部门': s.dept2,
    '岗位': s.position,
    '姓名': s.name,
    '人员类型': s.staffType === 'management' ? '管理人员' : s.staffType === 'technical' ? '技术人员' : '商务人员',
    '所属板块': s.board === 'animation' ? '动画影视板' : s.board === 'tourism' ? '数字文旅板' : '共享',
    '全年额定工时(h)': s.annualHours,
    '标准日工时(h)': s.dailyHours,
    '在职状态': s.status === 'active' ? '在职' : '离职',
    '备注': s.note || '',
  }));

  exportToExcel(data, formatExportFilename('staff'), '人员花名册');
}

/**
 * 导出任务分配
 */
export function exportAssignments(
  assignments: Assignment[],
  projects: Project[],
  staff: Staff[]
): void {
  const data = assignments.map(a => {
    const project = projects.find(p => p.id === a.projectId);
    const staffMember = staff.find(s => s.id === a.staffId);
    return {
      '所属项目编号': a.projectId,
      '项目名称': project?.name || '',
      '人员姓名': staffMember?.name || '',
      '所属板块': staffMember?.board === 'animation' ? '动画影视板' : staffMember?.board === 'tourism' ? '数字文旅板' : '共享',
      '所属部门': staffMember?.dept2 || '',
      '岗位类型': staffMember?.staffType || '',
      '工作环节': a.workRole,
      '任务内容': a.taskContent,
      '任务开始日期': a.taskStart,
      '任务结束日期': a.taskEnd,
      '每日投入工时(h)': a.dailyHours,
      '总工时(h)': a.totalHours,
      '人员性质': a.staffNature === 'internal' ? '内部' : '外包',
      '所属阶段': a.phase,
      '备注': a.note || '',
    };
  });

  exportToExcel(data, formatExportFilename('assignments'), '任务分配');
}

/**
 * 导出管理均摊明细
 */
export function exportAllocations(
  allocations: ManagementAllocation[],
  projects: Project[],
  staff: Staff[]
): void {
  const data = allocations.map(a => {
    const project = projects.find(p => p.id === a.projectId);
    const staffMember = staff.find(s => s.id === a.staffId);
    return {
      '管理岗姓名': staffMember?.name || '',
      '所属部门': staffMember?.dept2 || '',
      '项目名称': project?.name || '',
      '板块归属': project?.boardScope === 'animation' ? '动画影视板' : project?.boardScope === 'tourism' ? '数字文旅板' : '跨板块',
      '均摊工时(h)': a.allocatedHours,
      '计算日期': a.calcDate,
    };
  });

  exportToExcel(data, formatExportFilename('allocations'), '管理均摊明细');
}

// 简单的html2canvas实现（用于PDF导出）
function html2canvas(element: HTMLElement, options: any): Promise<HTMLCanvasElement> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = element.offsetWidth * (options.scale || 1);
    canvas.height = element.offsetHeight * (options.scale || 1);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(options.scale || 1, options.scale || 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    resolve(canvas);
  });
}
