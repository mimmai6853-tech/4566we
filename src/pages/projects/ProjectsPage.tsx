import React, { useState, useMemo } from 'react';
import { Card, Table, Tag, Space, Button, Input, Select, Typography, Modal, message, Progress, Upload, Tooltip, Form, InputNumber, DatePicker, Popconfirm } from 'antd';
import { SearchOutlined, PlusOutlined, DownloadOutlined, EditOutlined, DeleteOutlined, UploadOutlined, EditFilled, SaveOutlined, KeyOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { UploadProps } from 'antd';
import type { Project } from '@/types';
import { useAppStore, checkPermission } from '@/store';
import { exportProjects, importProjects } from '@/lib/io';
import { formatDate, daysBetween } from '@/lib/calendar';
import dayjs from 'dayjs';

const { Title, Text } = Typography;

export default function ProjectsPage() {
  const { projects, staff, setProjects, setLastImportResult, upsertProject, deleteProject, currentUser } = useAppStore();
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [boardFilter, setBoardFilter] = useState<string>('all');
  const [detailModal, setDetailModal] = useState<Project | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [secretModal, setSecretModal] = useState(false);
  const [secretCode, setSecretCode] = useState('');
  const [form] = Form.useForm();

  const permissions = checkPermission(currentUser);
  const today = formatDate(new Date());

  // 生成新项目ID
  const generateProjectId = () => {
    const year = new Date().getFullYear();
    const count = projects.filter(p => p.id.includes(year.toString())).length + 1;
    return `PRJ-${year}-${count.toString().padStart(3, '0')}`;
  };

  // 导入项目处理
  const handleImportProjects: UploadProps['customRequest'] = async (options) => {
    const { file, onSuccess, onError } = options;
    try {
      const result = await importProjects(file as File, staff);
      if (result.success > 0) {
        setProjects(result.data);
        setLastImportResult({ success: result.success, warnings: result.warnings, errors: result.errors });
        message.success(`成功导入 ${result.success} 个项目`);
      }
      if (result.errors > 0) {
        message.warning(`有 ${result.errors} 个项目导入失败`);
      }
      onSuccess?.(result);
    } catch (error) {
      message.error('导入失败');
      onError?.(error as Error);
    }
  };

  // 导出处理
  const handleExport = () => {
    exportProjects(projects);
    message.success('项目总表已导出');
  };

  // 打开新建项目
  const handleCreate = () => {
    if (currentUser?.permissionLevel === 'L2' && !useAppStore.getState().secretVerified) {
      setSecretModal(true);
      return;
    }
    setIsCreating(true);
    form.setFieldsValue({
      id: generateProjectId(),
      type: 'feature',
      boardScope: 'animation',
      confirmStatus: 'pending',
      execStatus: 'not_started',
      priority: 2,
      progressPct: 0,
      planStart: dayjs(),
      planEnd: dayjs().add(1, 'month'),
      colorTag: '#1890ff',
      mgmtWeight: 1.0,
    });
  };

  // 密令验证
  const handleSecretVerify = () => {
    const state = useAppStore.getState();
    if (state.verifySecret(secretCode)) {
      setSecretModal(false);
      setSecretCode('');
      setIsCreating(true);
      form.setFieldsValue({
        id: generateProjectId(),
        type: 'feature',
        boardScope: 'animation',
        confirmStatus: 'pending',
        execStatus: 'not_started',
        priority: 2,
        progressPct: 0,
        planStart: dayjs(),
        planEnd: dayjs().add(1, 'month'),
        colorTag: '#1890ff',
        mgmtWeight: 1.0,
      });
    } else {
      message.error('密令验证失败');
    }
  };

  // 保存新建项目
  const handleSaveCreate = async () => {
    try {
      const values = await form.validateFields();
      const project: Project = {
        id: values.id,
        name: values.name,
        type: values.type,
        boardScope: values.boardScope,
        confirmStatus: values.confirmStatus,
        execStatus: values.execStatus,
        priority: values.priority,
        pmId: values.pmId,
        planStart: values.planStart.format('YYYY-MM-DD'),
        planEnd: values.planEnd.format('YYYY-MM-DD'),
        progressPct: values.progressPct,
        colorTag: values.colorTag,
        mgmtWeight: values.mgmtWeight,
        contractNo: values.contractNo,
        note: values.note,
      };
      upsertProject(project);
      message.success('项目创建成功');
      setIsCreating(false);
      form.resetFields();
    } catch (error) {
      console.error('表单验证失败:', error);
    }
  };

  // 保存编辑项目
  const handleSaveEdit = async () => {
    if (!detailModal) return;
    try {
      const values = await form.validateFields();
      const project: Project = {
        ...detailModal,
        name: values.name,
        type: values.type,
        boardScope: values.boardScope,
        confirmStatus: values.confirmStatus,
        execStatus: values.execStatus,
        priority: values.priority,
        pmId: values.pmId,
        planStart: values.planStart.format('YYYY-MM-DD'),
        planEnd: values.planEnd.format('YYYY-MM-DD'),
        progressPct: values.progressPct,
        colorTag: values.colorTag,
        mgmtWeight: values.mgmtWeight,
        contractNo: values.contractNo,
        note: values.note,
      };
      upsertProject(project);
      message.success('项目更新成功');
      setDetailModal(null);
      form.resetFields();
    } catch (error) {
      console.error('表单验证失败:', error);
    }
  };

  // 删除项目
  const handleDelete = (id: string) => {
    deleteProject(id);
    message.success('项目已删除');
  };

  // 打开编辑
  const handleEdit = (project: Project) => {
    if (currentUser?.permissionLevel === 'L2' && !useAppStore.getState().secretVerified) {
      setSecretModal(true);
      return;
    }
    setDetailModal(project);
    form.setFieldsValue({
      ...project,
      planStart: dayjs(project.planStart),
      planEnd: dayjs(project.planEnd),
    });
  };

  const confirmedCount = projects.filter(p => p.confirmStatus === 'confirmed').length;
  const pendingCount = projects.filter(p => p.confirmStatus === 'pending').length;
  const delayedCount = projects.filter(p => {
    const endDate = new Date(p.planEnd);
    return endDate < new Date(today) && p.execStatus !== 'completed' && p.confirmStatus === 'confirmed';
  }).length;

  // 筛选后的数据
  const filteredProjects = useMemo(() => {
    return projects.filter(p => {
      if (searchText) {
        const search = searchText.toLowerCase();
        if (!p.name.toLowerCase().includes(search) && !p.id.toLowerCase().includes(search)) {
          return false;
        }
      }
      if (statusFilter === 'confirmed') {
        if (p.confirmStatus !== 'confirmed') return false;
      } else if (statusFilter === 'pending') {
        if (p.confirmStatus !== 'pending') return false;
      } else if (statusFilter === 'delayed') {
        const endDate = new Date(p.planEnd);
        if (endDate >= new Date(today) || p.execStatus === 'completed') return false;
      }
      if (boardFilter !== 'all' && p.boardScope !== boardFilter) return false;
      return true;
    });
  }, [projects, searchText, statusFilter, boardFilter, today]);

  // 获取负责人信息
  const getPM = (pmId: string) => staff.find(s => s.id === pmId);

  const columns: ColumnsType<Project> = [
    {
      title: '项目名称',
      dataIndex: 'name',
      key: 'name',
      width: 200,
      render: (name, record) => (
        <Space>
          <span style={{ color: record.colorTag }}>●</span>
          <Text
            strong
            style={{ cursor: 'pointer', color: '#1890ff' }}
            onClick={() => handleEdit(record)}
          >
            {name}
          </Text>
        </Space>
      ),
    },
    {
      title: '项目编号',
      dataIndex: 'id',
      key: 'id',
      width: 130,
      render: (id) => <Text code>{id}</Text>,
    },
    {
      title: '板块',
      dataIndex: 'boardScope',
      key: 'boardScope',
      width: 100,
      render: (scope) => (
        <Tag color={scope === 'animation' ? 'blue' : scope === 'tourism' ? 'green' : 'purple'}>
          {scope === 'animation' ? '动画影视板' : scope === 'tourism' ? '数字文旅板' : '跨板块'}
        </Tag>
      ),
    },
    {
      title: '确认状态',
      dataIndex: 'confirmStatus',
      key: 'confirmStatus',
      width: 90,
      render: (status) => (
        <Tag color={status === 'confirmed' ? 'success' : 'warning'}>
          {status === 'confirmed' ? '已确认' : '待确认'}
        </Tag>
      ),
    },
    {
      title: '执行状态',
      dataIndex: 'execStatus',
      key: 'execStatus',
      width: 90,
      render: (status) => {
        const colors: Record<string, string> = {
          in_progress: 'processing',
          completed: 'success',
          not_started: 'default',
          delayed: 'error',
          suspended: 'warning',
        };
        const labels: Record<string, string> = {
          in_progress: '进行中',
          completed: '已完成',
          not_started: '未启动',
          delayed: '已延期',
          suspended: '已暂停',
        };
        return <Tag color={colors[status] || 'default'}>{labels[status] || status}</Tag>;
      },
    },
    {
      title: '负责人',
      dataIndex: 'pmId',
      key: 'pmId',
      width: 90,
      render: (pmId) => getPM(pmId)?.name || '-',
    },
    {
      title: '计划时间',
      key: 'planPeriod',
      width: 200,
      render: (_, record) => (
        <Text type="secondary" style={{ fontSize: 12 }}>
          {record.planStart} ~ {record.planEnd}
        </Text>
      ),
    },
    {
      title: '剩余/超期',
      key: 'daysLeft',
      width: 100,
      render: (_, record) => {
        const endDate = new Date(record.planEnd);
        const daysLeft = Math.ceil((endDate.getTime() - new Date(today).getTime()) / (1000 * 60 * 60 * 24));
        const isOverdue = daysLeft < 0 && record.execStatus !== 'completed';
        return (
          <Text type={isOverdue ? 'danger' : undefined} strong={isOverdue}>
            {isOverdue ? `超期${Math.abs(daysLeft)}天` : `剩余${daysLeft}天`}
          </Text>
        );
      },
    },
    {
      title: '进度',
      dataIndex: 'progressPct',
      key: 'progressPct',
      width: 120,
      render: (pct) => <Progress percent={pct} size="small" />,
    },
    {
      title: '操作',
      key: 'action',
      width: 150,
      fixed: 'right',
      render: (_, record) => (
        <Space>
          <Button
            type="link"
            icon={<EditOutlined />}
            onClick={() => handleEdit(record)}
            disabled={!permissions.canEdit}
          >
            编辑
          </Button>
          <Popconfirm
            title="确定要删除此项目吗？"
            onConfirm={() => handleDelete(record.id)}
            okText="确定"
            cancelText="取消"
          >
            <Button
              type="link"
              danger
              icon={<DeleteOutlined />}
              disabled={!permissions.canDelete}
            >
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ background: '#f0f4f8', minHeight: '100%', padding: '0 0 24px 0' }}>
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
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                <path d="M3 7L12 3L21 7V17L12 21L3 17V7Z" stroke="#fff" strokeWidth="2" fill="none"/>
                <path d="M12 10V14M10 12H14" stroke="#fff" strokeWidth="2" strokeLinecap="round"/>
              </svg>
            </div>
            <div>
              <Title level={3} style={{ margin: 0, color: '#fff' }}>项目管理</Title>
              <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 13 }}>管理项目立项、进度跟踪与资源分配</Text>
            </div>
          </div>

          {/* 统计卡片 */}
          <div style={{ display: 'flex', gap: 16 }}>
            <div style={{
              padding: '16px 24px',
              background: 'rgba(82,196,26,0.3)',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.2)',
              textAlign: 'center',
              minWidth: 100,
            }}>
              <div style={{ color: '#fff', fontSize: 28, fontWeight: 700 }}>{confirmedCount}</div>
              <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12 }}>已确认项目</div>
            </div>
            <div style={{
              padding: '16px 24px',
              background: 'rgba(250,173,20,0.3)',
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.2)',
              textAlign: 'center',
              minWidth: 100,
            }}>
              <div style={{ color: '#fff', fontSize: 28, fontWeight: 700 }}>{pendingCount}</div>
              <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12 }}>待确认项目</div>
            </div>
            {delayedCount > 0 && (
              <div style={{
                padding: '16px 24px',
                background: 'rgba(245,34,45,0.3)',
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.2)',
                textAlign: 'center',
                minWidth: 100,
              }}>
                <div style={{ color: '#fff', fontSize: 28, fontWeight: 700 }}>{delayedCount}</div>
                <div style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12 }}>延期项目</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 权限提示 */}
      {!permissions.canEdit && currentUser && (
        <div style={{
          margin: '0 32px 16px',
          padding: '12px 16px',
          background: '#fff',
          border: '1px solid #1890ff',
          borderRadius: 8,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          boxShadow: '0 2px 8px rgba(24,144,255,0.1)',
        }}>
          <KeyOutlined style={{ color: '#1890ff', fontSize: 18 }} />
          <Text type="secondary">
            当前为查看者模式（L1），如需编辑项目请联系管理员开通L2权限
          </Text>
        </div>
      )}

      {/* 筛选区域 */}
      <div style={{ padding: '0 32px', marginBottom: 16 }}>
        <div style={{
          background: '#fff',
          borderRadius: 12,
          padding: '16px 24px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <Space size={16}>
              <Input
                placeholder="搜索项目名称、编号..."
                prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                style={{ width: 240, borderRadius: 8 }}
                allowClear
              />
              <Select
                value={statusFilter}
                onChange={setStatusFilter}
                style={{ width: 130 }}
                options={[
                  { value: 'all', label: '全部状态' },
                  { value: 'confirmed', label: '已确认' },
                  { value: 'pending', label: '待确认' },
                  { value: 'delayed', label: '延期' },
                ]}
              />
              <Select
                value={boardFilter}
                onChange={setBoardFilter}
                style={{ width: 140 }}
                options={[
                  { value: 'all', label: '全部板块' },
                  { value: 'animation', label: '动画影视板' },
                  { value: 'tourism', label: '数字文旅板' },
                  { value: 'cross', label: '跨板块' },
                ]}
              />
            </Space>
            <Space>
              <Upload
                accept=".xlsx,.xls,.csv"
                customRequest={handleImportProjects}
                showUploadList={false}
              >
                <Button icon={<UploadOutlined />} style={{
                  background: 'linear-gradient(135deg, #1890ff 0%, #40a9ff 100%)',
                  borderColor: 'transparent',
                  color: '#fff',
                  fontWeight: 500,
                  borderRadius: 8,
                }}>
                  导入Excel
                </Button>
              </Upload>
              <Button icon={<DownloadOutlined />} onClick={handleExport}
                style={{
                  background: '#fafafa',
                  borderColor: '#d9d9d9',
                  color: '#666',
                  borderRadius: 8,
                }}
              >
                导出项目
              </Button>
              <Button
                type="primary"
                icon={permissions.canEdit ? <EditFilled /> : <PlusOutlined />}
                onClick={handleCreate}
                disabled={!permissions.canCreate}
                style={permissions.canCreate ? {
                  background: 'linear-gradient(135deg, #52c41a 0%, #73d13d 100%)',
                  borderColor: 'transparent',
                  fontWeight: 500,
                  borderRadius: 8,
                } : {}}
              >
                新建项目
              </Button>
            </Space>
          </div>
        </div>
      </div>

      {/* 项目表格 */}
      <div style={{ padding: '0 32px' }}>
        <div style={{
          background: '#fff',
          borderRadius: 12,
          boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
          overflow: 'hidden',
        }}>
          {/* 表格头部 */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '12px 20px',
            borderBottom: '1px solid #f0f0f0',
            background: 'linear-gradient(180deg, #fafafa 0%, #f5f5f5 100%)',
          }}>
            <Text strong style={{ color: '#1e3a5f', fontSize: 14 }}>
              项目列表
              <span style={{ marginLeft: 8, color: '#94a3b8', fontWeight: 400 }}>
                (共 {filteredProjects.length} 个项目)
              </span>
            </Text>
          </div>
          <Table
            columns={columns}
            dataSource={filteredProjects}
            rowKey="id"
            pagination={{
              pageSize: 10,
              showSizeChanger: true,
              showTotal: (total) => `共 ${total} 个项目`,
            }}
            size="middle"
            scroll={{ x: 1200 }}
            style={{ marginTop: 0 }}
          />
        </div>
      </div>

      {/* 密令验证弹窗 */}
      <Modal
        title={
          <Space>
            <KeyOutlined />
            <span>编辑权限验证</span>
          </Space>
        }
        open={secretModal}
        onCancel={() => { setSecretModal(false); setSecretCode(''); }}
        onOk={handleSecretVerify}
        okText="验证"
        cancelText="取消"
      >
        <div style={{ padding: '16px 0' }}>
          <p>您当前为L2编辑者，需要输入编辑密令才能进行编辑操作</p>
          <Input.Password
            placeholder="请输入编辑密令"
            value={secretCode}
            onChange={(e) => setSecretCode(e.target.value)}
            onPressEnter={handleSecretVerify}
          />
        </div>
      </Modal>

      {/* 新建项目弹窗 */}
      <Modal
        title={
          <Space>
            <PlusOutlined />
            <span>新建项目</span>
          </Space>
        }
        open={isCreating}
        onCancel={() => { setIsCreating(false); form.resetFields(); }}
        onOk={handleSaveCreate}
        okText="创建项目"
        cancelText="取消"
        width={700}
      >
        <Form form={form} layout="vertical" style={{ padding: '16px 0' }}>
          <Form.Item name="id" label="项目编号">
            <Input disabled />
          </Form.Item>
          <Form.Item name="name" label="项目名称" rules={[{ required: true, message: '请输入项目名称' }]}>
            <Input placeholder="请输入项目名称" />
          </Form.Item>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
            <Form.Item name="type" label="项目类型">
              <Select>
                <Select.Option value="feature">长片动画</Select.Option>
                <Select.Option value="pv">预告片</Select.Option>
                <Select.Option value="tourism">文旅</Select.Option>
                <Select.Option value="ad">广告</Select.Option>
                <Select.Option value="misc">其他</Select.Option>
              </Select>
            </Form.Item>
            <Form.Item name="boardScope" label="板块归属">
              <Select>
                <Select.Option value="animation">动画影视板</Select.Option>
                <Select.Option value="tourism">数字文旅板</Select.Option>
                <Select.Option value="cross">跨板块</Select.Option>
              </Select>
            </Form.Item>
            <Form.Item name="pmId" label="项目负责人">
              <Select>
                {staff.filter(s => s.status === 'active').map(s => (
                  <Select.Option key={s.id} value={s.id}>{s.name}</Select.Option>
                ))}
              </Select>
            </Form.Item>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
            <Form.Item name="confirmStatus" label="确认状态">
              <Select>
                <Select.Option value="confirmed">已确认</Select.Option>
                <Select.Option value="pending">待确认</Select.Option>
              </Select>
            </Form.Item>
            <Form.Item name="execStatus" label="执行状态">
              <Select>
                <Select.Option value="not_started">未启动</Select.Option>
                <Select.Option value="in_progress">进行中</Select.Option>
                <Select.Option value="completed">已完成</Select.Option>
                <Select.Option value="suspended">已暂停</Select.Option>
              </Select>
            </Form.Item>
            <Form.Item name="priority" label="优先级">
              <Select>
                <Select.Option value={1}>★★ 紧急</Select.Option>
                <Select.Option value={2}>★ 重要</Select.Option>
                <Select.Option value={3}>普通</Select.Option>
              </Select>
            </Form.Item>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Form.Item name="planStart" label="计划开始日期" rules={[{ required: true }]}>
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="planEnd" label="计划结束日期" rules={[{ required: true }]}>
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
            <Form.Item name="progressPct" label="完成进度(%)">
              <InputNumber min={0} max={100} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="mgmtWeight" label="管理权重">
              <InputNumber min={0} max={10} step={0.1} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="colorTag" label="项目颜色">
              <Input type="color" defaultValue="#1890ff" style={{ width: '100%', height: 32 }} />
            </Form.Item>
          </div>
          <Form.Item name="contractNo" label="合同编号">
            <Input placeholder="请输入合同编号" />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={3} placeholder="请输入备注信息" />
          </Form.Item>
        </Form>
      </Modal>

      {/* 编辑项目弹窗 */}
      <Modal
        title={
          <Space>
            <EditOutlined />
            <span>编辑项目 - {detailModal?.name}</span>
          </Space>
        }
        open={!!detailModal}
        onCancel={() => { setDetailModal(null); form.resetFields(); }}
        onOk={handleSaveEdit}
        okText="保存修改"
        cancelText="取消"
        width={700}
      >
        <Form form={form} layout="vertical" style={{ padding: '16px 0' }}>
          <Form.Item name="id" label="项目编号">
            <Input disabled />
          </Form.Item>
          <Form.Item name="name" label="项目名称" rules={[{ required: true, message: '请输入项目名称' }]}>
            <Input placeholder="请输入项目名称" />
          </Form.Item>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
            <Form.Item name="type" label="项目类型">
              <Select>
                <Select.Option value="feature">长片动画</Select.Option>
                <Select.Option value="pv">预告片</Select.Option>
                <Select.Option value="tourism">文旅</Select.Option>
                <Select.Option value="ad">广告</Select.Option>
                <Select.Option value="misc">其他</Select.Option>
              </Select>
            </Form.Item>
            <Form.Item name="boardScope" label="板块归属">
              <Select>
                <Select.Option value="animation">动画影视板</Select.Option>
                <Select.Option value="tourism">数字文旅板</Select.Option>
                <Select.Option value="cross">跨板块</Select.Option>
              </Select>
            </Form.Item>
            <Form.Item name="pmId" label="项目负责人">
              <Select>
                {staff.filter(s => s.status === 'active').map(s => (
                  <Select.Option key={s.id} value={s.id}>{s.name}</Select.Option>
                ))}
              </Select>
            </Form.Item>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
            <Form.Item name="confirmStatus" label="确认状态">
              <Select>
                <Select.Option value="confirmed">已确认</Select.Option>
                <Select.Option value="pending">待确认</Select.Option>
              </Select>
            </Form.Item>
            <Form.Item name="execStatus" label="执行状态">
              <Select>
                <Select.Option value="not_started">未启动</Select.Option>
                <Select.Option value="in_progress">进行中</Select.Option>
                <Select.Option value="completed">已完成</Select.Option>
                <Select.Option value="suspended">已暂停</Select.Option>
              </Select>
            </Form.Item>
            <Form.Item name="priority" label="优先级">
              <Select>
                <Select.Option value={1}>★★ 紧急</Select.Option>
                <Select.Option value={2}>★ 重要</Select.Option>
                <Select.Option value={3}>普通</Select.Option>
              </Select>
            </Form.Item>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <Form.Item name="planStart" label="计划开始日期" rules={[{ required: true }]}>
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="planEnd" label="计划结束日期" rules={[{ required: true }]}>
              <DatePicker style={{ width: '100%' }} />
            </Form.Item>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16 }}>
            <Form.Item name="progressPct" label="完成进度(%)">
              <InputNumber min={0} max={100} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="mgmtWeight" label="管理权重">
              <InputNumber min={0} max={10} step={0.1} style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="colorTag" label="项目颜色">
              <Input type="color" style={{ width: '100%', height: 32 }} />
            </Form.Item>
          </div>
          <Form.Item name="contractNo" label="合同编号">
            <Input placeholder="请输入合同编号" />
          </Form.Item>
          <Form.Item name="note" label="备注">
            <Input.TextArea rows={3} placeholder="请输入备注信息" />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
