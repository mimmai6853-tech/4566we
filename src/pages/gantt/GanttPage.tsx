import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import {
  Card, Typography, Space, Select, Button, Tag, Tooltip, Drawer,
  Descriptions, Progress, Upload, message, Modal, Form, Input, InputNumber, DatePicker, Popconfirm, Divider
} from 'antd';
import {
  DownloadOutlined, UploadOutlined, PlusOutlined, EditOutlined,
  DeleteOutlined, CalendarOutlined, TeamOutlined, ProjectOutlined,
  LockOutlined, UnlockOutlined, LinkOutlined, LeftOutlined, RightOutlined,
  FastBackwardOutlined, FastForwardOutlined, ExpandOutlined, CompressOutlined,
  SubnodeOutlined
} from '@ant-design/icons';
import type { UploadProps } from 'antd';
import type { Project } from '@/types';
import { useAppStore } from '@/store';
import { formatDate, daysBetween } from '@/lib/calendar';
import { importProjects } from '@/lib/io';
import dayjs from 'dayjs';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

// 配置常量 - 默认时间范围
const DEFAULT_TIMELINE_START = '2025-07-01';
const DEFAULT_TIMELINE_END = '2027-03-31';
const ROW_HEIGHT = 48;  // 稍微增加行高
const NAME_COLUMN_WIDTH = 420;  // 放大25%: 320 * 1.25 = 400

// 年份颜色配置
const YEAR_COLORS: Record<number, { bg: string; text: string; border: string }> = {
  2025: { bg: 'linear-gradient(135deg, #1890ff 0%, #40a9ff 100%)', text: '#fff', border: '#096dd9' },
  2026: { bg: 'linear-gradient(135deg, #52c41a 0%, #73d13d 100%)', text: '#fff', border: '#389e0d' },
  2027: { bg: 'linear-gradient(135deg, #722ed1 0%, #9254de 100%)', text: '#fff', border: '#531dab' },
};

// 视图模式 - 扩展为5种
type ViewMode = 'day' | 'week' | 'month' | 'quarter' | 'year';

