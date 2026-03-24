import { create } from 'zustand';
import type {
  Staff,
  Project,
  Assignment,
  Task,
  ManagementAllocation,
  SystemConfig,
  UserAccount,
  PermissionCheck,
  EmailConfig,
  DingTalkConfig,
  OperationLog,
  FreeSlot,
  DashboardStats
} from '@/types';
import { ALL_STAFF, MANAGEMENT_IDS } from '@/data/staff';
import { INITIAL_PROJECTS } from '@/data/projects';
import { INITIAL_ASSIGNMENTS } from '@/data/assignments';
import { HOLIDAYS_2026, WORKDAY_OVERRIDES_2026 } from '@/data/holidays';
import { recalcAfterAssignmentChange } from '@/lib/hours';
import { recalManagementAllocation } from '@/lib/mgmt';

// 权限检查函数
export const checkPermission = (user: UserAccount | null): PermissionCheck => {
  if (!user) {
    return {
      canEdit: false,
      canDelete: false,
      canCreate: false,
      canViewAll: false,
      canManageSystem: false,
      canImportData: false,
      canExportData: false,
    };
  }

  switch (user.permissionLevel) {
    case 'L3': // 超级管理员
      return {
        canEdit: true,
        canDelete: true,
        canCreate: true,
        canViewAll: true,
        canManageSystem: true,
        canImportData: true,
        canExportData: true,
      };
    case 'L2': // 编辑者（制片/PM）
      return {
        canEdit: true,
        canDelete: true,
        canCreate: true,
        canViewAll: true,
        canManageSystem: false,
        canImportData: true,
        canExportData: true,
      };
    case 'L1': // 查看者
    default:
      return {
        canEdit: false,
        canDelete: false,
        canCreate: false,
        canViewAll: false,
        canManageSystem: false,
        canImportData: false,
        canExportData: true,
      };
  }
};

interface AppState {
  // 数据层
  staff: Staff[];
  projects: Project[];
  assignments: Assignment[];
  tasks: Task[];
  allocations: ManagementAllocation[];
  config: SystemConfig;
  currentUser: UserAccount | null;

  // 运行时状态
  warnings: string[];
  lastImportResult: { success: number; warnings: number; errors: number } | null;

  // 编辑模式
  isEditMode: boolean;
  // 密令验证状态（L2编辑者需要）
  secretVerified: boolean;

  // 账号相关（本地存储模拟）
  accounts: UserAccount[];

  // 钉钉/邮件配置（预留接口）
  dingtalkConfig: DingTalkConfig | null;
  emailConfig: EmailConfig | null;

  // 操作日志
  operationLogs: OperationLog[];

  // Actions
  setStaff: (staff: Staff[]) => void;
  setProjects: (projects: Project[]) => void;
  upsertProject: (project: Project) => void;
  deleteProject: (id: string) => void;
  setAssignments: (assignments: Assignment[]) => void;
  upsertAssignment: (assignment: Assignment) => void;
  deleteAssignment: (id: string) => void;
  // 任务节点管理
  setTasks: (tasks: Task[]) => void;
  upsertTask: (task: Task) => void;
  deleteTask: (id: string) => void;
  setAllocations: (allocations: ManagementAllocation[]) => void;
  setWarnings: (warnings: string[]) => void;
  setCurrentUser: (user: UserAccount | null) => void;
  setConfig: (config: Partial<SystemConfig>) => void;
  setLastImportResult: (result: { success: number; warnings: number; errors: number } | null) => void;

  // 编辑模式
  toggleEditMode: () => void;
  verifySecret: (code: string) => boolean;

  // 账号管理
  addAccount: (account: UserAccount) => void;
  updateAccount: (id: string, updates: Partial<UserAccount>) => void;
  deleteAccount: (id: string) => void;

  // 钉钉/邮件配置
  setDingtalkConfig: (config: DingTalkConfig | null) => void;
  setEmailConfig: (config: EmailConfig | null) => void;

  // 操作日志
  addLog: (log: OperationLog) => void;

  // 初始化
  initializeData: () => void;

  // 计算属性
  getDashboardStats: () => DashboardStats;
  getFreeSlots: (staffId: string, year: number) => FreeSlot[];
}

