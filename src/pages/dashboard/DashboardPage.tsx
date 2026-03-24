import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { Card, Row, Col, Progress, Table, Tag, Button, Select, Space, Typography, Slider, Tooltip } from 'antd';
import {
  ProjectOutlined, TeamOutlined, ClockCircleOutlined, WarningOutlined,
  CheckCircleOutlined, FileTextOutlined, UpOutlined, DownOutlined
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { useAppStore } from '@/store';
import { formatDate } from '@/lib/calendar';
import { calcMonthSaturation } from '@/lib/hours';

const { Title, Text } = Typography;

export default function DashboardPage() {
  const {
    projects, staff, assignments, allocations, config, getDashboardStats,
  } = useAppStore();

  const [boardFilter, setBoardFilter] = useState<'all' | 'animation' | 'tourism'>('all');
  const [freeSlotDays, setFreeSlotDays] = useState<number>(30);
  const [heatmapScrollTop, setHeatmapScrollTop] = useState(0);
  const heatmapContainerRef = useRef<HTMLDivElement>(null);
  const heatmapBodyRef = useRef<HTMLDivElement>(null);

  const stats = useMemo(() => getDashboardStats(), [projects, staff, assignments, allocations]);

  const filteredProjects = useMemo(() => {
    if (boardFilter === 'all') return projects;
    return projects.filter(p => p.boardScope === boardFilter);
  }, [projects, boardFilter]);

  const delayedProjects = useMemo(() => {
    const today = new Date();
    return filteredProjects.filter(p => {
      if (p.confirmStatus !== 'confirmed') return false;
      const endDate = new Date(p.planEnd);
      return endDate < today && p.execStatus !== 'completed';
    });
  }, [filteredProjects]);

  const projectProgressData = useMemo(() => {
    return filteredProjects
      .filter(p => p.confirmStatus === 'confirmed')
      .sort((a, b) => b.progressPct - a.progressPct)
      .map(p => {
        const today = new Date();
        const endDate = new Date(p.planEnd);
        const startDate = new Date(p.planStart);
        const daysLeft = Math.ceil((endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
        const totalDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
        const pm = staff.find(s => s.id === p.pmId);
        return { ...p, daysLeft, totalDays, pmName: pm?.name || '-', isOverdue: daysLeft < 0 };
      });
  }, [filteredProjects, staff]);

  const heatmapData = useMemo(() => {
    const year = config.fiscalYear || 2026;
    const activeStaff = staff.filter(s => s.status === 'active');
    const filteredStaff = boardFilter === 'all'
      ? activeStaff
      : activeStaff.filter(s => s.board === boardFilter);

    return filteredStaff.map(s => {
      const monthlyData: number[] = [];
      for (let month = 1; month <= 12; month++) {
        const saturation = calcMonthSaturation(s.id, year, month, assignments, s);
        monthlyData.push(saturation);
      }
      return { ...s, monthlyData };
    });
  }, [staff, assignments, config.fiscalYear, boardFilter]);

  const freeSlotWarnings = useMemo(() => {
    const warnings: Array<{
      key: string; name: string; dept2: string; board: string;
      startDate: string; endDate: string; availableHours: number; slotDays: number;
      suggestedProjects: string[];
    }> = [];

    staff.filter(s => s.status === 'active').forEach(s => {
      const year = config.fiscalYear || 2026;
      const today = formatDate(new Date());
      const yearStart = `${year}-01-01`;
      const yearEnd = `${year}-12-31`;

      const staffAssignments = assignments.filter(a => a.staffId === s.id);
      const busyDates = new Set<string>();
      staffAssignments.forEach(a => {
        let current = new Date(a.taskStart > today ? a.taskStart : today);
        const endDate = new Date(a.taskEnd);
        while (current <= endDate && current <= new Date(yearEnd)) {
          busyDates.add(formatDate(current));
          current.setDate(current.getDate() + 1);
        }
      });

      let slotStart: string | null = null;
      let slotDays = 0;
      const current = new Date(today);
      const end = new Date(yearEnd);

      while (current <= end) {
        const dateStr = formatDate(current);
        const isWeekend = current.getDay() === 0 || current.getDay() === 6;
        const isHoliday = config.holidays.includes(dateStr);

        if (!busyDates.has(dateStr) && !isWeekend && !isHoliday) {
          if (!slotStart) slotStart = dateStr;
          slotDays++;
        } else if (slotDays >= freeSlotDays) {
          const prevDate = new Date(current);
          prevDate.setDate(prevDate.getDate() - 1);
          warnings.push({
            key: `${s.id}-${slotStart}`,
            name: s.name,
            dept2: s.dept2,
            board: s.board,
            startDate: slotStart,
            endDate: formatDate(prevDate),
            availableHours: slotDays * s.dailyHours,
            slotDays,
            suggestedProjects: projects.filter(p => p.confirmStatus === 'pending').map(p => p.name).slice(0, 3),
          });
          slotStart = null;
          slotDays = 0;
        } else {
          slotStart = null;
          slotDays = 0;
        }
        current.setDate(current.getDate() + 1);
      }
    });

    return warnings.sort((a, b) => b.availableHours - a.availableHours);
  }, [staff, assignments, projects, config, freeSlotDays]);

  // 热力图配置：固定50人一页，滚动显示
  const HEATMAP_ROWS_PER_PAGE = 50;
  const HEATMAP_ROW_HEIGHT = 40; // 每行高度约40px
  const totalPages = Math.ceil(heatmapData.length / HEATMAP_ROWS_PER_PAGE);
  const currentPage = Math.floor(heatmapScrollTop / (HEATMAP_ROW_HEIGHT * HEATMAP_ROWS_PER_PAGE));
  const maxScrollTop = Math.max(0, heatmapData.length * HEATMAP_ROW_HEIGHT - (heatmapContainerRef.current?.clientHeight || 400));

  // 滚动处理
  const handleHeatmapScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setHeatmapScrollTop(e.currentTarget.scrollTop);
  }, []);

  // 滑块控制
  const handleSliderChange = (value: number) => {
    const targetPage = Math.min(value, totalPages - 1);
    setHeatmapScrollTop(targetPage * HEATMAP_ROW_HEIGHT * HEATMAP_ROWS_PER_PAGE);
    if (heatmapBodyRef.current) {
      heatmapBodyRef.current.scrollTop = targetPage * HEATMAP_ROW_HEIGHT * HEATMAP_ROWS_PER_PAGE;
    }
  };

  const getHeatmapColor = (saturation: number) => {
    if (saturation === 0) return '#f5f5f5';
    if (saturation <= 60) return '#b7eb8f';
    if (saturation <= 85) return '#95de64';
    if (saturation <= 100) return '#52c41a';
    return '#f5222d';
  };

  const statCards = [
    { title: '已确认项目', value: stats.confirmedProjects, suffix: `/${stats.pendingProjects}待确认`, icon: <ProjectOutlined style={{ fontSize: 24, color: '#1890ff' }} />, color: '#1890ff', gradient: 'linear-gradient(135deg, #1890ff 0%, #40a9ff 100%)' },
    { title: '团队总人数', value: stats.totalStaff, suffix: `动画${stats.animationStaff}人/文旅${stats.tourismStaff}人`, icon: <TeamOutlined style={{ fontSize: 24, color: '#52c41a' }} />, color: '#52c41a', gradient: 'linear-gradient(135deg, #52c41a 0%, #73d13d 100%)' },
    { title: '今日工时状态', value: `${stats.normalHoursCount}/${stats.totalStaff}`, suffix: `偏高${stats.highHoursCount}人/超载${stats.overloadedCount}人`, icon: <ClockCircleOutlined style={{ fontSize: 24, color: stats.overloadedCount > 0 ? '#f5222d' : '#faad14' }} />, color: stats.overloadedCount > 0 ? '#f5222d' : '#faad14', gradient: stats.overloadedCount > 0 ? 'linear-gradient(135deg, #f5222d 0%, #ff7875 100%)' : 'linear-gradient(135deg, #faad14 0%, #ffc53d 100%)' },
    { title: '合同覆盖率', value: `${stats.contractCoverage}%`, suffix: `待确认${stats.pendingProjects}个`, icon: <FileTextOutlined style={{ fontSize: 24, color: '#722ed1' }} />, color: '#722ed1', gradient: 'linear-gradient(135deg, #722ed1 0%, #b37feb 100%)' },
    { title: '任务分配率', value: stats.taskAssignmentRate, suffix: '%', icon: <CheckCircleOutlined style={{ fontSize: 24, color: '#13c2c2' }} />, color: '#13c2c2', gradient: 'linear-gradient(135deg, #13c2c2 0%, #36cfc9 100%)' },
    { title: '延期项目', value: delayedProjects.length, suffix: delayedProjects.length > 0 ? '需关注' : '正常', icon: <WarningOutlined style={{ fontSize: 24, color: delayedProjects.length > 0 ? '#f5222d' : '#52c41a' }} />, color: delayedProjects.length > 0 ? '#f5222d' : '#52c41a', gradient: delayedProjects.length > 0 ? 'linear-gradient(135deg, #f5222d 0%, #ff7875 100%)' : 'linear-gradient(135deg, #52c41a 0%, #73d13d 100%)' },
  ];

  const projectColumns: ColumnsType<any> = [
    { title: '项目', dataIndex: 'name', key: 'name', render: (name, record) => (
      <Space><span style={{ color: record.colorTag }}>●</span><Text strong>{name}</Text></Space>
    )},
    { title: '类型', dataIndex: 'type', key: 'type', render: (t) => <Tag>{t === 'feature' ? '正片' : t === 'pv' ? '预告片' : t === 'tourism' ? '文旅' : t === 'ad' ? '广告' : '其他'}</Tag>},
    { title: '状态', dataIndex: 'execStatus', key: 'execStatus', render: (s) => <Tag color={s === 'in_progress' ? 'blue' : s === 'completed' ? 'green' : 'default'}>{s === 'in_progress' ? '进行中' : s === 'completed' ? '已完成' : '未启动'}</Tag>},
    { title: '进度', dataIndex: 'progressPct', key: 'progressPct', width: 120, render: (p) => <Progress percent={p} size="small" /> },
    { title: '剩余', key: 'daysLeft', width: 100, render: (_, record) => (
      <Text type={record.isOverdue ? 'danger' : undefined} strong={record.isOverdue}>
        {record.isOverdue ? `超期${Math.abs(record.daysLeft)}天` : `剩余${record.daysLeft}天`}
      </Text>
    )},
    { title: '负责人', dataIndex: 'pmName', key: 'pmName' },
  ];

  const freeSlotColumns: ColumnsType<any> = [
    { title: '人员', dataIndex: 'name', key: 'name', render: (n, r) => (
      <Space><Tag color={r.board === 'tourism' ? 'orange' : 'blue'} style={{ fontSize: 10 }}>{r.board === 'animation' ? '动画' : '文旅'}</Tag><Text strong>{n}</Text></Space>
    )},
    { title: '部门', dataIndex: 'dept2', key: 'dept2' },
    { title: '空闲开始', dataIndex: 'startDate', key: 'startDate' },
    { title: '空闲结束', dataIndex: 'endDate', key: 'endDate' },
    { title: '天数', dataIndex: 'slotDays', key: 'slotDays', render: (d) => <Tag color="blue">{d}天</Tag> },
    { title: '可用工时', dataIndex: 'availableHours', key: 'availableHours', render: (h) => <Text type="success">{h}h</Text> },
    { title: '建议项目', dataIndex: 'suggestedProjects', key: 'suggestedProjects', render: (ps) => ps.map((p: string) => <Tag key={p} style={{ marginBottom: 2 }}>{p}</Tag>) },
  ];

  return (
    <div id="dashboard-content" style={{ background: '#f0f4f8', minHeight: '100%', padding: '0 0 24px 0' }}>
      {/* 顶部标题区 */}
      <div style={{
        background: 'linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%)',
        padding: '24px 32px',
        marginBottom: 24,
        boxShadow: '0 4px 12px rgba(37,99,235,0.15)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <div style={{
              width: 48,
              height: 48,
              borderRadius: 12,
              background: 'rgba(255,255,255,0.2)',
              backdropFilter: 'blur(10px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <ProjectOutlined style={{ color: '#fff', fontSize: 24 }} />
            </div>
            <div>
              <Title level={3} style={{ margin: 0, color: '#fff' }}>数据看板</Title>
              <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>{config.fiscalYear || 2026}年度工作概览</Text>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Select value={boardFilter} onChange={setBoardFilter} style={{ width: 140, background: 'transparent' }}
              options={[{ value: 'all', label: '全部板块' }, { value: 'animation', label: '动画影视板' }, { value: 'tourism', label: '数字文旅板' }]}
              dropdownStyle={{ background: '#fff' }}
            />
          </div>
        </div>
      </div>

      {/* 统计卡片 */}
      <Row gutter={[16, 16]} style={{ padding: '0 32px', marginBottom: 24 }}>
        {statCards.map((card, index) => (
          <Col xs={24} sm={12} lg={8} xl={4} key={index}>
            <div style={{
              background: '#fff',
              borderRadius: 12,
              padding: 20,
              boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
              border: 'none',
              transition: 'all 0.3s ease',
              position: 'relative',
              overflow: 'hidden',
            }}>
              {/* 背景装饰 */}
              <div style={{
                position: 'absolute',
                top: -20,
                right: -20,
                width: 80,
                height: 80,
                borderRadius: '50%',
                background: card.gradient,
                opacity: 0.1,
              }} />

              {/* 彩色边框条 */}
              <div style={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: 4,
                background: card.gradient,
                borderRadius: '4px 0 0 4px',
              }} />

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <div style={{
                  width: 48,
                  height: 48,
                  borderRadius: 10,
                  background: card.gradient,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: `0 4px 12px ${card.color}30`,
                }}>
                  {React.cloneElement(card.icon, { style: { fontSize: 22, color: '#fff' } })}
                </div>
                <div style={{ flex: 1 }}>
                  <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>{card.title}</Text>
                  <div style={{ fontSize: 28, fontWeight: 'bold', color: '#1e3a5f', lineHeight: 1.2 }}>
                    {card.value}
                    <span style={{ fontSize: 13, fontWeight: 'normal', color: '#94a3b8', marginLeft: 4 }}>{card.suffix}</span>
                  </div>
                </div>
              </div>
            </div>
          </Col>
        ))}
      </Row>

      {/* 项目进度追踪 */}
      <div style={{ padding: '0 32px', marginBottom: 24 }}>
        <div style={{
          background: '#fff',
          borderRadius: 12,
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
          overflow: 'hidden',
        }}>
          {/* 卡片头部 */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '16px 20px',
            borderBottom: '1px solid #f0f0f0',
            background: 'linear-gradient(180deg, #fafafa 0%, #f5f5f5 100%)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'linear-gradient(135deg, #1890ff 0%, #40a9ff 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <ProjectOutlined style={{ color: '#fff', fontSize: 16 }} />
              </div>
              <Text strong style={{ fontSize: 15, color: '#1e3a5f' }}>项目进度追踪</Text>
              <Tag color="blue">{projectProgressData.length}个项目</Tag>
            </div>
            <Button type="link" style={{ color: '#1890ff' }}>查看全部</Button>
          </div>
          <Table
            columns={projectColumns}
            dataSource={projectProgressData}
            pagination={false}
            rowKey="id"
            size="small"
            scroll={{ x: 800 }}
            style={{ marginTop: 0 }}
          />
        </div>
      </div>

      {/* 全员工时热力图 - 滚动显示版（最多50人一页） */}
      <div style={{ padding: '0 32px', marginBottom: 24 }}>
        <div style={{
          background: '#fff',
          borderRadius: 12,
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
          overflow: 'hidden',
        }}>
          {/* 卡片头部 */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '16px 20px',
            borderBottom: '1px solid #f0f0f0',
            background: 'linear-gradient(180deg, #fafafa 0%, #f5f5f5 100%)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'linear-gradient(135deg, #52c41a 0%, #73d13d 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <TeamOutlined style={{ color: '#fff', fontSize: 16 }} />
              </div>
              <Text strong style={{ fontSize: 15, color: '#1e3a5f' }}>{config.fiscalYear || 2026}年全员工时热力图</Text>
              <Tag color="green">{heatmapData.length}人</Tag>
            </div>
            <Space>
              <Text type="secondary">页码:</Text>
              <Slider
                min={0}
                max={Math.max(0, totalPages - 1)}
                value={currentPage}
                onChange={handleSliderChange}
                style={{ width: 120 }}
                tooltip={{ formatter: (v) => `第${(v || 0) + 1}页` }}
              />
              <Text strong>{currentPage + 1} / {totalPages || 1}</Text>
              <Button icon={<UpOutlined />} size="small" disabled={currentPage === 0} onClick={() => handleSliderChange(currentPage - 1)} />
              <Button icon={<DownOutlined />} size="small" disabled={currentPage >= totalPages - 1} onClick={() => handleSliderChange(currentPage + 1)} />
            </Space>
          </div>

          {/* 热力图图例 */}
          <div style={{
            display: 'flex',
            gap: 16,
            padding: '12px 20px',
            background: '#fafafa',
            borderBottom: '1px solid #f0f0f0',
          }}>
            <Text type="secondary" style={{ fontSize: 12 }}>图例：</Text>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ width: 16, height: 16, background: '#f5f5f5', borderRadius: 2, border: '1px solid #e8e8e8' }} />
              <Text style={{ fontSize: 11, color: '#666' }}>空闲</Text>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ width: 16, height: 16, background: '#b7eb8f', borderRadius: 2 }} />
              <Text style={{ fontSize: 11, color: '#666' }}>轻量 (≤60%)</Text>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ width: 16, height: 16, background: '#95de64', borderRadius: 2 }} />
              <Text style={{ fontSize: 11, color: '#666' }}>正常 (≤85%)</Text>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ width: 16, height: 16, background: '#52c41a', borderRadius: 2 }} />
              <Text style={{ fontSize: 11, color: '#666' }}>饱和 (≤100%)</Text>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <div style={{ width: 16, height: 16, background: '#f5222d', borderRadius: 2 }} />
              <Text style={{ fontSize: 11, color: '#666' }}>超载 {'>'}100%)</Text>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>
          {/* 热力图表格区域 */}
          <div
            ref={heatmapContainerRef}
            style={{ flex: 1, overflowY: 'auto', overflowX: 'auto', maxHeight: 600 }}
            onScroll={handleHeatmapScroll}
          >
            <div ref={heatmapBodyRef}>
              <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 1000 }}>
                <thead>
                  <tr style={{ background: 'linear-gradient(180deg, #fafafa 0%, #f0f0f0 100%)' }}>
                    <th style={{ textAlign: 'left', padding: '12px 8px', borderBottom: '2px solid #1890ff', width: 160, position: 'sticky', top: 0, left: 0, background: '#f0f0f0', zIndex: 3 }}>人员</th>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(m => (
                      <th key={m} style={{ textAlign: 'center', padding: '8px 4px', borderBottom: '1px solid #e8e8e8', minWidth: 50, position: 'sticky', top: 0, background: '#f0f0f0', zIndex: 2 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{m}月</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmapData.map((s, rowIdx) => (
                    <tr key={s.id} style={{ background: rowIdx % 2 === 0 ? '#fff' : '#fafafa' }}>
                      <td style={{ padding: '8px 8px', borderBottom: '1px solid #f0f0f0', position: 'sticky', left: 0, background: rowIdx % 2 === 0 ? '#fff' : '#fafafa', zIndex: 1 }}>
                        <Tooltip title={`${s.name} - ${s.position}`}>
                          <Space size={4}>
                            <Tag color={s.board === 'tourism' ? 'orange' : 'blue'} style={{ fontSize: 10, padding: '0 2px' }}>
                              {s.board === 'animation' ? '动' : '文'}
                            </Tag>
                            <Text style={{ fontSize: 12 }}>{s.name}</Text>
                          </Space>
                        </Tooltip>
                      </td>
                      {s.monthlyData.map((sat, idx) => (
                        <td
                          key={idx}
                          style={{
                            padding: '6px 4px',
                            borderBottom: '1px solid #f0f0f0',
                            background: getHeatmapColor(sat),
                            textAlign: 'center',
                            color: sat > 100 ? '#fff' : '#000',
                            fontWeight: sat > 100 ? 'bold' : 'normal',
                            cursor: 'pointer',
                            minWidth: 50,
                            transition: 'transform 0.2s',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.1)')}
                          onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                        >
                          <Tooltip title={`${s.name} - ${idx + 1}月: ${sat}%`}>
                            <div>{sat > 0 ? `${sat}%` : '-'}</div>
                          </Tooltip>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 右侧垂直滚动指示器 */}
          {totalPages > 1 && (
            <div style={{ width: 80, flexShrink: 0 }}>
              <div style={{ background: '#f5f5f5', borderRadius: 8, padding: '12px 8px' }}>
                <div style={{ textAlign: 'center', marginBottom: 8 }}>
                  <Text type="secondary" style={{ fontSize: 11 }}>快速跳转</Text>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {Array.from({ length: totalPages }).map((_, idx) => {
                    const start = idx * HEATMAP_ROWS_PER_PAGE + 1;
                    const end = Math.min((idx + 1) * HEATMAP_ROWS_PER_PAGE, heatmapData.length);
                    return (
                      <Button
                        key={idx}
                        type={currentPage === idx ? 'primary' : 'default'}
                        size="small"
                        onClick={() => handleSliderChange(idx)}
                        style={{ fontSize: 10, height: 28, padding: '0 4px' }}
                      >
                        {start}-{end}
                      </Button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 空档预警 - 增强版 */}
      <div style={{ padding: '0 32px', marginBottom: 24 }}>
        <div style={{
          background: '#fff',
          borderRadius: 12,
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
          overflow: 'hidden',
        }}>
          {/* 卡片头部 */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '16px 20px',
            borderBottom: '1px solid #f0f0f0',
            background: 'linear-gradient(180deg, #fffbe6 0%, #fff7cc 100%)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'linear-gradient(135deg, #faad14 0%, #ffc53d 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}>
                <WarningOutlined style={{ color: '#fff', fontSize: 16 }} />
              </div>
              <Text strong style={{ fontSize: 15, color: '#1e3a5f' }}>人员空档预警</Text>
              <Tag color="orange">{freeSlotWarnings.length}条</Tag>
            </div>
            <Space style={{ minWidth: 280 }}>
              <Text type="secondary">空闲天数阈值:</Text>
              <Slider min={7} max={90} value={freeSlotDays} onChange={setFreeSlotDays} style={{ width: 120 }} />
              <Text strong>{freeSlotDays}天</Text>
            </Space>
          </div>

          <Table
            columns={freeSlotColumns}
            dataSource={freeSlotWarnings}
            pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (total) => `共 ${total} 条` }}
            rowKey="key"
            size="small"
            scroll={{ x: 900 }}
            locale={{ emptyText: `暂无${freeSlotDays}天以上的空档` }}
            style={{ marginTop: 0 }}
          />
          <div style={{ margin: '0 20px 16px', padding: '12px 16px', background: '#fffbe6', borderRadius: 8, border: '1px solid #ffe58f' }}>
            <Text type="secondary" style={{ fontSize: 12 }}>
              <WarningOutlined style={{ color: '#faad14', marginRight: 8 }} />
              显示连续空闲天数 ≥ {freeSlotDays} 天的人员。拖动上方滑块可调整阈值。
              可用时间可安排待确认项目，建议优先分配给空闲人员。
            </Text>
          </div>
        </div>
      </div>
    </div>
  );
}
