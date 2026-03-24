// 人员表 Staff
export interface Staff {
  id: string; // 如 "S001"（动画板）/ "T001"（文旅板）
  seq: number; // 花名册序号
  dept1: string; // 一级部门
  dept2: string; // 二级部门
  position: string; // 岗位全称
  name: string; // 姓名
  staffType: 'ceo' | 'management' | 'technical' | 'business'; // ceo=集团CEO, management=管理人员, technical=技术人员, business=商务人员
  board: 'animation' | 'tourism' | 'shared'; // 所属板块
  region?: string; // 区域（文旅板需要，如"北京"）
  annualHours: number; // 全年额定工时，默认 1920
  dailyHours: number; // 标准日工时，默认 8
  status: 'active' | 'inactive';
  note?: string;
}

// 项目表 Project
export interface Project {
  id: string; // 如 "PRJ-2026-001"
  name: string; // 项目名称
  type: 'feature' | 'pv' | 'tourism' | 'ad' | 'misc';
  boardScope: 'animation' | 'tourism' | 'cross'; // 板块归属
  confirmStatus: 'confirmed' | 'pending';
  execStatus: 'not_started' | 'in_progress' | 'completed' | 'delayed' | 'suspended';
  priority: 1 | 2 | 3;
  pmId: string;
  planStart: string; // YYYY-MM-DD
  planEnd: string;
  actualStart?: string;
  actualEnd?: string;
  workingDays: number; // 系统自动计算
  progressPct: number; // 0~100
  colorTag: string;
  mgmtWeight: number; // 管理均摊权重，默认 1.0
  contractNo?: string; // 合同编号
  note?: string;
}

// 任务分配表 Assignment
export interface Assignment {
  id: string;
  projectId: string;
  staffId: string;
  workRole: string; // 工作环节
  taskContent: string; // 具体任务内容
  taskStart: string;
  taskEnd: string;
  dailyHours: number; // 默认 8
  totalHours: number; // 系统自动计算
  staffNature: 'internal' | 'outsource';
  phase: 'pre' | 'production' | 'post' | 'delivery';
  isOvertime: boolean; // 系统自动判断
  note?: string;
}

// 任务节点表 Task（支持树形结构）
export interface Task {
  id: string;
  projectId: string;
  parentTaskId?: string; // 父任务ID，用于树形结构
  name: string; // 节点名称
  description?: string; // 节点描述
  priority: 'high' | 'medium' | 'low'; // 优先级
  status: 'pending' | 'in_progress' | 'completed'; // 完成状态
  progress: number; // 0~100 进度条
  pmId?: string; // 负责人
  collaboratorIds?: string[]; // 协作人员
  startDate: string;
  endDate: string;
  actualStartDate?: string;
  actualEndDate?: string;
  attachments?: string[]; // 关联文件
  note?: string;
  sortOrder: number; // 排序
  createdAt: string;
  updatedAt: string;
}

// 管理均摊表 ManagementAllocation（系统自动生成）
export interface ManagementAllocation {
  id: string;
  staffId: string;
  projectId: string;
  allocatedHours: number;
  calcDate: string;
}

// 账号权限级别
export type PermissionLevel = 'L3' | 'L2' | 'L1';

// L3: 超级管理员 - 所有功能 + 系统配置 + 权限管理
// L2: 编辑者（制片/PM）- 需密令验证，可增删改项目/任务/人员分配
// L1: 查看者（团队成员）- 只读，查看自己及团队的排期

// 账号权限表 UserAccount
export interface UserAccount {
  id: string;
  username: string;
  passwordHash: string;
  displayName: string;
  role: 'superadmin' | 'admin' | 'viewer';
  permissionLevel: PermissionLevel;
  staffId?: string;
  email?: string;
  dingUserId?: string;
  isActive: boolean;
  lastLoginAt?: string;
  createdBy: string;
  createdAt: string;
  note?: string;
  mustChangePassword?: boolean; // 首次登录需修改密码
  secretCode?: string; // L2编辑者密令
}

// 权限检查结果
export interface PermissionCheck {
  canEdit: boolean;
  canDelete: boolean;
  canCreate: boolean;
  canViewAll: boolean;
  canManageSystem: boolean;
  canImportData: boolean;
  canExportData: boolean;
}

// 邮件配置表 EmailConfig
export interface EmailConfig {
  id: string;
  senderEmail: string;
  senderName: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPassEncrypted: string;
  recipients: EmailRecipient[];
  sendDay: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  sendTime: string;
  isEnabled: boolean;
  lastSentAt?: string;
  updatedBy: string;
  updatedAt: string;
}

export interface EmailRecipient {
  email: string;
  receiveType: 'weekly' | 'alert' | 'both';
}

// 钉钉配置表 DingTalkConfig
export interface DingTalkConfig {
  id: string;
  appKey: string;
  appSecretEncrypted: string;
  agentId: string;
  corpId: string;
  webhookUrl?: string;
  webhookSecret?: string;
  isEnabled: boolean;
  updatedBy: string;
  updatedAt: string;
}

// 系统配置表 SystemConfig
export interface SystemConfig {
  holidays: string[];
  workdayOverrides: string[];
  timezone: 'Asia/Shanghai';
  defaultDailyHours: number;
  fiscalYear: number;
  guestGanttEnabled: boolean;
}

// 操作日志表 OperationLog
export interface OperationLog {
  id: string;
  accountId: string;
  displayName: string;
  action: string;
  targetType: string;
  targetId: string;
  targetName: string;
  beforeValue?: string;
  afterValue?: string;
  ip?: string;
  createdAt: string;
}

// 空闲时段类型
export interface FreeSlot {
  staffId: string;
  startDate: string;
  endDate: string;
  availableHours: number;
  suggestedProjects: string[];
}

// 导入解析结果
export interface ParseResult {
  success: number;
  warnings: number;
  errors: number;
  data: any[];
  errorReport?: Blob;
}

// 看板统计数据
export interface DashboardStats {
  confirmedProjects: number;
  pendingProjects: number;
  inProgressProjects: number;
  delayedProjects: number;
  totalStaff: number;
  animationStaff: number;
  tourismStaff: number;
  normalHoursCount: number;
  highHoursCount: number;
  overloadedCount: number;
  contractCoverage: number;
  taskAssignmentRate: number;
  dataHealthIssues: number;
}

// 用户登录信息
export interface LoginInfo {
  username: string;
  password: string;
  rememberMe?: boolean;
}