// 初始超级管理员账号
const INITIAL_ACCOUNTS: UserAccount[] = [
  // 测试账号 - L3超级管理员（最高权限）
  {
    id: "acc-test",
    username: "1",
    passwordHash: "1",
    displayName: "测试管理员",
    role: "superadmin",
    permissionLevel: "L3",
    isActive: true,
    createdBy: "system",
    createdAt: new Date().toISOString(),
  },
  // 集团CEO - L3超级管理员
  {
    id: "acc-000",
    username: "wangyunfei",
    passwordHash: "WangCEO@2026",
    displayName: "王云飞",
    role: "superadmin",
    permissionLevel: "L3",
    staffId: "S000",
    isActive: true,
    createdBy: "system",
    createdAt: new Date().toISOString(),
    mustChangePassword: true,
  },
  // 预置L3超级管理员
  {
    id: "acc-001",
    username: "superadmin",
    passwordHash: "Qkt@2026", // 实际应加密存储
    displayName: "超级管理员",
    role: "superadmin",
    permissionLevel: "L3",
    isActive: true,
    createdBy: "system",
    createdAt: new Date().toISOString(),
    mustChangePassword: true,
  },
  // L2编辑者（制片总监）
  {
    id: "acc-002",
    username: "heying",
    passwordHash: "HeYing@123",
    displayName: "何颖",
    role: "admin",
    permissionLevel: "L2",
    secretCode: "PM2026", // 编辑密令
    staffId: "S004",
    isActive: true,
    createdBy: "system",
    createdAt: new Date().toISOString(),
  },
  // L2编辑者
  {
    id: "acc-003",
    username: "guoyuchao",
    passwordHash: "GuoYC@123",
    displayName: "郭宇超",
    role: "admin",
    permissionLevel: "L2",
    secretCode: "PM2026",
    staffId: "S006",
    isActive: true,
    createdBy: "system",
    createdAt: new Date().toISOString(),
  },
  // L2编辑者（COO）
  {
    id: "acc-004",
    username: "lizongbei",
    passwordHash: "LiZB@123",
    displayName: "李宗倍",
    role: "admin",
    permissionLevel: "L2",
    secretCode: "COO2026",
    staffId: "S001",
    isActive: true,
    createdBy: "system",
    createdAt: new Date().toISOString(),
  },
];

