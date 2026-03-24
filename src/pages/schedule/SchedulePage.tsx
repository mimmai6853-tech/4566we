import React, { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import {
  Card, Typography, Space, Select, Button, Tag, Tooltip, message,
  Upload, Modal, Form, Input, InputNumber, DatePicker, Popconfirm, Drawer, Descriptions, Slider, Badge, Alert, Collapse
} from 'antd';
import {
  DownloadOutlined, CalendarOutlined, LeftOutlined, RightOutlined,
  UploadOutlined, EditOutlined, PlusOutlined, UserOutlined, TeamOutlined,
  FullscreenOutlined, DragOutlined, FormOutlined, FastBackwardOutlined, FastForwardOutlined,
  WarningOutlined, ExclamationCircleOutlined, ExpandAltOutlined, MenuFoldOutlined, MenuUnfoldOutlined
} from '@ant-design/icons';
import type { Panel } from 'rc-collapse';
import type { UploadProps } from 'antd';
import type { Assignment, Staff } from '@/types';
import { useAppStore } from '@/store';
import { formatDate, daysBetween } from '@/lib/calendar';
import { exportAssignments, importAssignments } from '@/lib/io';
import dayjs from 'dayjs';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

// 时间跨度常量 - 与甘特图统一
const TIMELINE_START = '2025-07-01'; // 与甘特图统一起始时间
const TIMELINE_END = '2027-03-31';   // 跨年支持

// 视图模式 - 与甘特图统一
type ViewMode = 'day' | 'week' | 'month' | 'quarter' | 'year';

// 每种模式的列宽
const COLUMN_WIDTH = { day: 30, week: 14, month: 120, quarter: 45, year: 14 };
const ROW_HEIGHT = 44;
const NAME_COLUMN_WIDTH = 200;

// 计算总天数
const TOTAL_DAYS = daysBetween(TIMELINE_START, TIMELINE_END) + 1;

// 年份颜色配置 - 与甘特图统一
const YEAR_COLORS: Record<number, { bg: string; text: string; border: string }> = {
  2025: { bg: 'linear-gradient(135deg, #1890ff 0%, #40a9ff 100%)', text: '#fff', border: '#096dd9' },
  2026: { bg: 'linear-gradient(135deg, #52c41a 0%, #73d13d 100%)', text: '#fff', border: '#389e0d' },
  2027: { bg: 'linear-gradient(135deg, #722ed1 0%, #9254de 100%)', text: '#fff', border: '#531dab' },
};

export default function SchedulePage() {
  const { staff, assignments, projects, config, setAssignments, setLastImportResult, isEditMode, upsertAssignment, deleteAssignment } = useAppStore();
  const [boardFilter, setBoardFilter] = useState<'all' | 'animation' | 'tourism'>('all');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('week');
  const [scrollOffset, setScrollOffset] = useState(0);
  const [verticalScrollOffset, setVerticalScrollOffset] = useState(0);
  const [selectedAssignment, setSelectedAssignment] = useState<Assignment | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);
  const [form] = Form.useForm();
  const [dragging, setDragging] = useState<{ assignmentId: string; type: 'start' | 'end' | 'move' } | null>(null);
  const [dragPreview, setDragPreview] = useState<{ start: string; end: string } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [quickEditData, setQuickEditData] = useState<{ staffId: string; date: string } | null>(null);

  // 冲突检测状态
  const [showConflictWarning, setShowConflictWarning] = useState(true);
  const [conflictModalOpen, setConflictModalOpen] = useState(false);

  // 批量排期状态
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchForm] = Form.useForm();
  const [batchStaffIds, setBatchStaffIds] = useState<string[]>([]);

  // 部门折叠状态 - 按部门ID存储
  const [collapsedDepts, setCollapsedDepts] = useState<Set<string>>(new Set());
  const [showAllDepts, setShowAllDepts] = useState(true);  // 默认展开所有部门

  // 切换部门折叠状态
  const toggleDeptCollapse = (deptId: string) => {
    setCollapsedDepts(prev => {
      const newSet = new Set(prev);
      if (newSet.has(deptId)) {
        newSet.delete(deptId);
      } else {
        newSet.add(deptId);
      }
      return newSet;
    });
  };

  // 折叠/展开所有部门
  const collapseAllDepts = () => {
    const allDepts = [...new Set(filteredStaff.map(s => s.dept2))];
    setCollapsedDepts(new Set(allDepts));
    message.info('已折叠所有部门');
  };

  const expandAllDepts = () => {
    setCollapsedDepts(new Set());
    message.info('已展开所有部门');
  };

  // 初始化滚动到当前年份
  useEffect(() => {
    const currentYear = dayjs().year();
    const currentMonth = dayjs().month();
    const currentDay = dayjs().date();

    // 计算从年初到今天的天数
    const daysFromYearStart = dayjs().startOf('year').diff(dayjs(TIMELINE_START), 'day') + currentDay - 1;

    // 居中显示当前时间
    const targetOffset = Math.max(0, daysFromYearStart - Math.floor(daysInView / 2));
    setScrollOffset(targetOffset);
  }, []);

  // 冲突类型定义
  type ConflictInfo = {
    staffId: string;
    staffName: string;
    assignments: Assignment[];
    overlapDays: number;
    overlapStart: string;
    overlapEnd: string;
  };

  // 计算任务冲突
  const conflicts = useMemo(() => {
    const conflictList: ConflictInfo[] = [];

    // 按人员分组
    const staffAssignments: Record<string, Assignment[]> = {};
    assignments.forEach(a => {
      if (!staffAssignments[a.staffId]) {
        staffAssignments[a.staffId] = [];
      }
      staffAssignments[a.staffId].push(a);
    });

    // 检测每个人员的冲突
    Object.entries(staffAssignments).forEach(([staffId, staffAssigns]) => {
      // 检查每对任务之间是否有时间重叠
      for (let i = 0; i < staffAssigns.length; i++) {
        for (let j = i + 1; j < staffAssigns.length; j++) {
          const a1 = staffAssigns[i];
          const a2 = staffAssigns[j];

          // 计算重叠日期
          const start1 = dayjs(a1.taskStart);
          const end1 = dayjs(a1.taskEnd);
          const start2 = dayjs(a2.taskStart);
          const end2 = dayjs(a2.taskEnd);

          // 检查是否有重叠
          const overlapStart = start1.isAfter(start2) ? start1 : start2;
          const overlapEnd = end1.isBefore(end2) ? end1 : end2;

          if (overlapStart.isBefore(overlapEnd) || overlapStart.isSame(overlapEnd, 'day')) {
            const overlapDays = overlapEnd.diff(overlapStart, 'day') + 1;

            // 如果日工时总和超过8小时，视为冲突
            const dailyTotal = a1.dailyHours + a2.dailyHours;
            if (dailyTotal > 8 || overlapDays >= 1) {
              // 检查是否已在列表中
              const existingConflict = conflictList.find(c => c.staffId === staffId);
              if (existingConflict) {
                if (!existingConflict.assignments.includes(a1)) {
                  existingConflict.assignments.push(a1);
                }
                if (!existingConflict.assignments.includes(a2)) {
                  existingConflict.assignments.push(a2);
                }
                // 更新重叠时间
                if (overlapStart.isBefore(dayjs(existingConflict.overlapStart))) {
                  existingConflict.overlapStart = overlapStart.format('YYYY-MM-DD');
                }
                if (overlapEnd.isAfter(dayjs(existingConflict.overlapEnd))) {
                  existingConflict.overlapEnd = overlapEnd.format('YYYY-MM-DD');
                }
                existingConflict.overlapDays = dayjs(existingConflict.overlapEnd).diff(dayjs(existingConflict.overlapStart), 'day') + 1;
              } else {
                const staffMember = staff.find(s => s.id === staffId);
                conflictList.push({
                  staffId,
                  staffName: staffMember?.name || staffId,
                  assignments: [a1, a2],
                  overlapDays,
                  overlapStart: overlapStart.format('YYYY-MM-DD'),
                  overlapEnd: overlapEnd.format('YYYY-MM-DD'),
                });
              }
            }
          }
        }
      }
    });

    return conflictList;
  }, [assignments, staff]);

  // 获取冲突任务的人员
  const getConflictStaffIds = () => {
    return new Set(conflicts.map(c => c.staffId));
  };

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const headerScrollRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);

  // 当前显示的日期范围
  const daysInView = useMemo(() => {
    return viewMode === 'day' ? 14 : viewMode === 'week' ? 28 : viewMode === 'month' ? 31 : viewMode === 'quarter' ? 92 : 365;
  }, [viewMode]);

  const currentDateRange = useMemo(() => {
    const startDate = dayjs(TIMELINE_START).add(scrollOffset, 'day');
    const endDate = startDate.add(daysInView, 'day').subtract(1, 'day');
    return { start: startDate.format('YYYY-MM-DD'), end: endDate.format('YYYY-MM-DD') };
  }, [scrollOffset, daysInView]);

  // 计算"今日"在时间轴中的偏移量
  const todayOffset = useMemo(() => {
    const today = formatDate(new Date());
    const offset = daysBetween(TIMELINE_START, today);
    return Math.max(0, offset);
  }, []);

  // 生成年份标签
  const yearLabels = useMemo(() => {
    const labels: Array<{ year: number; startPos: number; width: number }> = [];
    const start = dayjs(TIMELINE_START).add(scrollOffset, 'day');

    let currentYear = -1;
    let yearStartPos = 0;
    let lastPos = 0;

    for (let i = 0; i <= daysInView; i++) {
      const date = start.add(i, 'day');
      const year = date.year();

      if (year !== currentYear) {
        if (currentYear !== -1) {
          labels.push({
            year: currentYear,
            startPos: yearStartPos * COLUMN_WIDTH[viewMode],
            width: (lastPos - yearStartPos) * COLUMN_WIDTH[viewMode]
          });
        }
        currentYear = year;
        yearStartPos = i;
      }
      lastPos = i;
    }

    if (currentYear !== -1) {
      labels.push({
        year: currentYear,
        startPos: yearStartPos * COLUMN_WIDTH[viewMode],
        width: (lastPos - yearStartPos + 1) * COLUMN_WIDTH[viewMode]
      });
    }

    return labels;
  }, [scrollOffset, viewMode, daysInView]);

  // 生成月份标签
  const monthLabels = useMemo(() => {
    const labels: Array<{ month: number; year: number; startPos: number; width: number; label: string }> = [];
    const start = dayjs(TIMELINE_START).add(scrollOffset, 'day');

    let lastMonth = -1;
    let lastYear = -1;
    let monthStartPos = 0;

    for (let i = 0; i <= daysInView; i++) {
      const date = start.add(i, 'day');
      const month = date.month() + 1;
      const year = date.year();

      if (month !== lastMonth || year !== lastYear) {
        if (lastMonth !== -1) {
          labels.push({
            month: lastMonth,
            year: lastYear,
            startPos: monthStartPos * COLUMN_WIDTH[viewMode],
            width: (i - monthStartPos) * COLUMN_WIDTH[viewMode],
            label: (viewMode === 'year' || viewMode === 'quarter') ? `${lastYear}年${lastMonth}月` : `${lastMonth}月`
          });
        }
        lastMonth = month;
        lastYear = year;
        monthStartPos = i;
      }
    }

    labels.push({
      month: lastMonth,
      year: lastYear,
      startPos: monthStartPos * COLUMN_WIDTH[viewMode],
      width: (daysInView - monthStartPos + 1) * COLUMN_WIDTH[viewMode],
      label: (viewMode === 'year' || viewMode === 'quarter') ? `${lastYear}年${lastMonth}月` : `${lastMonth}月`
    });

    return labels;
  }, [scrollOffset, viewMode, daysInView]);

  // 生成日期标签
  const dateLabels = useMemo(() => {
    const labels: Array<{
      date: string; label: string; isMonthStart: boolean; isWeekend: boolean;
      isHoliday: boolean; isToday: boolean; width: number; dayOfWeek: string; dayLabel: string;
      isWeekStart: boolean; weekNum: number;
    }> = [];
    const start = dayjs(TIMELINE_START).add(scrollOffset, 'day');
    const weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const holidayNames: Record<string, string> = {
      '2026-01-01': '元旦',
      '2026-02-14': '春节',
      '2026-02-15': '春节',
      '2026-02-16': '春节',
      '2026-04-04': '清明',
      '2026-05-01': '劳动',
      '2026-06-01': '端午',
      '2026-10-01': '国庆',
      '2026-10-02': '国庆',
      '2026-10-03': '国庆',
    };

    for (let i = 0; i < daysInView; i++) {
      const date = start.add(i, 'day');
      const dateStr = date.format('YYYY-MM-DD');
      const dayOfMonth = date.date();
      const dayOfWeek = date.day();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      const isHoliday = config.holidays.includes(dateStr);
      const isToday = dateStr === formatDate(new Date());
      const isWeekStart = dayOfWeek === 1; // 周一为一周开始

      // 计算周数
      const weekNum = Math.floor(i / 7) + 1;

      let label = '';
      if (viewMode === 'day') {
        // 日视图：显示完整日期
        label = `${dayOfMonth}`;
      } else if (viewMode === 'week') {
        // 周视图：显示周一开始的日期
        label = isWeekStart ? `${dayOfMonth}` : '';
      } else if (viewMode === 'month') {
        label = `${dayOfMonth}`;
      } else if (viewMode === 'quarter') {
        label = dayOfMonth === 1 ? `${dayOfMonth}` : '';
      } else {
        // 年视图：每月1号
        label = dayOfMonth % 5 === 1 ? `${dayOfMonth}` : '';
      }

      // 节假日名称
      const holidayName = holidayNames[dateStr];

      labels.push({
        date: dateStr,
        label,
        isMonthStart: dayOfMonth === 1,
        isWeekend,
        isHoliday,
        isToday,
        width: COLUMN_WIDTH[viewMode],
        dayOfWeek: weekDays[dayOfWeek],
        dayLabel: holidayName || (isWeekend ? '休' : ''),
        isWeekStart,
        weekNum,
      });
    }

    return labels;
  }, [scrollOffset, viewMode, config.holidays, daysInView]);

  // 按部门分组的人员
  const groupedStaff = useMemo(() => {
    const activeStaff = staff.filter(s => s.status === 'active');
    const filtered = activeStaff.filter(s => {
      if (boardFilter !== 'all' && s.board !== boardFilter) return false;
      if (deptFilter !== 'all' && s.dept2 !== deptFilter) return false;
      return true;
    });

    const groups: Record<string, typeof filtered> = {};
    filtered.forEach(s => {
      if (!groups[s.dept2]) groups[s.dept2] = [];
      groups[s.dept2].push(s);
    });

    return Object.entries(groups)
      .sort(([a], [b]) => {
        const order = ['集团管理部', '管理部', '创作部', '制片部', '制作部', '动画部', '数字文旅部'];
        const ai = order.indexOf(a);
        const bi = order.indexOf(b);
        return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
      })
      .map(([dept, members]) => ({ dept, members }));
  }, [staff, boardFilter, deptFilter]);

  // 获取人员在指定日期的任务
  const getStaffDayTasks = (staffId: string, date: string) => {
    return assignments.filter(a =>
      a.staffId === staffId && a.taskStart <= date && a.taskEnd >= date
    );
  };

  // 计算日工时
  const getDayHours = (staffId: string, date: string) => {
    const tasks = getStaffDayTasks(staffId, date);
    return tasks.reduce((sum, t) => sum + t.dailyHours, 0);
  };

  // 计算任务堆叠信息 - 用于同日多任务的堆叠显示
  const getTaskStackInfo = (tasks: Assignment[], date: string) => {
    const dayTasks = tasks.filter(t => {
      const start = dayjs(t.taskStart);
      const end = dayjs(t.taskEnd);
      const target = dayjs(date);
      return (target.isAfter(start) || target.isSame(start, 'day')) &&
             (target.isBefore(end) || target.isSame(end, 'day'));
    });

    const totalHours = dayTasks.reduce((sum, t) => sum + t.dailyHours, 0);

    return dayTasks.map((task, idx) => {
      const cumulativeHours = dayTasks.slice(0, idx).reduce((sum, t) => sum + t.dailyHours, 0);
      return {
        task,
        heightPercent: (task.dailyHours / Math.max(totalHours, 8)) * 100,
        topPercent: (cumulativeHours / Math.max(totalHours, 8)) * 100,
        percentage: totalHours > 0 ? `${Math.round((task.dailyHours / totalHours) * 100)}%` : '100%',
      };
    });
  };

  // 获取项目信息
  const getProject = (projectId: string) => projects.find(p => p.id === projectId);

  // 导航函数
  const goToPrevPeriod = () => {
    const daysToMove = viewMode === 'day' ? 7 : viewMode === 'week' ? 14 : viewMode === 'month' ? 30 : viewMode === 'quarter' ? 90 : 364;
    setScrollOffset(Math.max(0, scrollOffset - daysToMove));
  };

  const goToNextPeriod = () => {
    const daysToMove = viewMode === 'day' ? 7 : viewMode === 'week' ? 14 : viewMode === 'month' ? 30 : viewMode === 'quarter' ? 90 : 364;
    const maxOffset = Math.max(0, daysBetween(TIMELINE_START, TIMELINE_END) - daysInView);
    setScrollOffset(Math.min(maxOffset, scrollOffset + daysToMove));
  };

  const goToToday = () => {
    setScrollOffset(Math.max(0, todayOffset));
  };

  // 快捷跳转功能 - 计算当前季度/半年信息
  const getCurrentQuarterAndHalf = () => {
    const now = dayjs();
    const currentYear = now.year();
    const currentMonth = now.month() + 1;

    const currentQuarter = Math.ceil(currentMonth / 3);
    const currentHalf = currentMonth <= 6 ? 1 : 2;

    return { currentYear, currentQuarter, currentHalf };
  };

  // 快捷跳转处理函数
  const handleQuickJump = (type: 'prev-quarter' | 'next-quarter' | 'this-quarter' | 'prev-half' | 'next-half' | 'this-half' | 'this-year' | 'prev-year' | 'next-year') => {
    const { currentYear, currentQuarter, currentHalf } = getCurrentQuarterAndHalf();
    let targetDate = dayjs();
    let jumpMsg = '';

    switch (type) {
      case 'prev-quarter': {
        const targetQuarter = currentQuarter === 1 ? 4 : currentQuarter - 1;
        const targetYear = currentQuarter === 1 ? currentYear - 1 : currentYear;
        const startMonth = (targetQuarter - 1) * 3 + 1;
        targetDate = dayjs(`${targetYear}-${String(startMonth).padStart(2, '0')}-15`);
        jumpMsg = `${targetYear}年第${targetQuarter}季度`;
        break;
      }
      case 'next-quarter': {
        const targetQuarter = currentQuarter === 4 ? 1 : currentQuarter + 1;
        const targetYear = currentQuarter === 4 ? currentYear + 1 : currentYear;
        const startMonth = (targetQuarter - 1) * 3 + 1;
        targetDate = dayjs(`${targetYear}-${String(startMonth).padStart(2, '0')}-15`);
        jumpMsg = `${targetYear}年第${targetQuarter}季度`;
        break;
      }
      case 'this-quarter': {
        const startMonth = (currentQuarter - 1) * 3 + 1;
        targetDate = dayjs(`${currentYear}-${String(startMonth).padStart(2, '0')}-15`);
        jumpMsg = `${currentYear}年第${currentQuarter}季度`;
        break;
      }
      case 'prev-half': {
        const targetHalf = currentHalf === 1 ? 2 : 1;
        const targetYear = currentHalf === 1 ? currentYear - 1 : currentYear;
        if (targetHalf === 1) {
          targetDate = dayjs(`${targetYear}-03-15`);
        } else {
          targetDate = dayjs(`${targetYear}-09-15`);
        }
        jumpMsg = `${targetYear}${targetHalf === 1 ? '年上' : '年下'}半年`;
        break;
      }
      case 'next-half': {
        const targetHalf = currentHalf === 1 ? 2 : 1;
        const targetYear = currentHalf === 1 ? currentYear : currentYear + 1;
        if (targetHalf === 1) {
          targetDate = dayjs(`${targetYear}-03-15`);
        } else {
          targetDate = dayjs(`${targetYear}-09-15`);
        }
        jumpMsg = `${targetYear}${targetHalf === 1 ? '年上' : '年下'}半年`;
        break;
      }
      case 'this-half': {
        if (currentHalf === 1) {
          targetDate = dayjs(`${currentYear}-03-15`);
        } else {
          targetDate = dayjs(`${currentYear}-09-15`);
        }
        jumpMsg = `${currentYear}${currentHalf === 1 ? '年上' : '年下'}半年`;
        break;
      }
      case 'this-year': {
        targetDate = dayjs(`${currentYear}-06-15`);
        jumpMsg = `${currentYear}年`;
        break;
      }
      case 'prev-year': {
        targetDate = dayjs(`${currentYear - 1}-06-15`);
        jumpMsg = `${currentYear - 1}年`;
        break;
      }
      case 'next-year': {
        targetDate = dayjs(`${currentYear + 1}-06-15`);
        jumpMsg = `${currentYear + 1}年`;
        break;
      }
      default:
        return;
    }

    // 计算目标日期在时间轴中的偏移量
    const targetOffset = dayjs(targetDate).diff(dayjs(TIMELINE_START), 'day');
    const maxOffset = Math.max(0, daysBetween(TIMELINE_START, TIMELINE_END) - daysInView);

    if (targetOffset < 0 || targetOffset > maxOffset) {
      message.warning(`跳转范围超出时间范围，请调整视图模式`);
      return;
    }

    // 居中显示
    const newOffset = Math.max(0, Math.min(maxOffset, targetOffset - Math.floor(daysInView / 2)));
    setScrollOffset(newOffset);
    message.success(`已跳转到 ${jumpMsg}`);
  };

  // 滚动同步
  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const scrollLeft = e.currentTarget.scrollLeft;
    if (headerScrollRef.current) {
      headerScrollRef.current.scrollLeft = scrollLeft;
    }
  }, []);

  // 计算任务条位置
  const getTaskBarStyle = (assignment: Assignment, staffId: string) => {
    const startDate = dayjs(TIMELINE_START).add(scrollOffset, 'day');
    const endViewDate = startDate.add(daysInView, 'day');

    const taskStart = dayjs(assignment.taskStart);
    const taskEnd = dayjs(assignment.taskEnd);

    const visibleStart = taskStart.isBefore(startDate) ? startDate : taskStart;
    const visibleEnd = taskEnd.isAfter(endViewDate) ? endViewDate : taskEnd;

    if (visibleStart.isAfter(endViewDate) || visibleEnd.isBefore(startDate)) {
      return null;
    }

    const startDayOffset = visibleStart.diff(startDate, 'day');
    const duration = visibleEnd.diff(visibleStart, 'day') + 1;

    const left = startDayOffset * COLUMN_WIDTH[viewMode];
    const width = Math.max(duration * COLUMN_WIDTH[viewMode] - 4, 20);

    return { left, width };
  };

  // 拖拽处理
  const handleDragStart = (e: React.MouseEvent, assignment: Assignment, type: 'start' | 'end' | 'move') => {
    if (!isEditMode) return;
    e.stopPropagation();
    setDragging({ assignmentId: assignment.id, type });
    setDragPreview({ start: assignment.taskStart, end: assignment.taskEnd });
  };

  const handleDragMove = useCallback((e: MouseEvent) => {
    if (!dragging || !timelineRef.current) return;

    const rect = timelineRef.current.getBoundingClientRect();
    const scrollLeft = scrollContainerRef.current?.scrollLeft || 0;
    const x = e.clientX - rect.left + scrollLeft - 200;
    const dayIndex = Math.floor(x / COLUMN_WIDTH[viewMode]);
    const newDate = dayjs(TIMELINE_START).add(scrollOffset + dayIndex, 'day').format('YYYY-MM-DD');

    const assignment = assignments.find(a => a.id === dragging.assignmentId);
    if (!assignment) return;

    if (dragging.type === 'start') {
      if (dayjs(newDate).isBefore(assignment.taskEnd)) {
        setDragPreview({ start: newDate, end: assignment.taskEnd });
      }
    } else if (dragging.type === 'end') {
      if (dayjs(newDate).isAfter(assignment.taskStart)) {
        setDragPreview({ start: assignment.taskStart, end: newDate });
      }
    } else if (dragging.type === 'move') {
      const duration = dayjs(assignment.taskEnd).diff(dayjs(assignment.taskStart), 'day');
      setDragPreview({
        start: newDate,
        end: dayjs(newDate).add(duration, 'day').format('YYYY-MM-DD')
      });
    }
  }, [dragging, scrollOffset, viewMode, assignments]);

  const handleDragEnd = useCallback(() => {
    if (dragging && dragPreview) {
      const assignment = assignments.find(a => a.id === dragging.assignmentId);
      if (assignment) {
        upsertAssignment({
          ...assignment,
          taskStart: dragPreview.start,
          taskEnd: dragPreview.end,
          totalHours: dayjs(dragPreview.end).diff(dayjs(dragPreview.start), 'day') * assignment.dailyHours
        });
        message.success('排期已调整');
      }
    }
    setDragging(null);
    setDragPreview(null);
  }, [dragging, dragPreview, assignments, upsertAssignment]);

  useEffect(() => {
    if (dragging) {
      window.addEventListener('mousemove', handleDragMove);
      window.addEventListener('mouseup', handleDragEnd);
      return () => {
        window.removeEventListener('mousemove', handleDragMove);
        window.removeEventListener('mouseup', handleDragEnd);
      };
    }
  }, [dragging, handleDragMove, handleDragEnd]);

  // 点击格子快速编辑
  const handleCellClick = (staffId: string, date: string, existingAssignment?: Assignment) => {
    if (!isEditMode) return;

    if (existingAssignment) {
      handleEditAssignment(existingAssignment);
    } else {
      // 快速新建：预填人员和日期
      setQuickEditData({ staffId, date });
      setEditingAssignment(null as any);
      form.resetFields();
      form.setFieldsValue({
        staffId,
        dateRange: [dayjs(date), dayjs(date).add(7, 'day')],
        dailyHours: 8,
        staffNature: 'internal',
        phase: 'production'
      });
      setEditModalOpen(true);
    }
  };

  // 处理导入
  const handleImport: UploadProps['customRequest'] = async (options) => {
    const { file, onSuccess, onError } = options;
    try {
      const result = await importAssignments(file as File, projects, staff);
      if (result.success > 0) {
        setAssignments(result.data);
        setLastImportResult({ success: result.success, warnings: result.warnings, errors: result.errors });
        message.success(`成功导入 ${result.success} 条记录`);
      }
      if (result.errors > 0) {
        message.warning(`有 ${result.errors} 条记录导入失败`);
      }
      onSuccess?.(result);
    } catch (error) {
      message.error('导入失败');
      onError?.(error as Error);
    }
  };

  // 导出
  const handleExport = () => {
    exportAssignments(assignments, projects, staff);
    message.success('任务排期已导出');
  };

  // 新建排期
  const handleNewAssignment = () => {
    setQuickEditData(null);
    setEditingAssignment(null as any);
    form.resetFields();
    form.setFieldsValue({ dailyHours: 8, staffNature: 'internal', phase: 'production' });
    setEditModalOpen(true);
  };

  // 编辑排期
  const handleEditAssignment = (assignment: Assignment) => {
    setQuickEditData(null);
    setEditingAssignment(assignment);
    form.setFieldsValue({
      ...assignment,
      dateRange: [dayjs(assignment.taskStart), dayjs(assignment.taskEnd)],
    });
    setEditModalOpen(true);
  };

  // 保存排期
  const handleSaveAssignment = () => {
    form.validateFields().then(values => {
      const data: Assignment = {
        ...editingAssignment,
        id: editingAssignment?.id || `ASG-${Date.now()}`,
        ...values,
        taskStart: values.dateRange[0].format('YYYY-MM-DD'),
        taskEnd: values.dateRange[1].format('YYYY-MM-DD'),
      };
      upsertAssignment(data);
      message.success('排期已保存');
      setEditModalOpen(false);
      setQuickEditData(null);
    });
  };

  // 删除排期
  const handleDeleteAssignment = (id: string) => {
    deleteAssignment(id);
    message.success('排期已删除');
    setDrawerOpen(false);
  };

  // 打开批量排期Modal
  const handleOpenBatchModal = () => {
    batchForm.resetFields();
    batchForm.setFieldsValue({
      dailyHours: 8,
      staffNature: 'internal',
      phase: 'production',
      dateRange: [dayjs().startOf('week'), dayjs().startOf('week').add(6, 'day')],
    });
    setBatchModalOpen(true);
  };

  // 执行批量排期
  const handleBatchSubmit = () => {
    batchForm.validateFields().then(values => {
      const { projectId, staffIds, dateRange, dailyHours, workRole, taskContent, phase, staffNature, note } = values;

      if (!staffIds || staffIds.length === 0) {
        message.error('请选择至少一个人员');
        return;
      }

      const newAssignments: Assignment[] = staffIds.map((staffId: string) => ({
        id: `ASG-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        projectId,
        staffId,
        workRole,
        taskContent,
        taskStart: dateRange[0].format('YYYY-MM-DD'),
        taskEnd: dateRange[1].format('YYYY-MM-DD'),
        dailyHours,
        totalHours: dayjs(dateRange[1]).diff(dayjs(dateRange[0]), 'day') * dailyHours + dailyHours,
        phase,
        staffNature,
        note,
      }));

      newAssignments.forEach(a => upsertAssignment(a));

      message.success(`成功为 ${staffIds.length} 人创建排期`);
      setBatchModalOpen(false);
    });
  };

  // 今日线位置
  const todayPosition = useMemo(() => {
    const today = formatDate(new Date());
    if (today < currentDateRange.start || today > currentDateRange.end) return -1;
    const offset = daysBetween(currentDateRange.start, today);
    return offset * COLUMN_WIDTH[viewMode] + 200;
  }, [currentDateRange, viewMode]);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', position: fullscreen ? 'fixed' : 'relative', top: fullscreen ? 0 : undefined, left: fullscreen ? 0 : undefined, right: fullscreen ? 0 : undefined, bottom: fullscreen ? 0 : undefined, zIndex: fullscreen ? 1000 : undefined, background: '#f0f4f8' }}>
      {/* 顶部工具栏 */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        marginBottom: 12, flexShrink: 0, padding: '12px 20px',
        background: 'linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%)',
        borderRadius: fullscreen ? 0 : '0 0 12px 12px',
        boxShadow: '0 4px 12px rgba(37,99,235,0.15)',
      }}>
        <Space>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '6px 16px',
            background: 'rgba(255,255,255,0.15)',
            borderRadius: 8,
            backdropFilter: 'blur(10px)',
          }}>
            <TeamOutlined style={{ color: '#fff', fontSize: 18 }} />
            <Title level={4} style={{ margin: 0, color: '#fff' }}>人员排期</Title>
          </div>
          <div style={{
            padding: '4px 12px',
            background: 'rgba(96,165,250,0.3)',
            borderRadius: 6,
            border: '1px solid rgba(255,255,255,0.2)',
          }}>
            <Text style={{ color: '#fff', fontSize: 12 }}>
              动画影视板 <strong>{staff.filter(s => s.board === 'animation' && s.status === 'active').length}</strong>人
            </Text>
          </div>
          <div style={{
            padding: '4px 12px',
            background: 'rgba(251,191,36,0.3)',
            borderRadius: 6,
            border: '1px solid rgba(255,255,255,0.2)',
          }}>
            <Text style={{ color: '#fff', fontSize: 12 }}>
              数字文旅板 <strong>{staff.filter(s => s.board === 'tourism' && s.status === 'active').length}</strong>人
            </Text>
          </div>
        </Space>
        <Space size={12}>
          <Select value={viewMode} onChange={setViewMode} style={{ width: 100, background: 'transparent' }}
            dropdownStyle={{ background: '#fff' }}
            className="schedule-view-select"
          >
            <Select.Option value="day">日</Select.Option>
            <Select.Option value="week">周</Select.Option>
            <Select.Option value="month">月</Select.Option>
            <Select.Option value="quarter">季度</Select.Option>
            <Select.Option value="year">年</Select.Option>
          </Select>
          <Select value={boardFilter} onChange={setBoardFilter} style={{ width: 130 }}
            dropdownStyle={{ background: '#fff' }}
          >
            <Select.Option value="all">全部板块</Select.Option>
            <Select.Option value="animation">动画影视板</Select.Option>
            <Select.Option value="tourism">数字文旅板</Select.Option>
          </Select>
          <Select value={deptFilter} onChange={setDeptFilter} style={{ width: 150 }}
            dropdownStyle={{ background: '#fff' }}
          >
            <Select.Option value="all">全部部门</Select.Option>
            {[...new Set(staff.map(s => s.dept2))].sort().map(d => (
              <Select.Option key={d} value={d}>{d}</Select.Option>
            ))}
          </Select>
          <Button
            icon={<FullscreenOutlined />}
            onClick={() => setFullscreen(!fullscreen)}
            style={{ background: 'rgba(255,255,255,0.15)', borderColor: 'rgba(255,255,255,0.3)', color: '#fff' }}
          />

          {/* 部门折叠控制 */}
          <Tooltip title="折叠所有部门">
            <Button
              icon={<MenuFoldOutlined />}
              onClick={collapseAllDepts}
              style={{ background: 'rgba(255,255,255,0.15)', borderColor: 'rgba(255,255,255,0.3)', color: '#fff' }}
            />
          </Tooltip>
          <Tooltip title="展开所有部门">
            <Button
              icon={<MenuUnfoldOutlined />}
              onClick={expandAllDepts}
              style={{ background: 'rgba(255,255,255,0.15)', borderColor: 'rgba(255,255,255,0.3)', color: '#fff' }}
            />
          </Tooltip>

          <Upload accept=".xlsx,.xls,.csv" customRequest={handleImport} showUploadList={false}>
            <Button icon={<UploadOutlined />} style={{
              background: 'rgba(255,255,255,0.9)',
              borderColor: 'transparent',
              color: '#1e3a5f',
              fontWeight: 500,
            }}>
              导入
            </Button>
          </Upload>

          {/* 批量排期按钮 */}
          {isEditMode && (
            <Tooltip title="为多人同时创建排期">
              <Button
                icon={<TeamOutlined />}
                onClick={handleOpenBatchModal}
                style={{
                  background: 'rgba(82,196,26,0.9)',
                  borderColor: '#52c41a',
                  color: '#fff',
                }}
              >
                批量排期
              </Button>
            </Tooltip>
          )}
          <Button icon={<DownloadOutlined />} onClick={handleExport}
            style={{ background: 'rgba(255,255,255,0.15)', borderColor: 'rgba(255,255,255,0.3)', color: '#fff' }}
          >
            导出
          </Button>

          {/* 冲突警告按钮 */}
          <Tooltip title={`发现 ${conflicts.length} 处任务冲突`}>
            <Badge count={conflicts.length} size="small" offset={[8, -4]}>
              <Button
                icon={conflicts.length > 0 ? <WarningOutlined /> : <ExclamationCircleOutlined />}
                onClick={() => setConflictModalOpen(true)}
                style={{
                  background: conflicts.length > 0 ? 'rgba(245,34,45,0.9)' : 'rgba(255,255,255,0.15)',
                  borderColor: conflicts.length > 0 ? '#f5222d' : 'rgba(255,255,255,0.3)',
                  color: '#fff'
                }}
              >
                冲突检测
              </Button>
            </Badge>
          </Tooltip>

          {isEditMode && (
            <Button type="primary" icon={<PlusOutlined />} onClick={handleNewAssignment}
              style={{ background: '#52c41a', borderColor: '#52c41a', fontWeight: 500 }}
            >
              新建排期
            </Button>
          )}
        </Space>
      </div>

      <Card style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', margin: fullscreen ? 0 : undefined }}
        bodyStyle={{ padding: 0, flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
      >
        {/* 时间轴导航 */}
        <div style={{
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          padding: '10px 16px', borderBottom: '1px solid #e8e8e8', background: '#fafafa',
          flexWrap: 'wrap', gap: 8,
        }}>
          <Space wrap>
            <Text type="secondary" style={{ fontSize: 12 }}>快捷:</Text>
            <Tooltip title="上季度">
              <Button size="small" icon={<LeftOutlined />} onClick={() => handleQuickJump('prev-quarter')} />
            </Tooltip>
            <Tooltip title="本季度">
              <Button size="small" type="primary" ghost icon={<CalendarOutlined />} onClick={() => handleQuickJump('this-quarter')}>季度</Button>
            </Tooltip>
            <Tooltip title="下季度">
              <Button size="small" icon={<RightOutlined />} onClick={() => handleQuickJump('next-quarter')} />
            </Tooltip>

            <span style={{ width: 1, height: 20, background: '#d9d9d9', margin: '0 4px' }} />

            <Tooltip title="上半年">
              <Button size="small" icon={<LeftOutlined />} onClick={() => handleQuickJump('prev-half')} />
            </Tooltip>
            <Tooltip title="本半年">
              <Button size="small" type="primary" ghost icon={<CalendarOutlined />} onClick={() => handleQuickJump('this-half')}>半年</Button>
            </Tooltip>
            <Tooltip title="下半年">
              <Button size="small" icon={<RightOutlined />} onClick={() => handleQuickJump('next-half')} />
            </Tooltip>

            <span style={{ width: 1, height: 20, background: '#d9d9d9', margin: '0 4px' }} />

            <Tooltip title="去年">
              <Button size="small" icon={<FastBackwardOutlined />} onClick={() => handleQuickJump('prev-year')} />
            </Tooltip>
            <Tooltip title="今年">
              <Button size="small" type="primary" ghost icon={<CalendarOutlined />} onClick={() => handleQuickJump('this-year')}>今年</Button>
            </Tooltip>
            <Tooltip title="明年">
              <Button size="small" icon={<FastForwardOutlined />} onClick={() => handleQuickJump('next-year')} />
            </Tooltip>

            <span style={{ width: 1, height: 20, background: '#d9d9d9', margin: '0 4px' }} />

            <Button icon={<LeftOutlined />} onClick={goToPrevPeriod} size="small">上期</Button>
            <Button onClick={goToToday} size="small" type="primary" ghost>今日</Button>
            <Button onClick={goToNextPeriod} size="small">下期<RightOutlined /></Button>
          </Space>
          <Text strong style={{ fontSize: 13, color: '#1890ff' }}>
            {currentDateRange.start} ~ {currentDateRange.end}
          </Text>
          {/* 横向滚动条滑块 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 200 }}>
            <Text type="secondary" style={{ fontSize: 11, whiteSpace: 'nowrap' }}>横向:</Text>
            <Slider
              min={0}
              max={Math.max(0, daysBetween(TIMELINE_START, TIMELINE_END) - daysInView)}
              value={scrollOffset}
              onChange={setScrollOffset}
              style={{ flex: 1, minWidth: 120 }}
              tooltip={{ formatter: (v: number) => v !== undefined ? dayjs(TIMELINE_START).add(v, 'day').format('YYYY-MM-DD') : '' }}
            />
          </div>
          <Text type="secondary" style={{ fontSize: 11 }}>
            {isEditMode && <Tag color="orange" style={{ marginRight: 8 }}>编辑模式</Tag>}
          </Text>
        </div>

        {/* 表头区域 - 优化设计 */}
        <div style={{ flexShrink: 0, display: 'flex', borderBottom: '2px solid #1890ff', background: 'linear-gradient(180deg, #fafafa 0%, #f5f5f5 100%)' }}>
          {/* 人员列 */}
          <div style={{
            width: 200, flexShrink: 0, padding: '8px',
            borderRight: '2px solid #1890ff', position: 'sticky', left: 0, zIndex: 20,
            background: 'linear-gradient(180deg, #fafafa 0%, #e8e8e8 100%)',
          }}>
            <div style={{
              fontSize: 12, fontWeight: 600, color: '#1e3a5f', textAlign: 'center',
              display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            }}>
              <CalendarOutlined style={{ color: '#1890ff' }} />
              人员 / 日期
            </div>
          </div>

          {/* 时间轴区域 */}
          <div ref={headerScrollRef} style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
            {/* 年份层 - 使用 YEAR_COLORS 实现不同年份不同颜色 */}
            <div style={{ display: 'flex', height: 28, borderBottom: '1px solid #e8e8e8', position: 'relative' }}>
              {yearLabels.map((y) => {
                const colors = YEAR_COLORS[y.year] || { bg: 'linear-gradient(135deg, #8c8c8c 0%, #595959 100%)', text: '#fff', border: '#434343' };
                return (
                  <div key={y.year} style={{
                    position: 'absolute',
                    left: y.startPos,
                    width: y.width,
                    height: '100%',
                    background: colors.bg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: colors.text,
                    fontSize: 13,
                    fontWeight: 700,
                    borderLeft: `3px solid ${colors.border}`,
                    boxShadow: 'inset 0 -2px 4px rgba(0,0,0,0.15), 0 2px 4px rgba(0,0,0,0.1)',
                    textShadow: '0 1px 2px rgba(0,0,0,0.2)',
                    cursor: 'default',
                    userSelect: 'none',
                    letterSpacing: 1,
                  }}>
                    {y.year}年
                  </div>
                );
              })}
            </div>

            {/* 月份层 */}
            <div style={{ display: 'flex', height: 22, borderBottom: '1px solid #f0f0f0', position: 'relative' }}>
              {monthLabels.map((m, idx) => {
                const isCurrentMonth = m.month === new Date().getMonth() + 1 && m.year === new Date().getFullYear();
                return (
                  <div key={`${m.year}-${m.month}`} style={{
                    position: 'absolute',
                    left: m.startPos,
                    width: m.width,
                    height: '100%',
                    background: isCurrentMonth ? 'linear-gradient(180deg, #e6f7ff 0%, #bae0ff 100%)' : '#fafafa',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderLeft: idx > 0 ? '1px solid #d9d9d9' : undefined,
                    fontSize: 11,
                    fontWeight: isCurrentMonth ? 700 : 500,
                    color: isCurrentMonth ? '#1890ff' : '#444',
                  }}>
                    {m.label}
                  </div>
                );
              })}
            </div>

            {/* 日期层 - 星期 */}
            <div style={{ display: 'flex', height: 30, position: 'relative', background: '#fff' }}>
              {dateLabels.map((item) => {
                const isCurrentDate = item.date === formatDate(new Date());
                return (
                  <div key={item.date} style={{
                    width: item.width,
                    minWidth: item.width,
                    flexShrink: 0,
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderLeft: '1px solid #e8e8e8',
                    background: item.isToday
                      ? 'linear-gradient(180deg, #1890ff 0%, #40a9ff 100%)'
                      : item.isWeekend
                        ? 'linear-gradient(180deg, #fafafa 0%, #f0f0f0 100%)'
                        : item.isHoliday
                          ? 'linear-gradient(180deg, #fff7e6 0%, #ffe7ba 100%)'
                          : 'linear-gradient(180deg, #fff 0%, #fafafa 100%)',
                    color: item.isToday ? '#fff' : item.isWeekend ? '#999' : '#333',
                    fontSize: viewMode === 'year' ? 9 : viewMode === 'month' ? 11 : 10,
                    fontWeight: item.isToday ? 700 : item.isMonthStart ? 600 : 400,
                    boxShadow: item.isToday ? '0 2px 8px rgba(24,144,255,0.3)' : 'none',
                    position: 'relative',
                    transition: 'all 0.2s ease',
                  }}>
                    {item.isToday && (
                      <div style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        right: 0,
                        height: 3,
                        background: '#fff',
                        opacity: 0.8,
                      }} />
                    )}
                    {item.label && (
                      <span style={{ fontWeight: item.isToday || item.isMonthStart ? 700 : 500 }}>
                        {item.label}
                      </span>
                    )}
                    {item.dayLabel && (
                      <span style={{
                        fontSize: 8,
                        color: item.isToday ? 'rgba(255,255,255,0.9)' : item.isHoliday ? '#d46b08' : '#bbb',
                        fontWeight: 500,
                      }}>
                        {item.dayLabel}
                      </span>
                    )}
                    {viewMode === 'month' && (
                      <span style={{
                        fontSize: 8,
                        color: item.isToday ? 'rgba(255,255,255,0.8)' : item.isWeekend ? '#bbb' : '#999'
                      }}>
                        {item.dayOfWeek}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 内容区域 */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          style={{ flex: 1, overflow: 'auto', position: 'relative', overflowX: 'hidden' }}
        >
          {/* 左侧固定人名遮罩层 - 防止任务条覆盖 */}
          <div style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: 202,
            bottom: 0,
            zIndex: 20,
            background: 'linear-gradient(90deg, #fff 0%, rgba(255,255,255,0.95) 100%)',
            boxShadow: '4px 0 12px rgba(0,0,0,0.08)',
            pointerEvents: 'none',
          }} />
          {/* 今日红线 */}
          {todayPosition >= 0 && (
            <div style={{
              position: 'absolute',
              left: todayPosition,
              top: 0,
              bottom: 0,
              width: 2,
              background: '#f5222d',
              zIndex: 25,
              pointerEvents: 'none',
            }}>
              <div style={{
                position: 'absolute',
                top: 0,
                left: -4,
                width: 10,
                height: 10,
                borderRadius: '50%',
                background: '#f5222d',
              }} />
            </div>
          )}

          {groupedStaff.map((group) => {
            const isCollapsed = collapsedDepts.has(group.dept);
            return (
              <React.Fragment key={group.dept}>
                {/* 部门行 - 可折叠 */}
                <div style={{
                  display: 'flex',
                  background: isCollapsed
                    ? 'linear-gradient(90deg, #f5f5f5 0%, #e8e8e8 50%, #f5f5f5 100%)'
                    : 'linear-gradient(90deg, #e6f7ff 0%, #bae0ff 50%, #e6f7ff 100%)',
                  borderBottom: '1px solid #91d5ff',
                  boxShadow: '0 1px 2px rgba(24,144,255,0.08)',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                }}
                onClick={() => toggleDeptCollapse(group.dept)}
                >
                  <div style={{
                    width: 200, flexShrink: 0, padding: '10px 12px', fontWeight: 600,
                    position: 'sticky', left: 0, zIndex: 15,
                    background: isCollapsed
                      ? 'linear-gradient(135deg, #bfbfbf 0%, #8c8c8c 100%)'
                      : 'linear-gradient(135deg, #1890ff 0%, #40a9ff 100%)',
                    borderRight: '2px solid #fff',
                    display: 'flex', alignItems: 'center', gap: 8,
                    boxShadow: '2px 0 8px rgba(24,144,255,0.2)',
                    transition: 'all 0.2s ease',
                  }}>
                    {/* 折叠/展开图标 */}
                    <div style={{
                      width: 24,
                      height: 24,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: 'rgba(255,255,255,0.2)',
                      borderRadius: 4,
                      transition: 'transform 0.2s ease',
                      transform: isCollapsed ? 'rotate(-90deg)' : 'rotate(0deg)',
                    }}>
                      <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                        <path d="M4 2L8 6L4 10" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    </div>
                    <Text strong style={{ color: '#fff', fontSize: 13 }}>{group.dept}</Text>
                    <div style={{
                      marginLeft: 'auto',
                      padding: '2px 8px',
                      background: 'rgba(255,255,255,0.25)',
                      borderRadius: 10,
                      fontSize: 11,
                      color: '#fff',
                      fontWeight: 600,
                    }}>
                      {group.members.length}人
                    </div>
                  </div>
                  <div style={{ flex: 1, height: 32, position: 'relative' }}>
                    {dateLabels.map((item, idx) => (
                      <div key={item.date} style={{
                        position: 'absolute',
                        left: idx * COLUMN_WIDTH[viewMode],
                        width: COLUMN_WIDTH[viewMode],
                        height: '100%',
                        borderLeft: item.isMonthStart ? '1px solid #d9d9d9' : undefined,
                        background: item.isToday ? 'rgba(24, 144, 255, 0.05)' : undefined,
                      }} />
                    ))}
                  </div>
                </div>

                {/* 人员行 - 仅在部门展开时显示 */}
                {!isCollapsed && group.members.map((member) => {
                    const memberAssignments = assignments.filter(a => a.staffId === member.id);
                    return (
                      <div key={member.id} style={{
                        display: 'flex',
                        borderBottom: '1px solid #f0f0f0',
                        minHeight: ROW_HEIGHT,
                        background: member.board === 'tourism' ? 'linear-gradient(90deg, #fffbe6 0%, #fff 100%)' : '#fff',
                        transition: 'background 0.2s ease',
                      }}>
                        {/* 人员名称列 */}
                        <div style={{
                          width: 200, flexShrink: 0, padding: '8px 12px',
                          borderRight: '2px solid #f0f0f0', position: 'sticky', left: 0, zIndex: 10,
                          background: member.board === 'tourism'
                            ? 'linear-gradient(135deg, #fffbe6 0%, #fff9db 100%)'
                            : 'linear-gradient(180deg, #fff 0%, #fafafa 100%)',
                          display: 'flex', alignItems: 'center', gap: 8,
                          boxShadow: '2px 0 4px rgba(0,0,0,0.04)',
                        }}>
                          <Tag
                            color={member.staffType === 'ceo' ? 'gold' : member.staffType === 'management' ? 'blue' : member.staffType === 'technical' ? 'green' : 'orange'}
                            style={{ fontSize: 9, padding: '0 4px', margin: 0, borderRadius: 4 }}
                          >
                            {member.staffType === 'ceo' ? 'CEO' : member.staffType === 'management' ? '管' : member.staffType === 'technical' ? '技' : '商'}
                          </Tag>
                          <Text style={{ fontSize: 12, fontWeight: 500, color: '#1e3a5f' }}>{member.name}</Text>
                          {member.board === 'tourism' && (
                            <div style={{
                              marginLeft: 'auto',
                              width: 6,
                              height: 6,
                              borderRadius: '50%',
                              background: '#faad14',
                              boxShadow: '0 0 4px rgba(250,173,20,0.5)',
                            }} />
                          )}
                        </div>

                        {/* 任务区域 */}
                        <div style={{
                          flex: 1,
                          position: 'relative',
                          minHeight: ROW_HEIGHT,
                          overflow: 'hidden',
                        }}>
                          {/* 背景网格 */}
                          {dateLabels.map((item, idx) => (
                            <div key={item.date} style={{
                              position: 'absolute',
                              left: idx * COLUMN_WIDTH[viewMode],
                              width: COLUMN_WIDTH[viewMode],
                              height: '100%',
                              borderLeft: '1px solid #f5f5f5',
                              background: item.isToday ? 'rgba(24, 144, 255, 0.05)' : item.isWeekend ? 'rgba(0, 0, 0, 0.02)' : item.isHoliday ? 'rgba(255, 215, 0, 0.05)' : undefined,
                            }} />
                          ))}

                          {/* 可点击的格子区域（编辑模式） */}
                          {isEditMode && dateLabels.map((item) => {
                            const existingTasks = getStaffDayTasks(member.id, item.date);
                            return (
                              <div
                                key={`cell-${item.date}`}
                                onClick={() => handleCellClick(member.id, item.date, existingTasks[0])}
                                style={{
                                  position: 'absolute',
                                  left: dateLabels.indexOf(item) * COLUMN_WIDTH[viewMode],
                                  width: COLUMN_WIDTH[viewMode],
                                  height: '100%',
                                  cursor: 'pointer',
                                  zIndex: 5,
                                }}
                              />
                            );
                          })}

                          {/* 任务条 - 支持同日多任务堆叠显示 */}
                          {memberAssignments.map((assignment, assignIdx) => {
                            const project = getProject(assignment.projectId);
                            const barStyle = getTaskBarStyle(assignment, member.id);
                            if (!barStyle) return null;

                            // 检查该日期是否有其他任务（用于堆叠显示）
                            const stackInfo = getTaskStackInfo(memberAssignments, barStyle.left >= 0 ?
                              dayjs(TIMELINE_START).add(scrollOffset + Math.floor(barStyle.left / COLUMN_WIDTH[viewMode]), 'day').format('YYYY-MM-DD')
                              : assignment.taskStart);

                            const hasMultipleTasks = stackInfo.length > 1;
                            const currentStackInfo = stackInfo.find(s => s.task.id === assignment.id);
                            const stackIndex = stackInfo.findIndex(s => s.task.id === assignment.id);

                            const isDraggingThis = dragging?.assignmentId === assignment.id;
                            const previewStart = isDraggingThis && dragPreview ? dragPreview.start : assignment.taskStart;
                            const previewEnd = isDraggingThis && dragPreview ? dragPreview.end : assignment.taskEnd;

                            const previewStartOffset = daysBetween(TIMELINE_START, previewStart) - scrollOffset;
                            const previewEndOffset = daysBetween(TIMELINE_START, previewEnd) - scrollOffset;
                            const previewLeft = previewStartOffset * COLUMN_WIDTH[viewMode];
                            const previewWidth = (previewEndOffset - previewStartOffset) * COLUMN_WIDTH[viewMode];

                            const projectColor = project?.colorTag || '#1890ff';

                            // 堆叠时的条形高度
                            const barHeight = hasMultipleTasks ? Math.max(14, 26 * (currentStackInfo?.heightPercent || 100) / 100) : 32;
                            const barTop = hasMultipleTasks ? ((ROW_HEIGHT - 4) * (currentStackInfo?.topPercent || 0) / 100) + 2 : (ROW_HEIGHT - 32) / 2;

                            // 构建增强的提示信息
                            const tooltipContent = hasMultipleTasks ? (
                              <div style={{ minWidth: 220 }}>
                                <div style={{ fontWeight: 'bold', marginBottom: 6, color: '#1890ff' }}>
                                  📊 {dayjs().format('MM-DD')} 工时分配
                                </div>
                                {stackInfo.map((s, i) => {
                                  const p = getProject(s.task.projectId);
                                  return (
                                    <div key={s.task.id} style={{
                                      padding: '4px 6px',
                                      marginBottom: 4,
                                      background: i === stackIndex ? `${p?.colorTag || '#1890ff'}22` : '#f5f5f5',
                                      borderRadius: 4,
                                      borderLeft: `3px solid ${p?.colorTag || '#1890ff'}`,
                                    }}>
                                      <div style={{ fontSize: 11, fontWeight: 600, color: p?.colorTag || '#1890ff' }}>
                                        {p?.name}
                                      </div>
                                      <div style={{ fontSize: 10, color: '#666' }}>
                                        {s.task.workRole} · <strong>{s.task.dailyHours}h</strong> ({s.percentage})
                                      </div>
                                    </div>
                                  );
                                })}
                                <div style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed #ddd', fontSize: 10, color: '#666' }}>
                                  总计：<strong>{stackInfo.reduce((sum, s) => sum + s.task.dailyHours, 0)}h</strong>
                                </div>
                                <div style={{ color: '#1890ff', marginTop: 6, fontSize: 11 }}>点击查看详情 · 双击快速编辑</div>
                              </div>
                            ) : (
                              <div style={{ minWidth: 180 }}>
                                <div style={{ fontWeight: 'bold', marginBottom: 6, color: projectColor }}>{project?.name}</div>
                                <div style={{ fontSize: 11 }}>角色：{assignment.workRole}</div>
                                <div style={{ fontSize: 11 }}>内容：{assignment.taskContent}</div>
                                <div style={{ fontSize: 11, marginTop: 4 }}>
                                  <span style={{ color: '#52c41a' }}>{assignment.taskStart}</span>
                                  <span style={{ margin: '0 4px', color: '#999' }}>→</span>
                                  <span style={{ color: '#f5222d' }}>{assignment.taskEnd}</span>
                                </div>
                                <div style={{ fontSize: 11, marginTop: 4, color: '#666' }}>
                                  每日 <strong>{assignment.dailyHours}h</strong> | 总计 <strong>{assignment.totalHours}h</strong>
                                </div>
                                <div style={{ color: '#1890ff', marginTop: 6, fontSize: 11 }}>点击查看详情 · 双击快速编辑</div>
                              </div>
                            );

                            return (
                              <Tooltip
                                key={assignment.id}
                                title={tooltipContent}
                                placement="top"
                              >
                                <div
                                  style={{
                                    position: 'absolute',
                                    left: isDraggingThis ? previewLeft : barStyle.left,
                                    width: isDraggingThis ? previewWidth : barStyle.width,
                                    height: barHeight,
                                    top: isDraggingThis ? (ROW_HEIGHT - 32) / 2 : barTop,
                                    background: `linear-gradient(135deg, ${projectColor} 0%, ${projectColor}dd 100%)`,
                                    borderRadius: hasMultipleTasks ? 3 : 8,
                                    cursor: isEditMode ? 'grab' : 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    padding: '0 8px',
                                    boxShadow: `0 2px 8px ${projectColor}40`,
                                    opacity: isDraggingThis ? 0.8 : hasMultipleTasks ? 0.95 : 1,
                                    transition: dragging ? 'none' : 'all 0.2s',
                                    zIndex: hasMultipleTasks ? 10 + stackIndex : 10,
                                    border: '1px solid rgba(255,255,255,0.2)',
                                    marginLeft: hasMultipleTasks ? 2 : 0,
                                  }}
                                  onClick={() => { setSelectedAssignment(assignment); setDrawerOpen(true); }}
                                  onDoubleClick={() => isEditMode && handleEditAssignment(assignment)}
                                >
                                  {/* 高光效果 */}
                                  <div style={{
                                    position: 'absolute',
                                    top: 1,
                                    left: 2,
                                    right: 2,
                                    height: hasMultipleTasks ? 4 : 8,
                                    background: 'linear-gradient(180deg, rgba(255,255,255,0.35) 0%, rgba(255,255,255,0) 100%)',
                                    borderRadius: hasMultipleTasks ? '2px 2px 0 0' : '6px 6px 0 0',
                                    pointerEvents: 'none',
                                  }} />

                                  {/* 拖拽手柄 - 开始 */}
                                  {isEditMode && (
                                    <div
                                      style={{
                                        position: 'absolute',
                                        left: 0,
                                        top: 0,
                                        bottom: 0,
                                        width: hasMultipleTasks ? 8 : 14,
                                        cursor: 'ew-resize',
                                        background: 'rgba(0,0,0,0.25)',
                                        borderRadius: hasMultipleTasks ? '3px 0 0 3px' : '8px 0 0 8px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                      }}
                                      onMouseDown={(e) => handleDragStart(e, assignment, 'start')}
                                    >
                                      {!hasMultipleTasks && <DragOutlined style={{ fontSize: 10, color: '#fff' }} />}
                                    </div>
                                  )}

                                  {/* 内容 */}
                                  <Text style={{
                                    color: '#fff',
                                    fontSize: hasMultipleTasks ? 9 : 11,
                                    fontWeight: 600,
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    flex: 1,
                                    textAlign: 'center',
                                    textShadow: '0 1px 2px rgba(0,0,0,0.2)',
                                  }}>
                                    {hasMultipleTasks ? `${assignment.dailyHours}h` : assignment.workRole}
                                  </Text>

                                  {/* 拖拽手柄 - 结束 */}
                                  {isEditMode && (
                                    <div
                                      style={{
                                        position: 'absolute',
                                        right: 0,
                                        top: 0,
                                        bottom: 0,
                                        width: hasMultipleTasks ? 6 : 12,
                                        cursor: 'ew-resize',
                                        background: 'rgba(0,0,0,0.2)',
                                        borderRadius: hasMultipleTasks ? '0 3px 3px 0' : '0 6px 6px 0',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                      }}
                                      onMouseDown={(e) => handleDragStart(e, assignment, 'end')}
                                    />
                                  )}

                                  {/* 中间拖拽区域 */}
                                  {isEditMode && (
                                    <div
                                      style={{
                                        position: 'absolute',
                                        left: hasMultipleTasks ? 8 : 12,
                                        right: hasMultipleTasks ? 6 : 12,
                                        top: 0,
                                        bottom: 0,
                                        cursor: 'move',
                                      }}
                                      onMouseDown={(e) => handleDragStart(e, assignment, 'move')}
                                    />
                                  )}
                                </div>
                              </Tooltip>
                            );
                          })}

                          {/* 无任务时显示提示 */}
                          {memberAssignments.length === 0 && !isEditMode && (
                            <div style={{
                              position: 'absolute',
                              left: 0,
                              right: 0,
                              top: '50%',
                              transform: 'translateY(-50%)',
                              textAlign: 'center',
                              color: '#ccc',
                              fontSize: 11,
                            }}>
                              暂无排期
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
              </React.Fragment>
            );
          })}
        </div>

        {/* 图例和纵向滚动条 */}
        <div style={{ display: 'flex', alignItems: 'center', borderTop: '1px solid #e8e8e8', background: '#fafafa' }}>
          {/* 图例 */}
          <div style={{
            padding: '10px 16px', flex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8,
          }}>
            <Space size={16} wrap>
              <Space size={4}>
                <div style={{ width: 10, height: 10, background: '#fafafa', border: '1px solid #d9d9d9', borderRadius: 2 }} />
                <Text type="secondary" style={{ fontSize: 11 }}>空闲</Text>
              </Space>
              <Space size={4}>
                <div style={{ width: 10, height: 10, background: '#f6ffed', borderRadius: 2 }} />
                <Text type="secondary" style={{ fontSize: 11 }}>正常</Text>
              </Space>
              <Space size={4}>
                <div style={{ width: 10, height: 10, background: '#f5f5f5', borderRadius: 2 }} />
                <Text type="secondary" style={{ fontSize: 11 }}>周末(休)</Text>
              </Space>
              <Space size={4}>
                <div style={{ width: 10, height: 10, background: '#fff7e6', borderRadius: 2 }} />
                <Text type="secondary" style={{ fontSize: 11 }}>节假日(假)</Text>
              </Space>
              <Space size={4}>
                <div style={{ width: 10, height: 10, background: '#e6f7ff', borderRadius: 2 }} />
                <Text type="secondary" style={{ fontSize: 11 }}>今日</Text>
              </Space>
            </Space>
            <Text type="secondary" style={{ fontSize: 10 }}>
              {isEditMode ? <><FormOutlined style={{ color: '#fa8c16' }} /> 编辑模式：点击格子直接新建/编辑</> : '点击任务查看详情 · 双击编辑 · 拖拽调整'}
            </Text>
          </div>
          {/* 纵向滚动条滑块 */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px', borderLeft: '1px solid #e8e8e8' }}>
            <Text type="secondary" style={{ fontSize: 11, writingMode: 'vertical-rl' }}>纵向</Text>
            <Slider
              min={0}
              max={100}
              value={verticalScrollOffset}
              onChange={setVerticalScrollOffset}
              style={{ height: 80 }}
              tooltip={{ formatter: (v) => `${v}%` }}
            />
          </div>
        </div>
      </Card>

      {/* 排期详情抽屉 */}
      <Drawer
        title="任务详情"
        placement="right"
        width={420}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        extra={
          isEditMode && selectedAssignment && (
            <Space>
              <Button icon={<EditOutlined />} onClick={() => { handleEditAssignment(selectedAssignment); setDrawerOpen(false); }}>编辑</Button>
              <Popconfirm title="确定删除此排期？" onConfirm={() => handleDeleteAssignment(selectedAssignment.id)}>
                <Button danger>删除</Button>
              </Popconfirm>
            </Space>
          )
        }
      >
        {selectedAssignment && (
          <>
            <div style={{ marginBottom: 16 }}>
              <Tag color={getProject(selectedAssignment.projectId)?.colorTag} style={{ fontSize: 14, padding: '4px 12px' }}>
                {getProject(selectedAssignment.projectId)?.name}
              </Tag>
            </div>
            <Descriptions column={1} bordered size="small">
              <Descriptions.Item label="人员">{staff.find(s => s.id === selectedAssignment.staffId)?.name || '-'}</Descriptions.Item>
              <Descriptions.Item label="工作环节">{selectedAssignment.workRole}</Descriptions.Item>
              <Descriptions.Item label="任务内容">{selectedAssignment.taskContent}</Descriptions.Item>
              <Descriptions.Item label="开始时间">
                <Space>
                  {selectedAssignment.taskStart}
                  <Tag color={dayjs(selectedAssignment.taskStart).isBefore(dayjs(), 'day') ? 'red' : 'green'}>
                    {dayjs(selectedAssignment.taskStart).isBefore(dayjs(), 'day') ? '已过期' : '未开始'}
                  </Tag>
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="结束时间">
                <Space>
                  {selectedAssignment.taskEnd}
                  <Tag color={dayjs(selectedAssignment.taskEnd).isBefore(dayjs(), 'day') ? 'red' : 'blue'}>
                    {dayjs(selectedAssignment.taskEnd).isBefore(dayjs(), 'day') ? '已结束' : '进行中'}
                  </Tag>
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="工期">
                {dayjs(selectedAssignment.taskEnd).diff(dayjs(selectedAssignment.taskStart), 'day') + 1}天
              </Descriptions.Item>
              <Descriptions.Item label="每日工时">{selectedAssignment.dailyHours}h</Descriptions.Item>
              <Descriptions.Item label="总工时">{selectedAssignment.totalHours}h</Descriptions.Item>
              <Descriptions.Item label="阶段">
                <Tag>{selectedAssignment.phase === 'pre' ? '前期' : selectedAssignment.phase === 'production' ? '制作' : selectedAssignment.phase === 'post' ? '后期' : '交付'}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="人员性质">
                <Tag color={selectedAssignment.staffNature === 'internal' ? 'blue' : 'orange'}>
                  {selectedAssignment.staffNature === 'internal' ? '内部' : '外包'}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="备注">{selectedAssignment.note || '-'}</Descriptions.Item>
            </Descriptions>
          </>
        )}
      </Drawer>

      {/* 排期编辑弹窗 */}
      <Modal
        title={
          <Space>
            <EditOutlined style={{ color: '#fa8c16' }} />
            {editingAssignment ? '编辑排期' : '新建排期'}
            {quickEditData && <Tag color="blue">快速新建</Tag>}
          </Space>
        }
        open={editModalOpen}
        onOk={handleSaveAssignment}
        onCancel={() => { setEditModalOpen(false); setQuickEditData(null); }}
        width={560}
        okText="保存"
        cancelText="取消"
      >
        <Form form={form} layout="vertical" style={{ marginTop: 16 }}>
          <Form.Item name="projectId" label="项目" rules={[{ required: true, message: '请选择项目' }]}>
            <Select showSearch placeholder="选择项目" size="large">
              {projects.map(p => <Select.Option key={p.id} value={p.id}>{p.name}</Select.Option>)}
            </Select>
          </Form.Item>
          <Form.Item name="staffId" label="人员" rules={[{ required: true, message: '请选择人员' }]}>
            <Select showSearch placeholder="选择人员" size="large">
              {staff.filter(s => s.status === 'active').map(s => (
                <Select.Option key={s.id} value={s.id}>{s.name} - {s.dept2}</Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item name="workRole" label="工作环节" rules={[{ required: true, message: '请输入工作环节' }]}>
            <Input placeholder="如：模型、动画、合成等" />
          </Form.Item>
          <Form.Item name="taskContent" label="任务内容" rules={[{ required: true, message: '请输入任务内容' }]}>
            <Input.TextArea rows={2} placeholder="具体任务描述" />
          </Form.Item>
          <Form.Item name="dateRange" label="时间范围" rules={[{ required: true, message: '请选择时间' }]}>
            <RangePicker style={{ width: '100%' }} />
          </Form.Item>
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item name="dailyHours" label="每日工时" rules={[{ required: true, message: '请输入每日工时' }]} style={{ flex: 1 }}>
              <InputNumber min={0.5} max={24} step={0.5} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="phase" label="阶段" style={{ flex: 1 }}>
              <Select>
                <Select.Option value="pre">前期</Select.Option>
                <Select.Option value="production">制作</Select.Option>
                <Select.Option value="post">后期</Select.Option>
                <Select.Option value="delivery">交付</Select.Option>
              </Select>
            </Form.Item>
            <Form.Item name="staffNature" label="人员性质" style={{ flex: 1 }}>
              <Select>
                <Select.Option value="internal">内部</Select.Option>
                <Select.Option value="outsource">外包</Select.Option>
              </Select>
            </Form.Item>
          </Space>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} placeholder="可选" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 任务冲突详情弹窗 */}
      <Modal
        title={
          <Space>
            <WarningOutlined style={{ color: conflicts.length > 0 ? '#f5222d' : '#52c41a' }} />
            <span>任务冲突检测</span>
            <Tag color={conflicts.length > 0 ? 'red' : 'success'}>
              {conflicts.length === 0 ? '无冲突' : `${conflicts.length} 处冲突`}
            </Tag>
          </Space>
        }
        open={conflictModalOpen}
        onCancel={() => setConflictModalOpen(false)}
        footer={[
          <Button key="close" onClick={() => setConflictModalOpen(false)}>关闭</Button>
        ]}
        width={700}
      >
        {conflicts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px 0' }}>
            <ExclamationCircleOutlined style={{ fontSize: 48, color: '#52c41a', marginBottom: 16 }} />
            <Title level={4} style={{ color: '#52c41a' }}>恭喜！</Title>
            <Text type="secondary">当前排期暂无任务冲突，所有人员的工作量分配合理。</Text>
          </div>
        ) : (
          <div style={{ marginTop: 16 }}>
            <Alert
              message="冲突说明"
              description="以下人员的任务存在时间重叠或日工时超过8小时，请检查并调整排期。"
              type="warning"
              showIcon
              style={{ marginBottom: 16 }}
            />
            <div style={{ maxHeight: 400, overflowY: 'auto' }}>
              {conflicts.map((conflict, index) => (
                <Card
                  key={conflict.staffId}
                  size="small"
                  style={{ marginBottom: 12 }}
                  title={
                    <Space>
                      <UserOutlined />
                      <Text strong>{conflict.staffName}</Text>
                      <Tag color="red">冲突</Tag>
                    </Space>
                  }
                  extra={
                    <Space>
                      <Text type="secondary" style={{ fontSize: 11 }}>
                        重叠: {conflict.overlapStart} ~ {conflict.overlapEnd} ({conflict.overlapDays}天)
                      </Text>
                    </Space>
                  }
                >
                  <Space direction="vertical" style={{ width: '100%' }}>
                    {conflict.assignments.map(assignment => {
                      const project = getProject(assignment.projectId);
                      return (
                        <div key={assignment.id} style={{
                          padding: '8px 12px',
                          background: '#fafafa',
                          borderRadius: 4,
                          border: '1px solid #e8e8e8'
                        }}>
                          <Space style={{ width: '100%', justifyContent: 'space-between' }}>
                            <Space>
                              <Tag color={project?.colorTag || '#1890ff'}>
                                {project?.name || '未知项目'}
                              </Tag>
                              <Text>{assignment.workRole}</Text>
                            </Space>
                            <Space>
                              <Tag color={assignment.dailyHours > 8 ? 'red' : 'blue'}>
                                {assignment.dailyHours}h/天
                              </Tag>
                              <Text type="secondary" style={{ fontSize: 11 }}>
                                {assignment.taskStart} ~ {assignment.taskEnd}
                              </Text>
                            </Space>
                          </Space>
                          <Text type="secondary" style={{ fontSize: 11, display: 'block', marginTop: 4 }}>
                            总工时: {assignment.totalHours}h | 阶段: {assignment.phase === 'pre' ? '前期' : assignment.phase === 'production' ? '制作' : assignment.phase === 'post' ? '后期' : '交付'}
                          </Text>
                        </div>
                      );
                    })}
                  </Space>
                </Card>
              ))}
            </div>
            <Alert
              message="处理建议"
              description={
                <ul style={{ margin: '8px 0', paddingLeft: 20 }}>
                  <li>调整任务时间，避免时间重叠</li>
                  <li>减少每日工时，确保日工时不超过8小时</li>
                  <li>转移部分任务给其他空闲人员</li>
                  <li>拆分为多个阶段执行</li>
                </ul>
              }
              type="info"
              showIcon
              style={{ marginTop: 16 }}
            />
          </div>
        )}
      </Modal>

      {/* 批量排期弹窗 */}
      <Modal
        title={
          <Space>
            <TeamOutlined style={{ color: '#52c41a' }} />
            <span>批量排期</span>
            <Tag color="blue">一次性为多人创建排期</Tag>
          </Space>
        }
        open={batchModalOpen}
        onOk={handleBatchSubmit}
        onCancel={() => setBatchModalOpen(false)}
        width={600}
        okText="创建排期"
        cancelText="取消"
      >
        <Alert
          message="批量排期说明"
          description="选择一个项目和多个人员，设置统一的工作任务和时间范围，一次性完成多人排期创建。"
          type="info"
          showIcon
          style={{ marginBottom: 16, marginTop: 8 }}
        />
        <Form form={batchForm} layout="vertical">
          <Form.Item name="projectId" label="项目" rules={[{ required: true, message: '请选择项目' }]}>
            <Select showSearch placeholder="选择项目" size="large">
              {projects.map(p => <Select.Option key={p.id} value={p.id}>{p.name}</Select.Option>)}
            </Select>
          </Form.Item>
          <Form.Item name="staffIds" label="人员（多选）" rules={[{ required: true, message: '请选择至少一个人员' }]}>
            <Select
              mode="multiple"
              showSearch
              placeholder="选择人员（可多选）"
              size="large"
              filterOption={(input, option) =>
                (option?.children as unknown as string)?.toLowerCase().includes(input.toLowerCase())
              }
            >
              {staff.filter(s => s.status === 'active').map(s => (
                <Select.Option key={s.id} value={s.id}>{s.name} - {s.dept2}</Select.Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item name="workRole" label="工作环节" rules={[{ required: true, message: '请输入工作环节' }]}>
            <Input placeholder="如：模型、动画、合成等" />
          </Form.Item>
          <Form.Item name="taskContent" label="任务内容" rules={[{ required: true, message: '请输入任务内容' }]}>
            <Input.TextArea rows={2} placeholder="具体任务描述" />
          </Form.Item>
          <Form.Item name="dateRange" label="时间范围" rules={[{ required: true, message: '请选择时间' }]}>
            <RangePicker style={{ width: '100%' }} />
          </Form.Item>
          <Space style={{ width: '100%' }} size={16}>
            <Form.Item name="dailyHours" label="每日工时" rules={[{ required: true, message: '请输入每日工时' }]} style={{ flex: 1 }}>
              <InputNumber min={0.5} max={24} step={0.5} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="phase" label="阶段" style={{ flex: 1 }}>
              <Select>
                <Select.Option value="pre">前期</Select.Option>
                <Select.Option value="production">制作</Select.Option>
                <Select.Option value="post">后期</Select.Option>
                <Select.Option value="delivery">交付</Select.Option>
              </Select>
            </Form.Item>
            <Form.Item name="staffNature" label="人员性质" style={{ flex: 1 }}>
              <Select>
                <Select.Option value="internal">内部</Select.Option>
                <Select.Option value="outsource">外包</Select.Option>
              </Select>
            </Form.Item>
          </Space>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={2} placeholder="可选" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