export default function GanttPage() {
  const { projects, staff, setProjects, setLastImportResult, isEditMode, upsertProject, deleteProject, config } = useAppStore();

  // 注入自定义滚动条样式
  useEffect(() => {
    const styleId = 'gantt-custom-scrollbar';
    if (!document.getElementById(styleId)) {
      const styleEl = document.createElement('style');
      styleEl.id = styleId;
      styleEl.textContent = `
        /* 横向滚动条 - 增强可见度 */
        .gantt-scroll-container::-webkit-scrollbar {
          height: 14px !important;
        }

        .gantt-scroll-container::-webkit-scrollbar-track {
          background: #e8e8e8 !important;
          border-radius: 7px !important;
          margin: 0 4px !important;
          border: 1px solid #d9d9d9 !important;
        }

        .gantt-scroll-container::-webkit-scrollbar-thumb {
          background: linear-gradient(180deg, #bfbfbf 0%, #a0a0a0 100%) !important;
          border-radius: 7px !important;
          border: 2px solid #e8e8e8 !important;
          min-width: 80px !important;
          transition: all 0.2s ease !important;
          box-shadow: 0 2px 4px rgba(0,0,0,0.15) !important;
        }

        .gantt-scroll-container::-webkit-scrollbar-thumb:hover {
          background: linear-gradient(180deg, #8c8c8c 0%, #737373 100%) !important;
          transform: scaleY(1.1) !important;
          box-shadow: 0 3px 6px rgba(0,0,0,0.2) !important;
        }

        .gantt-scroll-container::-webkit-scrollbar-thumb:active {
          background: linear-gradient(180deg, #595959 0%, #404040 100%) !important;
          transform: scaleY(1.15) !important;
        }

        .gantt-scroll-container::-webkit-scrollbar-button {
          display: none !important;
        }

        .gantt-scroll-container::-webkit-scrollbar-corner {
          background: #e8e8e8 !important;
        }

        /* Firefox 支持 */
        .gantt-scroll-container {
          scrollbar-width: thick !important;
          scrollbar-color: #a0a0a0 #e8e8e8 !important;
        }

        /* 纵向滚动条样式 */
        .gantt-scroll-container::-webkit-scrollbar {
          width: 14px !important;
        }
      `;
      document.head.appendChild(styleEl);
    }
    return () => {
      const el = document.getElementById(styleId);
      if (el) el.remove();
    };
  }, []);
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);

  // 长周期项目展开/折叠状态
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(new Set());

  // 切换项目展开/折叠状态
  const toggleProjectExpand = (projectId: string) => {
    setExpandedProjects(prev => {
      const newSet = new Set(prev);
      if (newSet.has(projectId)) {
        newSet.delete(projectId);
        message.info('已折叠项目详情');
      } else {
        newSet.add(projectId);
        message.success('已展开项目详情');
      }
      return newSet;
    });
  };

  // 展开所有长周期项目
  const expandAllLongProjects = () => {
    const longProjects = projects.filter(p => {
      const duration = daysBetween(p.planStart, p.planEnd) + 1;
      return duration > 90; // 超过90天视为长周期项目
    });
    setExpandedProjects(new Set(longProjects.map(p => p.id)));
    if (longProjects.length > 0) {
      message.success(`已展开 ${longProjects.length} 个长周期项目`);
    } else {
      message.info('暂无长周期项目');
    }
  };

  // 折叠所有项目
  const collapseAllProjects = () => {
    setExpandedProjects(new Set());
    message.info('已折叠所有项目');
  };

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [form] = Form.useForm();

  // 全局时间范围状态
  const [customRange, setCustomRange] = useState<[string, string] | null>(null);
  const [isRangeLocked, setIsRangeLocked] = useState(false);

  // 计算实际使用的时间范围
  const timelineConfig = useMemo(() => {
    if (isRangeLocked && customRange) {
      return { start: customRange[0], end: customRange[1] };
    }
    return { start: DEFAULT_TIMELINE_START, end: DEFAULT_TIMELINE_END };
  }, [customRange, isRangeLocked]);

  const TIMELINE_START = timelineConfig.start;
  const TIMELINE_END = timelineConfig.end;

  const scrollRef = useRef<HTMLDivElement>(null);

  // 鼠标拖拽平移状态
  const [isDragging, setIsDragging] = useState(false);
  const [dragStartX, setDragStartX] = useState(0);
  const [dragStartScrollLeft, setDragStartScrollLeft] = useState(0);
  const [isHoveringScrollbar, setIsHoveringScrollbar] = useState(false);

  const PROJECT_COLORS = ['#1890ff', '#52c41a', '#faad14', '#f5222d', '#722ed1', '#13c2c2', '#eb2f96', '#fa8c16', '#a0d911', '#2f54eb'];

  // 按板块分组
  const animationProjects = useMemo(() => projects.filter(p => p.boardScope === 'animation' || p.boardScope === 'cross'), [projects]);
  const tourismProjects = useMemo(() => projects.filter(p => p.boardScope === 'tourism'), [projects]);

  // 计算时间轴
  const totalDays = useMemo(() => daysBetween(TIMELINE_START, TIMELINE_END) + 1, [TIMELINE_START, TIMELINE_END]);
  const today = formatDate(new Date());

  // 生成时间轴标签 - 扩展支持日/周视图
  const timeLabels = useMemo(() => {
    const labels: Array<{
      date: string; year: number; month: number; day: number;
      label: string; width: number; isMonthStart: boolean; isWeekStart: boolean;
    }> = [];

    const start = dayjs(TIMELINE_START);
    const end = dayjs(TIMELINE_END);

    let current = start;
    while (current.isBefore(end) || current.isSame(end, 'day')) {
      const dateStr = current.format('YYYY-MM-DD');
      const year = current.year();
      const month = current.month() + 1;
      const day = current.date();
      const dayOfWeek = current.day();

      let width = 1;
      let label = '';
      let isMonthStart = day === 1;
      let isWeekStart = dayOfWeek === 1; // 周一

      if (viewMode === 'day') {
        // 日视图：每天显示，支持节假日高亮
        width = 20; // 每天20px宽
        label = `${day}`;
        if (day === 1 || dayOfWeek === 1) {
          label = `${month}月${day}日`;
          if (dayOfWeek === 1) isWeekStart = true;
        }
      } else if (viewMode === 'week') {
        // 周视图：显示周数
        width = 8;
        if (dayOfWeek === 1) { // 周一
          label = `W${current.week()}`;
          isWeekStart = true;
        }
        if (day === 1) {
          label = `${month}月`;
        }
      } else if (viewMode === 'month') {
        width = 4;
        label = `${day}`;
        if (day === 1) {
          label = `${month}月`;
          width = 48;
        }
      } else if (viewMode === 'quarter') {
        width = 1.5;
        if (day === 1) {
          label = `${month}月`;
          width = 20;
        }
      } else {
        width = 0.5;
        if (day === 1) {
          label = `${month}月`;
          width = 8;
        }
      }

      labels.push({ date: dateStr, year, month, day, label, width, isMonthStart, isWeekStart });
      current = current.add(1, 'day');
    }
    return labels;
  }, [TIMELINE_START, TIMELINE_END, viewMode]);

  // 年份标签
  const yearLabels = useMemo(() => {
    const labels: Array<{ year: number; startPos: number; width: number }> = [];
    let currentYear = -1;
    let yearStartPos = 0;
    let lastPos = 0;

    timeLabels.forEach((item, idx) => {
      if (item.year !== currentYear) {
        if (currentYear !== -1) {
          labels.push({
            year: currentYear,
            startPos: yearStartPos,
            width: lastPos - yearStartPos + 1
          });
        }
        currentYear = item.year;
        yearStartPos = idx;
      }
      lastPos = idx;
    });

    if (currentYear !== -1) {
      labels.push({
        year: currentYear,
        startPos: yearStartPos,
        width: lastPos - yearStartPos + 1
      });
    }

    return labels;
  }, [timeLabels]);

  // 月份标签
  const monthLabels = useMemo(() => {
    const labels: Array<{ month: number; year: number; startPos: number; width: number; label: string }> = [];
    let lastMonth = -1;
    let lastYear = -1;
    let monthStartPos = 0;

    timeLabels.forEach((item, idx) => {
      if (item.month !== lastMonth || item.year !== lastYear) {
        if (lastMonth !== -1) {
          labels.push({
            month: lastMonth,
            year: lastYear,
            startPos: monthStartPos,
            width: idx - monthStartPos,
            label: `${lastYear}年${lastMonth}月`
          });
        }
        lastMonth = item.month;
        lastYear = item.year;
        monthStartPos = idx;
      }
    });

    labels.push({
      month: lastMonth,
      year: lastYear,
      startPos: monthStartPos,
      width: timeLabels.length - monthStartPos,
      label: `${lastYear}年${lastMonth}月`
    });

    return labels;
  }, [timeLabels]);

  // 周标签（仅周视图显示）
  const weekLabels = useMemo(() => {
    if (viewMode !== 'week') return [];
    const labels: Array<{ week: number; startPos: number; width: number }> = [];
    let lastWeek = -1;
    let weekStartPos = 0;

    timeLabels.forEach((item, idx) => {
      const week = dayjs(item.date).week();
      if (item.isWeekStart) {
        if (lastWeek !== -1) {
          labels.push({ week: lastWeek, startPos: weekStartPos, width: idx - weekStartPos });
        }
        lastWeek = week;
        weekStartPos = idx;
      }
    });

    labels.push({ week: lastWeek, startPos: weekStartPos, width: timeLabels.length - weekStartPos });
    return labels;
  }, [timeLabels, viewMode]);

  // 今日位置
  const todayPosition = useMemo(() => {
    if (today < TIMELINE_START || today > TIMELINE_END) return -1;
    let pos = 0;
    for (let i = 0; i < timeLabels.length; i++) {
      if (timeLabels[i].date === today) return pos;
      pos += timeLabels[i].width;
    }
    return -1;
  }, [timeLabels, today, TIMELINE_START, TIMELINE_END]);

  // 计算项目甘特条（含进度）
  const calcProjectBar = (p: Project) => {
    const startDate = new Date(p.planStart < TIMELINE_START ? TIMELINE_START : p.planStart);
    const endDate = new Date(p.planEnd > TIMELINE_END ? TIMELINE_END : p.planEnd);

    let leftPos = 0;
    for (const item of timeLabels) {
      if (item.date === formatDate(startDate)) break;
      leftPos += item.width;
    }

    let width = 0;
    let current = new Date(startDate);
    while (current <= endDate) {
      const dateStr = formatDate(current);
      const item = timeLabels.find(t => t.date === dateStr);
      if (item) width += item.width;
      current.setDate(current.getDate() + 1);
    }

    // 计算进度条宽度
    const totalDays = daysBetween(p.planStart, p.planEnd) + 1;
    const daysElapsed = Math.floor(totalDays * p.progressPct / 100);
    const progressWidth = (daysElapsed / totalDays) * Math.max(width, 60);

    return { leftPos, width: Math.max(width, 60), progressWidth, totalDays };
  };

  // 时间范围选择处理
  const handleRangeChange = (dates: any, dateStrings: [string, string]) => {
    if (dates && dateStrings[0] && dateStrings[1]) {
      setCustomRange([dateStrings[0], dateStrings[1]]);
    }
  };

  // 锁定/解锁时间范围
  const toggleLock = () => {
    if (!isRangeLocked && customRange) {
      setIsRangeLocked(true);
      message.success(`时间范围已锁定为 ${customRange[0]} ~ ${customRange[1]}`);
    } else {
      setIsRangeLocked(false);
      message.info('时间范围已解锁，恢复为默认范围');
    }
  };

  // 快捷跳转功能 - 计算当前季度/半年信息
  const getCurrentQuarterAndHalf = () => {
    const now = dayjs();
    const currentYear = now.year();
    const currentMonth = now.month() + 1; // 1-12

    // 计算当前季度 (1-4)
    const currentQuarter = Math.ceil(currentMonth / 3);

    // 计算当前半年 (1=上半年, 2=下半年)
    const currentHalf = currentMonth <= 6 ? 1 : 2;

    return { currentYear, currentQuarter, currentHalf };
  };

  // 快捷跳转处理函数
  const handleQuickJump = (type: 'prev-quarter' | 'next-quarter' | 'prev-half' | 'next-half' | 'this-quarter' | 'this-half' | 'this-year' | 'prev-year' | 'next-year') => {
    const { currentYear, currentQuarter, currentHalf } = getCurrentQuarterAndHalf();
    let newStart = '';
    let newEnd = '';
    let jumpMsg = '';

    switch (type) {
      case 'prev-quarter': {
        // 上季度
        const targetQuarter = currentQuarter === 1 ? 4 : currentQuarter - 1;
        const targetYear = currentQuarter === 1 ? currentYear - 1 : currentYear;
        const startMonth = (targetQuarter - 1) * 3 + 1;
        const endMonth = targetQuarter * 3;
        newStart = `${targetYear}-${String(startMonth).padStart(2, '0')}-01`;
        const lastDay = dayjs(`${targetYear}-${String(endMonth).padStart(2, '0')}-01`).endOf('month').date();
        newEnd = `${targetYear}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        jumpMsg = `${targetYear}年第${targetQuarter}季度`;
        break;
      }
      case 'next-quarter': {
        // 下季度
        const targetQuarter = currentQuarter === 4 ? 1 : currentQuarter + 1;
        const targetYear = currentQuarter === 4 ? currentYear + 1 : currentYear;
        const startMonth = (targetQuarter - 1) * 3 + 1;
        const endMonth = targetQuarter * 3;
        newStart = `${targetYear}-${String(startMonth).padStart(2, '0')}-01`;
        const lastDay = dayjs(`${targetYear}-${String(endMonth).padStart(2, '0')}-01`).endOf('month').date();
        newEnd = `${targetYear}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        jumpMsg = `${targetYear}年第${targetQuarter}季度`;
        break;
      }
      case 'this-quarter': {
        // 本季度
        const startMonth = (currentQuarter - 1) * 3 + 1;
        const endMonth = currentQuarter * 3;
        newStart = `${currentYear}-${String(startMonth).padStart(2, '0')}-01`;
        const lastDay = dayjs(`${currentYear}-${String(endMonth).padStart(2, '0')}-01`).endOf('month').date();
        newEnd = `${currentYear}-${String(endMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        jumpMsg = `${currentYear}年第${currentQuarter}季度`;
        break;
      }
      case 'prev-half': {
        // 上半年/下半年跳转
        const targetHalf = currentHalf === 1 ? 2 : 1;
        const targetYear = currentHalf === 1 ? currentYear - 1 : currentYear;
        if (targetHalf === 1) {
          newStart = `${targetYear}-01-01`;
          newEnd = `${targetYear}-06-30`;
        } else {
          newStart = `${targetYear}-07-01`;
          newEnd = `${targetYear}-12-31`;
        }
        jumpMsg = `${targetYear}${targetHalf === 1 ? '年上' : '年下'}半年`;
        break;
      }
      case 'next-half': {
        // 下半年/上半年跳转
        const targetHalf = currentHalf === 1 ? 2 : 1;
        const targetYear = currentHalf === 1 ? currentYear : currentYear + 1;
        if (targetHalf === 1) {
          newStart = `${targetYear}-01-01`;
          newEnd = `${targetYear}-06-30`;
        } else {
          newStart = `${targetYear}-07-01`;
          newEnd = `${targetYear}-12-31`;
        }
        jumpMsg = `${targetYear}${targetHalf === 1 ? '年上' : '年下'}半年`;
        break;
      }
      case 'this-half': {
        // 本半年
        if (currentHalf === 1) {
          newStart = `${currentYear}-01-01`;
          newEnd = `${currentYear}-06-30`;
        } else {
          newStart = `${currentYear}-07-01`;
          newEnd = `${currentYear}-12-31`;
        }
        jumpMsg = `${currentYear}${currentHalf === 1 ? '年上' : '年下'}半年`;
        break;
      }
      case 'this-year': {
        // 今年全年
        newStart = `${currentYear}-01-01`;
        newEnd = `${currentYear}-12-31`;
        jumpMsg = `${currentYear}年`;
        break;
      }
      case 'prev-year': {
        // 去年
        const targetYear = currentYear - 1;
        newStart = `${targetYear}-01-01`;
        newEnd = `${targetYear}-12-31`;
        jumpMsg = `${targetYear}年`;
        break;
      }
      case 'next-year': {
        // 明年
        const targetYear = currentYear + 1;
        newStart = `${targetYear}-01-01`;
        newEnd = `${targetYear}-12-31`;
        jumpMsg = `${targetYear}年`;
        break;
      }
      default:
        return;
    }

    // 检查跳转范围是否在甘特图可用范围内
    if (newStart < TIMELINE_START || newEnd > TIMELINE_END) {
      message.warning(`跳转范围超出甘特图时间范围 (${TIMELINE_START} ~ ${TIMELINE_END})，请先扩大时间范围`);
      return;
    }

    setCustomRange([newStart, newEnd]);
    setIsRangeLocked(true);
    message.success(`已跳转到 ${jumpMsg} (${newStart} ~ ${newEnd})`);

    // 滚动到目标范围
    setTimeout(() => {
      if (scrollRef.current) {
        // 找到目标范围的第一个月
        const startIdx = timeLabels.findIndex(t => t.date >= newStart);
        if (startIdx >= 0) {
          const scrollPosition = timeLabels.slice(0, startIdx).reduce((s, t) => s + t.width, 0);
          scrollRef.current.scrollLeft = Math.max(0, scrollPosition - 100);
        }
      }
    }, 100);
  };

  // 导入处理
  const handleImport: UploadProps['customRequest'] = async (options) => {
    const { file, onSuccess, onError } = options;
    try {
      const result = await importProjects(file as File, staff);
      if (result.success > 0) {
        setProjects(result.data);
        setLastImportResult({ success: result.success, warnings: result.warnings, errors: result.errors });
        message.success(`成功导入 ${result.success} 个项目`);
      }
      onSuccess?.(result);
    } catch (error) {
      message.error('导入失败');
      onError?.(error as Error);
    }
  };

  // 点击项目
  const handleProjectClick = (project: Project) => {
    setSelectedProject(project);
    setDrawerOpen(true);
  };

  // 打开详情Modal
  const handleOpenDetailModal = (project: Project, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedProject(project);
    setDetailModalOpen(true);
  };

  // 编辑项目
  const handleEditProject = (project: Project) => {
    setEditingProject(project);
    form.setFieldsValue({ ...project, dateRange: [dayjs(project.planStart), dayjs(project.planEnd)] });
    setEditModalOpen(true);
    setDrawerOpen(false);
  };

  // 新建项目
  const handleNewProject = (boardScope: 'animation' | 'tourism' | 'cross' = 'animation') => {
    setEditingProject(null as any);
    form.resetFields();
    form.setFieldsValue({ boardScope, type: 'feature', confirmStatus: 'pending', execStatus: 'not_started', priority: 2, progressPct: 0, mgmtWeight: 1.0 });
    setEditModalOpen(true);
  };

  // 保存项目
  const handleSaveProject = () => {
    form.validateFields().then(values => {
      const projectData: Project = {
        ...editingProject,
        id: editingProject?.id || `PRJ-${Date.now()}`,
        ...values,
        planStart: values.dateRange[0].format('YYYY-MM-DD'),
        planEnd: values.dateRange[1].format('YYYY-MM-DD'),
        colorTag: editingProject?.colorTag || PROJECT_COLORS[projects.length % PROJECT_COLORS.length],
      };
      upsertProject(projectData);
      message.success('项目已保存');
      setEditModalOpen(false);
    });
  };

  // 删除项目
  const handleDeleteProject = (id: string) => {
    deleteProject(id);
    message.success('项目已删除');
    setDrawerOpen(false);
  };

  // 滚动同步 - 由于现在使用单一滚动容器，这个函数主要用于鼠标拖拽同步
  // 表头已经集成在滚动容器内，所以自动同步
  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    // 在这里可以添加额外的滚动同步逻辑（如有需要）
  }, []);

  // 鼠标拖拽平移开始
  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    // 只在甘特条区域（不在项目名称列）响应拖拽
    if ((e.target as HTMLElement).closest('[data-name-column]')) return;

    // 左键才响应
    if (e.button !== 0) return;

    setIsDragging(true);
    setDragStartX(e.clientX);
    setDragStartScrollLeft(scrollRef.current?.scrollLeft || 0);
    e.preventDefault();
  }, []);

  // 鼠标拖拽移动
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging || !scrollRef.current) return;

    const deltaX = dragStartX - e.clientX;
    const newScrollLeft = dragStartScrollLeft + deltaX;

    scrollRef.current.scrollLeft = newScrollLeft;
  }, [isDragging, dragStartX, dragStartScrollLeft]);

  // 鼠标拖拽结束
  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  // 鼠标离开
  const handleMouseLeave = useCallback(() => {
    setIsDragging(false);
  }, []);

  // 监听全局鼠标事件
  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDragging, handleMouseUp]);

  // 获取项目详情内容
  const renderProjectDetail = () => {
    if (!selectedProject) return null;
    const pm = staff.find(s => s.id === selectedProject.pmId);
    const memberCount = selectedProject.memberIds?.length || 0;
    const projectAssignments = useAppStore.getState().assignments.filter(a => a.projectId === selectedProject.id);

    return (
      <div>
        <div style={{ marginBottom: 16 }}>
          <Tag color={selectedProject.colorTag || '#1890ff'} style={{ fontSize: 16, padding: '4px 16px' }}>
            {selectedProject.name}
          </Tag>
          <Tag color={selectedProject.confirmStatus === 'confirmed' ? 'success' : 'warning'} style={{ marginLeft: 8 }}>
            {selectedProject.confirmStatus === 'confirmed' ? '已确认' : '待确认'}
          </Tag>
        </div>

        <Descriptions column={1} bordered size="small">
          <Descriptions.Item label="项目编号">{selectedProject.id}</Descriptions.Item>
          <Descriptions.Item label="项目类型">
            <Tag>{selectedProject.type === 'feature' ? '正片' : selectedProject.type === 'pv' ? '预告片' : selectedProject.type === 'tourism' ? '文旅' : selectedProject.type === 'ad' ? '广告' : '其他'}</Tag>
          </Descriptions.Item>
          <Descriptions.Item label="板块归属">
            <Tag color={selectedProject.boardScope === 'animation' ? 'blue' : 'orange'}>
              {selectedProject.boardScope === 'animation' ? '动画影视板' : selectedProject.boardScope === 'tourism' ? '数字文旅板' : '跨板块'}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="执行状态">
            <Tag color={selectedProject.execStatus === 'in_progress' ? 'blue' : selectedProject.execStatus === 'completed' ? 'green' : selectedProject.execStatus === 'delayed' ? 'red' : 'default'}>
              {selectedProject.execStatus === 'in_progress' ? '进行中' : selectedProject.execStatus === 'completed' ? '已完成' : selectedProject.execStatus === 'delayed' ? '已延期' : '未启动'}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="负责人">{pm?.name || '-'}</Descriptions.Item>
          <Descriptions.Item label="参与人员">{memberCount > 0 ? `${memberCount}人` : '-'}</Descriptions.Item>
          <Descriptions.Item label="已分配任务">{projectAssignments.length > 0 ? `${projectAssignments.length}项` : '-'}</Descriptions.Item>
          <Descriptions.Item label="计划时间">
            <Space>
              {selectedProject.planStart}
              <span>~</span>
              {selectedProject.planEnd}
            </Space>
          </Descriptions.Item>
          <Descriptions.Item label="项目工期">
            {daysBetween(selectedProject.planStart, selectedProject.planEnd) + 1}天
          </Descriptions.Item>
          <Descriptions.Item label="完成进度">
            <Progress percent={selectedProject.progressPct} size="small" status={selectedProject.progressPct === 100 ? 'success' : undefined} />
          </Descriptions.Item>
          <Descriptions.Item label="优先级">
            <Tag color={selectedProject.priority === 1 ? 'red' : selectedProject.priority === 2 ? 'orange' : 'blue'}>
              {selectedProject.priority === 1 ? 'P1 - 最高' : selectedProject.priority === 2 ? 'P2 - 高' : 'P3 - 中'}
            </Tag>
          </Descriptions.Item>
          <Descriptions.Item label="合同编号">{selectedProject.contractNo || '-'}</Descriptions.Item>
          <Descriptions.Item label="管理权重">{selectedProject.mgmtWeight}</Descriptions.Item>
          <Descriptions.Item label="创建时间">{selectedProject.createdAt || '-'}</Descriptions.Item>
          <Descriptions.Item label="更新时间">{selectedProject.updatedAt || '-'}</Descriptions.Item>
          <Descriptions.Item label="备注">{selectedProject.note || '-'}</Descriptions.Item>
        </Descriptions>

        {projectAssignments.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <Text strong>参与人员详情</Text>
            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {projectAssignments.map(a => {
                const member = staff.find(s => s.id === a.staffId);
                return (
                  <Tag key={a.id} color="blue">
                    {member?.name || a.staffId} - {a.workRole}
                  </Tag>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  };

  // 渲染项目行
  const renderProjectRow = (project: Project, isPending: boolean) => {
    const pm = staff.find(s => s.id === project.pmId);
    const bar = calcProjectBar(project);

    return (
      <div key={project.id} style={{
        display: 'flex', height: ROW_HEIGHT, borderBottom: '1px solid #f0f0f0',
        background: isPending ? '#fffbf0' : '#fff', opacity: isPending ? 0.8 : 1,
      }}
        onMouseEnter={e => !isPending && (e.currentTarget.style.background = '#f5f5f5')}
        onMouseLeave={e => !isPending && (e.currentTarget.style.background = isPending ? '#fffbf0' : '#fff')}
      >
        {/* 项目信息列 */}
        <div style={{ width: NAME_COLUMN_WIDTH, flexShrink: 0, padding: '6px 12px', borderRight: '1px solid #e8e8e8', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 2 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ width: 10, height: 10, borderRadius: 2, background: project.colorTag || '#1890ff', flexShrink: 0 }} />
            <Text strong={!isPending} style={{ fontSize: 13, color: '#1890ff', cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => handleProjectClick(project)}>
              {project.name}
            </Text>
            {isPending && <Tag color="warning" style={{ margin: 0, fontSize: 10 }}>待确认</Tag>}
          </div>
          <div style={{ display: 'flex', gap: 12, fontSize: 11, color: '#999', paddingLeft: 18 }}>
            <Tag style={{ fontSize: 10, padding: '0 4px', margin: 0 }}>{project.type === 'feature' ? '正片' : project.type === 'pv' ? '预告' : project.type === 'tourism' ? '文旅' : project.type === 'ad' ? '广告' : '其他'}</Tag>
            <span style={{ color: project.execStatus === 'in_progress' ? '#1890ff' : project.execStatus === 'delayed' ? '#f5222d' : '#999' }}>
              {project.execStatus === 'in_progress' ? '进行中' : project.execStatus === 'completed' ? '已完成' : project.execStatus === 'delayed' ? '已延期' : '未启动'}
            </span>
            <span>进度: {project.progressPct}%</span>
            <span>负责人: {pm?.name || '-'}</span>
          </div>
        </div>

        {/* 甘特条区域 */}
        <div style={{ flex: 1, position: 'relative', minWidth: timeLabels.reduce((s, t) => s + t.width, 0) }}>
          {/* 今日线 - 优化样式 */}
          {todayPosition >= 0 && (
            <div style={{ position: 'absolute', left: todayPosition, top: 0, bottom: 0, width: 2, zIndex: 10 }}>
              <div style={{
                position: 'absolute', top: 0, left: -4, width: 10, height: 10,
                borderRadius: '50%', background: '#f5222d',
                boxShadow: '0 0 8px rgba(245,34,45,0.5)',
              }} />
              <div style={{
                position: 'absolute', top: 0, bottom: 0, left: 0, width: 2,
                background: 'linear-gradient(180deg, #f5222d 0%, rgba(245,34,45,0.3) 100%)',
              }} />
              <div style={{
                position: 'absolute', bottom: 0, left: -12, padding: '2px 6px',
                background: '#f5222d', color: '#fff', fontSize: 10, borderRadius: 4,
                whiteSpace: 'nowrap',
              }}>
                今日
              </div>
            </div>
          )}

          {/* 项目甘特条 - 带进度可视化 */}
          <Tooltip
            title={
              <div>
                <div style={{ fontWeight: 600, marginBottom: 8 }}>{project.name}</div>
                <div>时间: {project.planStart} ~ {project.planEnd}</div>
                <div>进度: {project.progressPct}%</div>
                <div>状态: {project.execStatus === 'in_progress' ? '进行中' : project.execStatus === 'completed' ? '已完成' : project.execStatus === 'delayed' ? '已延期' : '未启动'}</div>
                <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.3)' }}>
                  <a onClick={(e) => handleOpenDetailModal(project, e)} style={{ color: '#1890ff' }}>
                    <LinkOutlined /> 点击查看完整详情
                  </a>
                </div>
              </div>
            }
          >
            <div onClick={() => handleProjectClick(project)} style={{
              position: 'absolute', left: bar.leftPos, width: bar.width, height: 28, top: (ROW_HEIGHT - 28) / 2,
              borderRadius: 14, cursor: 'pointer', overflow: 'hidden', whiteSpace: 'nowrap',
              boxShadow: '0 2px 6px rgba(0,0,0,0.15)', transition: 'all 0.2s',
            }}
              onMouseEnter={e => { e.currentTarget.style.transform = 'scaleY(1.1)'; e.currentTarget.style.boxShadow = '0 4px 10px rgba(0,0,0,0.25)'; }}
              onMouseLeave={e => { e.currentTarget.style.transform = 'scaleY(1)'; e.currentTarget.style.boxShadow = '0 2px 6px rgba(0,0,0,0.15)'; }}
            >
              {/* 未完成部分 - 浅色 */}
              <div style={{
                position: 'absolute', left: 0, top: 0, bottom: 0, width: '100%',
                background: `linear-gradient(135deg, ${project.colorTag || '#1890ff'}33 0%, ${project.colorTag || '#1890ff'}22 100%)`,
              }} />
              {/* 已完成部分 - 深色 */}
              <div style={{
                position: 'absolute', left: 0, top: 0, bottom: 0,
                width: `${bar.progressWidth}px`,
                background: `linear-gradient(135deg, ${project.colorTag || '#1890ff'} 0%, ${project.colorTag || '#1890ff'}cc 100%)`,
              }} />
              {/* 内容 */}
              <div style={{
                position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
                display: 'flex', alignItems: 'center', padding: '0 12px',
                color: '#fff', fontSize: 12, fontWeight: 500,
                textShadow: '0 1px 2px rgba(0,0,0,0.3)',
              }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>{project.name}</span>
                <span style={{ marginLeft: 8, flexShrink: 0, fontWeight: 600 }}>{project.progressPct}%</span>
              </div>
            </div>
          </Tooltip>

          {/* 里程碑标记（项目终点） */}
          <div style={{
            position: 'absolute',
            left: bar.leftPos + bar.width - 8,
            top: (ROW_HEIGHT - 16) / 2,
            width: 16, height: 16,
            transform: 'rotate(45deg)',
            background: project.progressPct === 100 ? '#52c41a' : '#faad14',
            border: '2px solid #fff',
            boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
            zIndex: 5,
          }} />
        </div>
      </div>
    );
  };

  // 渲染板块甘特图
  const renderBoardSection = (title: string, projectList: Project[], boardColor: string, boardType: 'animation' | 'tourism' | 'cross') => {
    const confirmed = projectList.filter(p => p.confirmStatus === 'confirmed');
    const pending = projectList.filter(p => p.confirmStatus === 'pending');

    // 计算年份层的总宽度
    const totalWidth = timeLabels.reduce((s, t) => s + t.width, 0);

    return (
      <Card
        key={title}
        title={
          <Space>
            <div style={{ width: 12, height: 12, borderRadius: 2, background: boardColor }} />
            <span>{title}</span>
            <Tag color="success">{confirmed.length}个已确认</Tag>
            {pending.length > 0 && <Tag color="warning">{pending.length}个待确认</Tag>}
          </Space>
        }
        extra={
          <Space>
            <Select value={viewMode} onChange={setViewMode} style={{ width: 100 }}
              options={[
                { value: 'day', label: '日' },
                { value: 'week', label: '周' },
                { value: 'month', label: '月度' },
                { value: 'quarter', label: '季度' },
                { value: 'year', label: '年度' },
              ]} />
            {isEditMode && (
              <Button type="primary" size="small" icon={<PlusOutlined />} style={{ background: boardColor, borderColor: boardColor }} onClick={() => handleNewProject(boardType)}>
                新建项目
              </Button>
            )}
          </Space>
        }
        style={{ marginBottom: 16 }}
        bodyStyle={{ padding: 0, overflow: 'hidden' }}
      >
        {/* 整体滚动容器 - 单一滚动区域，表头和内容同步横向滚动 */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          className="gantt-scroll-container"
          style={{
            overflowX: 'auto',
            overflowY: 'auto',
            maxHeight: 400,
            cursor: isDragging ? 'grabbing' : 'grab',
            userSelect: isDragging ? 'none' : 'auto',
          }}
        >
          {/* 表头行 - 与内容行结构一致，横向同步滚动 */}
          <div style={{ display: 'flex', background: 'linear-gradient(180deg, #fafafa 0%, #f0f0f0 100%)', borderBottom: '2px solid #1890ff', position: 'sticky', top: 0, zIndex: 20 }}>
            {/* 表头左固定列 - 放大版本 */}
            <div style={{
              width: NAME_COLUMN_WIDTH,
              flexShrink: 0,
              borderRight: '2px solid #1890ff',
              background: 'linear-gradient(180deg, #e6f7ff 0%, #bae0ff 100%)',
              zIndex: 21,
              position: 'sticky',
              left: 0,
            }}>
              {/* 第一行：序号 + 项目名称 */}
              <div style={{ height: 32, display: 'flex', alignItems: 'center', paddingLeft: 12, paddingRight: 8, fontWeight: 600, fontSize: 12, borderBottom: '1px solid #91d5ff' }}>
                <div style={{ width: 32, textAlign: 'center', color: '#666' }}>序号</div>
                <ProjectOutlined style={{ marginRight: 6, color: boardColor }} />
                <span style={{ flex: 1 }}>项目名称</span>
                <div style={{ width: 50, textAlign: 'center', fontSize: 10, color: '#999' }}>类型</div>
              </div>
              {/* 第二行：状态 + 进度 + 负责人 */}
              <div style={{ height: 28, display: 'flex', alignItems: 'center', paddingLeft: 12, paddingRight: 8, fontSize: 10, borderBottom: '1px solid #e8e8e8', color: '#666' }}>
                <div style={{ width: 32, textAlign: 'center', fontWeight: 500 }}>状态</div>
                <div style={{ flex: 1, display: 'flex', gap: 8 }}>
                  <span>进度</span>
                  <span>负责人</span>
                </div>
                <div style={{ width: 50, textAlign: 'center' }}>工期</div>
              </div>
              {/* 第三行：周/日视图时显示时间细分 */}
              {(viewMode === 'week' || viewMode === 'day') && (
                <div style={{ height: 22, display: 'flex', alignItems: 'center', paddingLeft: 12, fontSize: 9, color: '#999', background: '#f5f5f5' }}>
                  <div style={{ width: 32 }} />
                  <span>时间细分（周末/节假日高亮）</span>
                </div>
              )}
            </div>

            {/* 表头右滚动区域 */}
            <div style={{ flex: 1, position: 'relative' }}>
              {/* 年份层 - 层叠形式，不同年份不同颜色 */}
              <div style={{ display: 'flex', height: 32, width: totalWidth, position: 'relative', borderBottom: '1px solid #e8e8e8' }}>
                {yearLabels.map((y) => {
                  const colors = YEAR_COLORS[y.year] || { bg: 'linear-gradient(135deg, #8c8c8c 0%, #a6a6a6 100%)', text: '#fff', border: '#595959' };
                  return (
                    <div key={y.year} style={{
                      position: 'absolute',
                      left: timeLabels.slice(0, y.startPos).reduce((s, t) => s + t.width, 0),
                      width: timeLabels.slice(y.startPos, y.startPos + y.width).reduce((s, t) => s + t.width, 0),
                      height: 32,
                      background: colors.bg,
                      color: colors.text,
                      borderLeft: `2px solid ${colors.border}`,
                      borderRight: `2px solid ${colors.border}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: 'grab',
                      boxShadow: 'inset 0 -2px 4px rgba(0,0,0,0.1), 0 2px 4px rgba(0,0,0,0.1)',
                      userSelect: 'none',
                    }}>
                      <CalendarOutlined style={{ marginRight: 6 }} />
                      {y.year}年
                    </div>
                  );
                })}
              </div>

              {/* 月份层 */}
              <div style={{ display: 'flex', height: 24, width: totalWidth, position: 'relative', borderBottom: '1px solid #e8e8e8' }}>
                {monthLabels.map((m, idx) => {
                  const startPos = timeLabels.slice(0, m.startPos).reduce((s, t) => s + t.width, 0);
                  const width = timeLabels.slice(m.startPos, m.startPos + m.width).reduce((s, t) => s + t.width, 0);
                  const isCurrentMonth = m.month === new Date().getMonth() + 1 && m.year === new Date().getFullYear();

                  return (
                    <div key={`${m.year}-${m.month}`} style={{
                      position: 'absolute',
                      left: startPos,
                      width: width,
                      height: 24,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                      fontWeight: isCurrentMonth ? 600 : 400,
                      color: isCurrentMonth ? '#1890ff' : '#333',
                      borderLeft: '1px solid #f0f0f0',
                      background: isCurrentMonth ? '#e6f7ff' : 'transparent',
                    }}>
                      {m.label}
                    </div>
                  );
                })}
              </div>

              {/* 周/日层（周视图时显示） */}
              {(viewMode === 'week' || viewMode === 'day') && (
                <div style={{ display: 'flex', height: 20, width: totalWidth, position: 'relative' }}>
                  {timeLabels.filter(t => t.label).map((item, idx) => {
                    const itemPos = timeLabels.slice(0, idx).reduce((s, t) => s + t.width, 0);
                    const isWeekend = dayjs(item.date).day() === 0 || dayjs(item.date).day() === 6;
                    const isHoliday = config.holidays.includes(item.date);
                    const isToday = item.date === today;

                    return (
                      <div key={item.date} style={{
                        position: 'absolute',
                        left: itemPos,
                        width: item.width,
                        height: 20,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: viewMode === 'day' ? 10 : 9,
                        color: isToday ? '#1890ff' : isWeekend ? '#999' : '#333',
                        borderLeft: '1px solid #f0f0f0',
                        background: isToday ? '#e6f7ff' : isWeekend ? '#f5f5f5' : isHoliday ? '#fff7e6' : 'transparent',
                        fontWeight: isToday ? 600 : 400,
                      }}>
                        <span>{item.label}</span>
                        {viewMode === 'day' && <span style={{ fontSize: 8, color: isWeekend ? '#bbb' : '#999' }}>{['日', '一', '二', '三', '四', '五', '六'][dayjs(item.date).day()]}</span>}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* 内容行 - 与表头行结构一致 */}
          <div style={{ display: 'flex' }}>
            {/* 内容行左固定列 - 放大版本 */}
            <div style={{
              width: NAME_COLUMN_WIDTH,
              flexShrink: 0,
              position: 'sticky',
              left: 0,
              background: '#fff',
              zIndex: 15,
            }}>
              {confirmed.map((p, index) => {
                const pm = staff.find(s => s.id === p.pmId);
                const duration = daysBetween(p.planStart, p.planEnd) + 1;
                const isLongProject = duration > 90;
                const isExpanded = expandedProjects.has(p.id);
                return (
                  <React.Fragment key={`name-${p.id}`}>
                    {/* 第一行：序号 + 展开按钮 + 项目名称 + 类型 */}
                    <div style={{
                      display: 'flex', height: 32, borderBottom: isExpanded ? 'none' : '1px solid #f0f0f0',
                      padding: '0 12px', alignItems: 'center', gap: 4,
                    }}>
                      {/* 序号 */}
                      <div style={{ width: 32, textAlign: 'center', color: '#999', fontSize: 11 }}>
                        {index + 1}
                      </div>
                      {/* 展开/折叠按钮 */}
                      {isLongProject ? (
                        <Tooltip title={isExpanded ? '折叠详情' : '展开详情（长周期项目）'}>
                          <Button
                            type="text"
                            size="small"
                            icon={isExpanded ? <CompressOutlined /> : <ExpandOutlined />}
                            onClick={(e) => { e.stopPropagation(); toggleProjectExpand(p.id); }}
                            style={{ padding: '0 2px', color: '#1890ff' }}
                          />
                        </Tooltip>
                      ) : (
                        <div style={{ width: 24 }} />
                      )}
                      <div style={{ width: 10, height: 10, borderRadius: 2, background: p.colorTag || '#1890ff', flexShrink: 0 }} />
                      <Text strong style={{ flex: 1, fontSize: 12, color: '#1890ff', cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => handleProjectClick(p)}>
                        {p.name}
                      </Text>
                      {/* 类型标签 */}
                      <Tag style={{ fontSize: 9, padding: '0 4px', margin: 0, background: p.type === 'feature' ? '#1890ff' : p.type === 'pv' ? '#52c41a' : p.type === 'tourism' ? '#fa8c16' : p.type === 'ad' ? '#eb2f96' : '#8c8c8c', color: '#fff', border: 'none' }}>
                        {p.type === 'feature' ? '正片' : p.type === 'pv' ? '预告' : p.type === 'tourism' ? '文旅' : p.type === 'ad' ? '广告' : '其他'}
                      </Tag>
                    </div>
                    {/* 第二行：状态 + 进度 + 负责人 + 工期 */}
                    <div style={{
                      display: 'flex', height: 28, borderBottom: '1px solid #f0f0f0',
                      padding: '0 12px', alignItems: 'center', fontSize: 10, color: '#666',
                    }}>
                      {/* 状态 */}
                      <div style={{ width: 32, textAlign: 'center' }}>
                        <Tag color={p.execStatus === 'in_progress' ? 'processing' : p.execStatus === 'completed' ? 'success' : p.execStatus === 'delayed' ? 'error' : 'default'}
                          style={{ fontSize: 9, padding: '0 2px', margin: 0 }}>
                          {p.execStatus === 'in_progress' ? '进行中' : p.execStatus === 'completed' ? '已完成' : p.execStatus === 'delayed' ? '延期' : '未启动'}
                        </Tag>
                      </div>
                      {/* 进度 */}
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Progress percent={p.progressPct} size="small" strokeColor={p.colorTag || '#1890ff'} style={{ width: 60 }} />
                        <span>{p.progressPct}%</span>
                      </div>
                      {/* 负责人 */}
                      <div style={{ width: 60, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {pm?.name || '-'}
                      </div>
                      {/* 工期 */}
                      <div style={{ width: 50, textAlign: 'center', color: isLongProject ? '#722ed1' : '#999' }}>
                        {duration}天
                      </div>
                    </div>
                    {/* 展开详情行 */}
                    {isExpanded && (
                      <div style={{
                        display: 'flex', height: 52, borderBottom: '1px solid #f0f0f0',
                        padding: '4px 12px', alignItems: 'flex-start',
                        background: 'linear-gradient(180deg, #f8f9ff 0%, #f0f4ff 100%)',
                        borderLeft: '3px solid #1890ff',
                      }}>
                        <SubnodeOutlined style={{ color: '#1890ff', marginRight: 8, marginTop: 4 }} />
                        <div style={{ flex: 1, fontSize: 10, color: '#666', lineHeight: 1.5 }}>
                          <div><strong>计划:</strong> {p.planStart} ~ {p.planEnd}</div>
                          <div><strong>执行:</strong> {p.execStatus === 'in_progress' ? '进行中' : p.execStatus === 'completed' ? '已完成' : p.execStatus === 'delayed' ? '已延期' : '未启动'}</div>
                          <div><strong>确认:</strong> {p.confirmStatus === 'confirmed' ? '已确认' : '待确认'}</div>
                        </div>
                        <Button
                          type="link"
                          size="small"
                          onClick={() => handleOpenDetailModal(p)}
                          style={{ padding: 0, fontSize: 10 }}
                        >
                          详情
                        </Button>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
              {pending.map((p, index) => {
                const duration = daysBetween(p.planStart, p.planEnd) + 1;
                const isLongProject = duration > 90;
                const isExpanded = expandedProjects.has(p.id);
                return (
                  <React.Fragment key={`name-pending-${p.id}`}>
                    {/* 第一行：序号 + 展开按钮 + 项目名称 + 类型 */}
                    <div style={{
                      display: 'flex', height: 32, borderBottom: isExpanded ? 'none' : '1px solid #f0f0f0',
                      padding: '0 12px', alignItems: 'center', gap: 4, background: '#fffbf0',
                    }}>
                      {/* 序号 */}
                      <div style={{ width: 32, textAlign: 'center', color: '#999', fontSize: 11 }}>
                        {confirmed.length + index + 1}
                      </div>
                      {/* 展开/折叠按钮 */}
                      {isLongProject ? (
                        <Tooltip title={isExpanded ? '折叠详情' : '展开详情（长周期项目）'}>
                          <Button
                            type="text"
                            size="small"
                            icon={isExpanded ? <CompressOutlined /> : <ExpandOutlined />}
                            onClick={(e) => { e.stopPropagation(); toggleProjectExpand(p.id); }}
                            style={{ padding: '0 2px', color: '#faad14' }}
                          />
                        </Tooltip>
                      ) : (
                        <div style={{ width: 24 }} />
                      )}
                      <div style={{ width: 10, height: 10, borderRadius: 2, background: p.colorTag || '#faad14', flexShrink: 0 }} />
                      <Text style={{ flex: 1, fontSize: 12, color: '#faad14', cursor: 'pointer', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} onClick={() => handleProjectClick(p)}>
                        {p.name}
                      </Text>
                      {/* 类型标签 */}
                      <Tag color="warning" style={{ fontSize: 9, padding: '0 4px', margin: 0 }}>
                        待确认
                      </Tag>
                    </div>
                    {/* 第二行：状态 + 进度 + 工期 */}
                    <div style={{
                      display: 'flex', height: 28, borderBottom: '1px solid #f0f0f0',
                      padding: '0 12px', alignItems: 'center', fontSize: 10, color: '#666', background: '#fffbf0',
                    }}>
                      {/* 状态 */}
                      <div style={{ width: 32, textAlign: 'center' }}>
                        <Tag color="warning" style={{ fontSize: 9, padding: '0 2px', margin: 0 }}>
                          待确认
                        </Tag>
                      </div>
                      {/* 进度 */}
                      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Progress percent={p.progressPct} size="small" strokeColor={p.colorTag || '#faad14'} style={{ width: 60 }} />
                        <span>{p.progressPct}%</span>
                      </div>
                      {/* 工期 */}
                      <div style={{ width: 60, textAlign: 'center', color: isLongProject ? '#722ed1' : '#999' }}>
                        {duration}天
                      </div>
                      <div style={{ width: 50 }} />
                    </div>
                    {/* 展开详情行 */}
                    {isExpanded && (
                      <div style={{
                        display: 'flex', height: 52, borderBottom: '1px solid #f0f0f0',
                        padding: '4px 12px', alignItems: 'flex-start',
                        background: 'linear-gradient(180deg, #fffbf0 0%, #fff9e6 100%)',
                        borderLeft: '3px solid #faad14',
                      }}>
                        <SubnodeOutlined style={{ color: '#faad14', marginRight: 8, marginTop: 4 }} />
                        <div style={{ flex: 1, fontSize: 10, color: '#666', lineHeight: 1.5 }}>
                          <div><strong>计划:</strong> {p.planStart} ~ {p.planEnd}</div>
                          <div><strong>工期:</strong> {duration}天</div>
                          <div><strong>进度:</strong> {p.progressPct}%</div>
                        </div>
                        <Button
                          type="link"
                          size="small"
                          onClick={() => handleOpenDetailModal(p)}
                          style={{ padding: 0, fontSize: 10 }}
                        >
                          详情
                        </Button>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            {/* 内容行右滚动区域 - 甘特条 */}
            <div style={{ flex: 1, position: 'relative', width: totalWidth }}>
              {/* 今日红线 */}
              {todayPosition >= 0 && (
                <div style={{ position: 'absolute', left: todayPosition, top: 0, bottom: 0, width: 2, background: '#f5222d', zIndex: 10 }} />
              )}

              {/* 项目甘特条 */}
              {confirmed.map((p, idx) => {
                const bar = calcProjectBar(p);
                return (
                  <div key={`bar-${p.id}`} style={{
                    position: 'absolute',
                    left: bar.leftPos,
                    width: bar.width,
                    height: 28,
                    top: idx * ROW_HEIGHT + (ROW_HEIGHT - 28) / 2,
                    background: `linear-gradient(135deg, ${p.colorTag || '#1890ff'} 0%, ${p.colorTag || '#1890ff'}cc 100%)`,
                    borderRadius: 6,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    padding: '0 10px',
                    color: '#fff',
                    fontSize: 12,
                    fontWeight: 500,
                    overflow: 'hidden',
                    whiteSpace: 'nowrap',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
                    transition: 'all 0.2s',
                  }}
                    onClick={() => handleProjectClick(p)}
                    onMouseEnter={e => { e.currentTarget.style.transform = 'scaleY(1.1)'; e.currentTarget.style.boxShadow = '0 4px 10px rgba(0,0,0,0.25)'; }}
                    onMouseLeave={e => { e.currentTarget.style.transform = 'scaleY(1)'; e.currentTarget.style.boxShadow = '0 2px 6px rgba(0,0,0,0.15)'; }}
                  >
                    <Tooltip
                      title={
                        <div>
                          <div style={{ fontWeight: 600, marginBottom: 8 }}>{p.name}</div>
                          <div>时间: {p.planStart} ~ {p.planEnd}</div>
                          <div>进度: {p.progressPct}%</div>
                            <div>状态: {p.execStatus === 'in_progress' ? '进行中' : p.execStatus === 'completed' ? '已完成' : p.execStatus === 'delayed' ? '已延期' : '未启动'}</div>
                            <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(255,255,255,0.3)' }}>
                              <a onClick={(e) => handleOpenDetailModal(p, e)} style={{ color: '#1890ff' }}>
                                <LinkOutlined /> 点击查看完整详情
                              </a>
                            </div>
                          </div>
                        }
                      >
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>{p.name}</span>
                        <span style={{ marginLeft: 8, flexShrink: 0 }}>{p.progressPct}%</span>
                      </Tooltip>
                    </div>
                  );
                })}

                {/* 待确认项目甘特条 */}
                {pending.map((p, idx) => {
                  const bar = calcProjectBar(p);
                  return (
                    <div key={`bar-pending-${p.id}`} style={{
                      position: 'absolute',
                      left: bar.leftPos,
                      width: bar.width,
                      height: 28,
                      top: (confirmed.length + idx) * ROW_HEIGHT + (ROW_HEIGHT - 28) / 2,
                      background: `linear-gradient(135deg, ${p.colorTag || '#faad14'} 0%, ${p.colorTag || '#faad14'}aa 100%)`,
                      borderRadius: 6,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      padding: '0 10px',
                      color: '#fff',
                      fontSize: 12,
                      fontWeight: 500,
                      overflow: 'hidden',
                      whiteSpace: 'nowrap',
                      opacity: 0.8,
                      boxShadow: '0 2px 6px rgba(0,0,0,0.15)',
                    }}
                      onClick={() => handleProjectClick(p)}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>{p.name}</span>
                      <span style={{ marginLeft: 8, flexShrink: 0 }}>{p.progressPct}%</span>
                    </div>
                  );
                })}

                {/* 空状态 */}
                {confirmed.length === 0 && pending.length === 0 && (
                  <div style={{ padding: 32, textAlign: 'center', color: '#999' }}>
                    <CalendarOutlined style={{ fontSize: 32, color: '#d9d9d9', marginBottom: 8 }} />
                    <div>暂无{title}</div>
                  </div>
                )}
              </div>
            </div>
          </div>
      </Card>
    );
  };

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* 拖拽提示 */}
      <div style={{
        position: 'fixed',
        bottom: 20,
        left: '50%',
        transform: 'translateX(-50%)',
        background: 'rgba(0,0,0,0.75)',
        color: '#fff',
        padding: '8px 16px',
        borderRadius: 20,
        fontSize: 12,
        zIndex: 1000,
        opacity: isDragging ? 1 : 0,
        transition: 'opacity 0.2s',
        pointerEvents: 'none',
      }}>
        拖拽中... 释放鼠标可停止
      </div>
      {/* 工具栏 */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexShrink: 0, flexWrap: 'wrap', gap: 12 }}>
        <Space>
          <Title level={4} style={{ margin: 0 }}>
            <CalendarOutlined style={{ color: '#1890ff', marginRight: 8 }} />
            项目甘特图
          </Title>
        </Space>

        <Space wrap>
          {/* 快捷跳转按钮组 */}
          <Space>
            <Text type="secondary" style={{ fontSize: 12 }}>快捷跳转:</Text>
            <Tooltip title="上季度">
              <Button size="small" icon={<LeftOutlined />} onClick={() => handleQuickJump('prev-quarter')}>上季度</Button>
            </Tooltip>
            <Tooltip title="本季度">
              <Button size="small" type="primary" ghost icon={<CalendarOutlined />} onClick={() => handleQuickJump('this-quarter')}>本季度</Button>
            </Tooltip>
            <Tooltip title="下季度">
              <Button size="small" icon={<RightOutlined />} onClick={() => handleQuickJump('next-quarter')}>下季度</Button>
            </Tooltip>

            <Divider type="vertical" style={{ margin: '0 4px', height: 20, alignSelf: 'center' }} />

            <Tooltip title="上一个半年">
              <Button size="small" icon={<LeftOutlined />} onClick={() => handleQuickJump('prev-half')}>上半年</Button>
            </Tooltip>
            <Tooltip title="本半年">
              <Button size="small" type="primary" ghost icon={<CalendarOutlined />} onClick={() => handleQuickJump('this-half')}>本半年</Button>
            </Tooltip>
            <Tooltip title="下一个半年">
              <Button size="small" icon={<RightOutlined />} onClick={() => handleQuickJump('next-half')}>下半年</Button>
            </Tooltip>

            <Divider type="vertical" style={{ margin: '0 4px', height: 20, alignSelf: 'center' }} />

            <Tooltip title="去年">
              <Button size="small" icon={<FastBackwardOutlined />} onClick={() => handleQuickJump('prev-year')}>去年</Button>
            </Tooltip>
            <Tooltip title="今年全年">
              <Button size="small" type="primary" ghost icon={<CalendarOutlined />} onClick={() => handleQuickJump('this-year')}>今年</Button>
            </Tooltip>
            <Tooltip title="明年">
              <Button size="small" icon={<FastForwardOutlined />} onClick={() => handleQuickJump('next-year')}>明年</Button>
            </Tooltip>
          </Space>

          <Divider type="vertical" style={{ margin: '0 8px', height: 24, alignSelf: 'center' }} />

          {/* 时间范围选择器 */}
          <Space>
            <Text type="secondary">时间范围:</Text>
            <RangePicker
              value={[dayjs(TIMELINE_START), dayjs(TIMELINE_END)]}
              onChange={handleRangeChange}
              disabled={!isRangeLocked}
              format="YYYY-MM-DD"
              style={{ width: 260 }}
              allowClear={false}
            />
            <Button
              icon={isRangeLocked ? <LockOutlined /> : <UnlockOutlined />}
              onClick={toggleLock}
              type={isRangeLocked ? 'primary' : 'default'}
              danger={isRangeLocked}
              size="small"
            >
              {isRangeLocked ? '已锁定' : '锁定'}
            </Button>
          </Space>

          <Upload accept=".xlsx,.xls,.csv" customRequest={handleImport} showUploadList={false}>
            <Button icon={<UploadOutlined />} style={{ background: '#f0f5ff', borderColor: '#1890ff', color: '#1890ff' }}>导入项目</Button>
          </Upload>
          <Button icon={<DownloadOutlined />}>导出</Button>

          <Divider type="vertical" style={{ margin: '0 8px', height: 24, alignSelf: 'center' }} />

          {/* 展开/折叠控制 */}
          <Space>
            <Tooltip title="展开所有长周期项目">
              <Button
                size="small"
                icon={<ExpandOutlined />}
                onClick={expandAllLongProjects}
                type="default"
              >
                展开全部
              </Button>
            </Tooltip>
            <Tooltip title="折叠所有项目">
              <Button
                size="small"
                icon={<CompressOutlined />}
                onClick={collapseAllProjects}
                type="default"
              >
                折叠全部
              </Button>
            </Tooltip>
            <Text type="secondary" style={{ fontSize: 11 }}>
              已展开: {expandedProjects.size}个
            </Text>
          </Space>
        </Space>
      </div>

      {/* 当前时间范围提示 */}
      {isRangeLocked && (
        <div style={{ marginBottom: 12, padding: '8px 16px', background: '#fff7e6', borderRadius: 4, border: '1px solid #ffd591' }}>
          <Space>
            <LockOutlined style={{ color: '#fa8c16' }} />
            <Text type="secondary" style={{ color: '#d46b08' }}>
              当前显示范围已锁定为: {TIMELINE_START} ~ {TIMELINE_END}
            </Text>
          </Space>
        </div>
      )}

      {/* 甘特图区域 */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {/* 动画影视板 */}
        {renderBoardSection('动画影视板', animationProjects, '#1890ff', 'animation')}

        {/* 数字文旅板 */}
        {renderBoardSection('数字文旅板', tourismProjects, '#fa8c16', 'tourism')}

        {/* 图例 */}
        <Card size="small">
          <Space size={24} wrap>
            <Space size={6}>
              <div style={{ width: 12, height: 12, borderRadius: 2, background: '#52c41a' }} />
              <Text type="secondary">已确认项目</Text>
            </Space>
            <Space size={6}>
              <div style={{ width: 12, height: 12, borderRadius: 2, background: '#faad14', opacity: 0.7 }} />
              <Text type="secondary">待确认项目</Text>
            </Space>
            <Space size={6}>
              <div style={{ width: 12, height: 2, background: '#f5222d' }} />
              <Text type="secondary">今日</Text>
            </Space>
            <Space size={6}>
              <div style={{ width: 12, height: 12, borderRadius: 2, background: '#f5f5f5' }} />
              <Text type="secondary">周末</Text>
            </Space>
            <Space size={6}>
              <div style={{ width: 12, height: 12, borderRadius: 2, background: '#fff7e6' }} />
              <Text type="secondary">节假日</Text>
            </Space>
          </Space>
          <Text type="secondary" style={{ float: 'right', fontSize: 12 }}>
            点击项目条查看详情 · 悬停提示中点击链接查看完整详情 · 编辑模式下可直接修改
          </Text>
        </Card>
      </div>

      {/* 项目详情抽屉 */}
      <Drawer
        title={<Space><TeamOutlined /><span>项目详情</span>{selectedProject && <Tag color={selectedProject.confirmStatus === 'confirmed' ? 'success' : 'warning'}>{selectedProject.confirmStatus === 'confirmed' ? '已确认' : '待确认'}</Tag>}</Space>}
        placement="right" width={480} open={drawerOpen} onClose={() => setDrawerOpen(false)}
        extra={isEditMode && selectedProject && (
          <Space>
            <Button icon={<EditOutlined />} onClick={() => handleEditProject(selectedProject)}>编辑</Button>
            <Popconfirm title="确定删除？" onConfirm={() => handleDeleteProject(selectedProject.id)}>
              <Button danger icon={<DeleteOutlined />}>删除</Button>
            </Popconfirm>
          </Space>
        )}
      >
        {selectedProject && renderProjectDetail()}
      </Drawer>

      {/* 项目详情Modal */}
      <Modal
        title={<Space><ProjectOutlined />{selectedProject?.name}</Space>}
        open={detailModalOpen}
        onCancel={() => setDetailModalOpen(false)}
        footer={[
          <Button key="close" onClick={() => setDetailModalOpen(false)}>关闭</Button>,
          isEditMode && selectedProject && (
            <Button key="edit" type="primary" icon={<EditOutlined />} onClick={() => { setDetailModalOpen(false); handleEditProject(selectedProject); }}>
              编辑项目
            </Button>
          )
        ]}
        width={600}
      >
        {selectedProject && renderProjectDetail()}
      </Modal>

      {/* 编辑弹窗 */}
      <Modal title={editingProject ? '编辑项目' : '新建项目'} open={editModalOpen} onOk={handleSaveProject} onCancel={() => setEditModalOpen(false)} width={600} okText="保存" cancelText="取消">
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item name="name" label="项目名称" rules={[{ required: true }]}>
            <Input placeholder="请输入项目名称" />
          </Form.Item>
          <Form.Item name="id" hidden><Input /></Form.Item>
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item name="type" label="项目类型" style={{ flex: 1 }}>
              <Select><Select.Option value="feature">正片</Select.Option><Select.Option value="pv">预告片</Select.Option><Select.Option value="tourism">文旅</Select.Option><Select.Option value="ad">广告</Select.Option><Select.Option value="misc">其他</Select.Option></Select>
            </Form.Item>
            <Form.Item name="boardScope" label="板块归属" style={{ flex: 1 }}>
              <Select><Select.Option value="animation">动画影视板</Select.Option><Select.Option value="tourism">数字文旅板</Select.Option><Select.Option value="cross">跨板块</Select.Option></Select>
            </Form.Item>
          </Space>
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item name="dateRange" label="计划时间" rules={[{ required: true }]} style={{ flex: 1 }}>
              <RangePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="pmId" label="负责人" style={{ flex: 1 }}>
              <Select showSearch placeholder="选择负责人">
                {staff.map(s => <Select.Option key={s.id} value={s.id}>{s.name} - {s.position}</Select.Option>)}
              </Select>
            </Form.Item>
          </Space>
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item name="confirmStatus" label="确认状态" style={{ flex: 1 }}>
              <Select><Select.Option value="confirmed">已确认</Select.Option><Select.Option value="pending">待确认</Select.Option></Select>
            </Form.Item>
            <Form.Item name="execStatus" label="执行状态" style={{ flex: 1 }}>
              <Select><Select.Option value="not_started">未启动</Select.Option><Select.Option value="in_progress">进行中</Select.Option><Select.Option value="completed">已完成</Select.Option><Select.Option value="delayed">已延期</Select.Option><Select.Option value="suspended">已暂停</Select.Option></Select>
            </Form.Item>
          </Space>
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item name="priority" label="优先级" style={{ flex: 1 }}>
              <Select><Select.Option value={1}>P1 - 最高</Select.Option><Select.Option value={2}>P2 - 高</Select.Option><Select.Option value={3}>P3 - 中</Select.Option></Select>
            </Form.Item>
            <Form.Item name="progressPct" label="进度(%)" style={{ flex: 1 }}>
              <InputNumber min={0} max={100} style={{ width: '100%' }} />
            </Form.Item>
          </Space>
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item name="contractNo" label="合同编号" style={{ flex: 1 }}><Input placeholder="可选" /></Form.Item>
            <Form.Item name="mgmtWeight" label="管理权重" style={{ flex: 1 }}><InputNumber min={0.1} max={10} step={0.1} style={{ width: '100%' }} /></Form.Item>
          </Space>
          <Form.Item name="note" label="备注"><Input.TextArea rows={2} placeholder="可选" /></Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