export const useAppStore = create<AppState>((set, get) => ({
  // 初始数据
  staff: ALL_STAFF,
  projects: INITIAL_PROJECTS,
  assignments: INITIAL_ASSIGNMENTS,
  tasks: [],
  allocations: [],
  config: {
    holidays: HOLIDAYS_2026,
    workdayOverrides: WORKDAY_OVERRIDES_2026,
    timezone: 'Asia/Shanghai',
    defaultDailyHours: 8,
    fiscalYear: 2026,
    guestGanttEnabled: false,
  },
  currentUser: null,
  warnings: [],
  lastImportResult: null,
  isEditMode: false,
  secretVerified: false,
  accounts: INITIAL_ACCOUNTS,
  dingtalkConfig: null,
  emailConfig: null,
  operationLogs: [],

  // Actions
  setStaff: (staff) => set({ staff }),

  setProjects: (projects) => set({ projects }),

  upsertProject: (project) => set((state) => {
    const idx = state.projects.findIndex(p => p.id === project.id);
    const newProjects = idx >= 0
      ? state.projects.map((p, i) => i === idx ? project : p)
      : [...state.projects, project];

    // 触发联动重算
    const { warnings, allocations } = recalcAfterAssignmentChange(
      project.id,
      state.assignments,
      newProjects,
      state.staff,
      state.config
    );

    return {
      projects: newProjects,
      warnings,
      allocations: recalManagementAllocation(
        state.staff.filter(s => MANAGEMENT_IDS.includes(s.id)),
        newProjects,
        state.config
      ),
    };
  }),

  deleteProject: (id) => set((state) => {
    const newProjects = state.projects.filter(p => p.id !== id);
    const newAssignments = state.assignments.filter(a => a.projectId !== id);

    return {
      projects: newProjects,
      assignments: newAssignments,
      allocations: recalManagementAllocation(
        state.staff.filter(s => MANAGEMENT_IDS.includes(s.id)),
        newProjects,
        state.config
      ),
    };
  }),

  setAssignments: (assignments) => set({ assignments }),

  upsertAssignment: (assignment) => set((state) => {
    const idx = state.assignments.findIndex(a => a.id === assignment.id);
    const newAssignments = idx >= 0
      ? state.assignments.map((a, i) => i === idx ? assignment : a)
      : [...state.assignments, assignment];

    // 触发联动重算
    const { warnings, allocations } = recalcAfterAssignmentChange(
      assignment.id,
      newAssignments,
      state.projects,
      state.staff,
      state.config
    );

    return {
      assignments: newAssignments,
      warnings,
      allocations: recalManagementAllocation(
        state.staff.filter(s => MANAGEMENT_IDS.includes(s.id)),
        state.projects,
        state.config
      ),
    };
  }),

  deleteAssignment: (id) => set((state) => {
    const newAssignments = state.assignments.filter(a => a.id !== id);

    // 触发联动重算
    const { warnings } = recalcAfterAssignmentChange(
      id,
      newAssignments,
      state.projects,
      state.staff,
      state.config
    );

    return {
      assignments: newAssignments,
      warnings,
      allocations: recalManagementAllocation(
        state.staff.filter(s => MANAGEMENT_IDS.includes(s.id)),
        state.projects,
        state.config
      ),
    };
  }),

  // 任务节点管理
  setTasks: (tasks) => set({ tasks }),

  upsertTask: (task) => set((state) => {
    const idx = state.tasks.findIndex(t => t.id === task.id);
    const newTasks = idx >= 0
      ? state.tasks.map((t, i) => i === idx ? task : t)
      : [...state.tasks, task];
    return { tasks: newTasks };
  }),

  deleteTask: (id) => set((state) => {
    // 删除任务及其子任务
    const idsToDelete = new Set<string>();
    const findChildren = (parentId: string) => {
      idsToDelete.add(parentId);
      state.tasks.filter(t => t.parentTaskId === parentId).forEach(t => findChildren(t.id));
    };
    findChildren(id);
    return { tasks: state.tasks.filter(t => !idsToDelete.has(t.id)) };
  }),

  setAllocations: (allocations) => set({ allocations }),

  setWarnings: (warnings) => set({ warnings }),

  setCurrentUser: (user) => set({ currentUser: user }),

  setConfig: (config) => set((state) => ({
    config: { ...state.config, ...config }
  })),

  setLastImportResult: (result) => set({ lastImportResult: result }),

  toggleEditMode: () => set((state) => ({ isEditMode: !state.isEditMode })),

  verifySecret: (code: string) => {
    const state = get();
    if (state.currentUser?.permissionLevel === 'L3') {
      // L3不需要密令验证
      set({ secretVerified: true });
      return true;
    }
    if (state.currentUser?.secretCode === code) {
      set({ secretVerified: true });
      return true;
    }
    return false;
  },

  // 账号管理
  addAccount: (account) => set((state) => ({
    accounts: [...state.accounts, account]
  })),

  updateAccount: (id, updates) => set((state) => ({
    accounts: state.accounts.map(a => a.id === id ? { ...a, ...updates } : a)
  })),

  deleteAccount: (id) => set((state) => ({
    accounts: state.accounts.filter(a => a.id !== id)
  })),

  // 钉钉/邮件配置
  setDingtalkConfig: (config) => set({ dingtalkConfig: config }),
  setEmailConfig: (config) => set({ emailConfig: config }),

  // 操作日志
  addLog: (log) => set((state) => ({
    operationLogs: [log, ...state.operationLogs].slice(0, 1000) // 保留最近1000条
  })),

  // 初始化
  initializeData: () => {
    const state = get();
    const allocations = recalManagementAllocation(
      state.staff.filter(s => MANAGEMENT_IDS.includes(s.id)),
      state.projects,
      state.config
    );
    set({ allocations });
  },

  // 计算属性
  getDashboardStats: () => {
    const state = get();
    const now = new Date();
    const confirmedProjects = state.projects.filter(p => p.confirmStatus === 'confirmed');
    const pendingProjects = state.projects.filter(p => p.confirmStatus === 'pending');
    const inProgressProjects = confirmedProjects.filter(p => p.execStatus === 'in_progress');
    const delayedProjects = confirmedProjects.filter(p => {
      const endDate = new Date(p.planEnd);
      return endDate < now && p.execStatus !== 'completed';
    });

    const animationStaff = state.staff.filter(s => s.board === 'animation' && s.status === 'active');
    const tourismStaff = state.staff.filter(s => s.board === 'tourism' && s.status === 'active');

    const totalStaff = animationStaff.length + tourismStaff.length;
    const activeStaff = state.staff.filter(s => s.status === 'active');

    // 计算工时状态
    let normalHoursCount = 0;
    let highHoursCount = 0;
    let overloadedCount = 0;

    activeStaff.forEach(staff => {
      const staffAssignments = state.assignments.filter(a => a.staffId === staff.id);
      const todayStr = now.toISOString().split('T')[0];
      const todayAssignments = staffAssignments.filter(a =>
        a.taskStart <= todayStr && a.taskEnd >= todayStr
      );
      const todayHours = todayAssignments.reduce((sum, a) => sum + a.dailyHours, 0);

      if (todayHours === 0) normalHoursCount++;
      else if (todayHours <= staff.dailyHours) normalHoursCount++;
      else if (todayHours <= staff.dailyHours * 1.2) highHoursCount++;
      else overloadedCount++;
    });

    // 计算合同覆盖率
    const projectsWithContract = state.projects.filter(p => p.contractNo).length;
    const contractCoverage = state.projects.length > 0
      ? Math.round((projectsWithContract / state.projects.length) * 100)
      : 0;

    // 计算任务分配覆盖率
    const totalAssignableHours = activeStaff.reduce((sum, s) => sum + s.annualHours, 0);
    const assignedHours = state.assignments.reduce((sum, a) => sum + a.totalHours, 0);
    const taskAssignmentRate = totalAssignableHours > 0
      ? Math.round((assignedHours / totalAssignableHours) * 100)
      : 0;

    // 数据健康问题
    const dataHealthIssues = delayedProjects.length +
      (state.projects.filter(p => !p.contractNo).length > 0 ? 1 : 0) +
      (state.assignments.length === 0 ? 1 : 0);

    return {
      confirmedProjects: confirmedProjects.length,
      pendingProjects: pendingProjects.length,
      inProgressProjects: inProgressProjects.length,
      delayedProjects: delayedProjects.length,
      totalStaff,
      animationStaff: animationStaff.length,
      tourismStaff: tourismStaff.length,
      normalHoursCount,
      highHoursCount,
      overloadedCount,
      contractCoverage,
      taskAssignmentRate,
      dataHealthIssues,
    };
  },

  getFreeSlots: (staffId: string, year: number) => {
    const state = get();
    const staff = state.staff.find(s => s.id === staffId);
    if (!staff) return [];

    const slots: FreeSlot[] = [];
    const yearStart = `${year}-01-01`;
    const yearEnd = `${year}-12-31`;
    const staffAssignments = state.assignments.filter(a => a.staffId === staffId);

    // 简化逻辑：查找30天以上的空闲时段
    const busyDates = new Set<string>();
    staffAssignments.forEach(a => {
      const start = new Date(a.taskStart);
      const end = new Date(a.taskEnd);
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        busyDates.add(d.toISOString().split('T')[0]);
      }
    });

    let slotStart: string | null = null;
    let slotDays = 0;

    for (let d = new Date(yearStart); d <= new Date(yearEnd); d.setDate(d.getDate() + 1)) {
      const dateStr = d.toISOString().split('T')[0];
      const isWeekend = d.getDay() === 0 || d.getDay() === 6;
      const isHoliday = state.config.holidays.includes(dateStr);

      if (!busyDates.has(dateStr) && !isWeekend && !isHoliday) {
        if (!slotStart) slotStart = dateStr;
        slotDays++;
      } else if (slotDays >= 30) {
        const endDate = new Date(d);
        endDate.setDate(endDate.getDate() - 1);
        slots.push({
          staffId,
          startDate: slotStart,
          endDate: endDate.toISOString().split('T')[0],
          availableHours: slotDays * staff.dailyHours,
          suggestedProjects: state.projects
            .filter(p => p.confirmStatus === 'pending')
            .map(p => p.name),
        });
        slotStart = null;
        slotDays = 0;
      } else {
        slotStart = null;
        slotDays = 0;
      }
    }

    return slots;
  },
}));

// 初始化数据
useAppStore.getState().initializeData();
