import React, { useState, useMemo } from 'react';
import { Card, Table, Tag, Space, Button, Modal, Form, Input, Select, Switch, message, Popconfirm } from 'antd';
import { PlusOutlined, EditOutlined, DeleteOutlined, LockOutlined, UserOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { UserAccount } from '@/types';
import { useAppStore } from '@/store';

export default function AccountsPage() {
  const { accounts, staff, addAccount, updateAccount, deleteAccount } = useAppStore();
  const [modalVisible, setModalVisible] = useState(false);
  const [editingAccount, setEditingAccount] = useState<UserAccount | null>(null);
  const [form] = Form.useForm();

  const staffOptions = useMemo(() => {
    return staff.map(s => ({
      value: s.id,
      label: `${s.name} (${s.dept2})`,
    }));
  }, [staff]);

  const handleAdd = () => {
    setEditingAccount(null);
    form.resetFields();
    setModalVisible(true);
  };

  const handleEdit = (record: UserAccount) => {
    setEditingAccount(record);
    form.setFieldsValue({
      ...record,
      staffId: record.staffId || undefined,
    });
    setModalVisible(true);
  };

  const handleDelete = (id: string) => {
    deleteAccount(id);
    message.success('账号已删除');
  };

  const handleSubmit = async () => {
    try {
      const values = await form.validateFields();

      if (editingAccount) {
        // 更新
        updateAccount(editingAccount.id, values);
        message.success('账号已更新');
      } else {
        // 新建
        const newAccount: UserAccount = {
          id: `acc-${Date.now()}`,
          ...values,
          isActive: true,
          createdBy: 'admin',
          createdAt: new Date().toISOString(),
          passwordHash: 'Temp@123456', // 临时密码
        };
        addAccount(newAccount);
        message.success('账号已创建');
      }

      setModalVisible(false);
    } catch (error) {
      console.error('表单验证失败:', error);
    }
  };

  const handleResetPassword = (record: UserAccount) => {
    Modal.confirm({
      title: '确认重置密码',
      content: `确定要重置 ${record.displayName} 的密码吗？`,
      onOk: () => {
        updateAccount(record.id, { passwordHash: 'Temp@123456' });
        message.success('密码已重置为 Temp@123456');
      },
    });
  };

  const columns: ColumnsType<UserAccount> = [
    {
      title: '用户名',
      dataIndex: 'username',
      key: 'username',
      width: 120,
    },
    {
      title: '显示名称',
      dataIndex: 'displayName',
      key: 'displayName',
      width: 120,
    },
    {
      title: '角色',
      dataIndex: 'role',
      key: 'role',
      width: 120,
      render: (role) => {
        const config = {
          superadmin: { color: 'red', label: '超级管理员' },
          admin: { color: 'blue', label: '管理员' },
          viewer: { color: 'green', label: '查看者' },
        };
        const c = config[role as keyof typeof config] || { color: 'default', label: role };
        return <Tag color={c.color}>{c.label}</Tag>;
      },
    },
    {
      title: '关联人员',
      dataIndex: 'staffId',
      key: 'staffId',
      width: 150,
      render: (staffId) => {
        const s = staff.find(st => st.id === staffId);
        return s ? s.name : '-';
      },
    },
    {
      title: '邮箱',
      dataIndex: 'email',
      key: 'email',
      width: 180,
      render: (email) => email || '-',
    },
    {
      title: '钉钉ID',
      dataIndex: 'dingUserId',
      key: 'dingUserId',
      width: 120,
      render: (id) => id || '-',
    },
    {
      title: '状态',
      dataIndex: 'isActive',
      key: 'isActive',
      width: 80,
      render: (active, record) => (
        <Switch
          checked={active}
          onChange={(checked) => {
            updateAccount(record.id, { isActive: checked });
            message.success(`账号已${checked ? '启用' : '禁用'}`);
          }}
          size="small"
        />
      ),
    },
    {
      title: '最后登录',
      dataIndex: 'lastLoginAt',
      key: 'lastLoginAt',
      width: 150,
      render: (time) => time ? time.split('T')[0] : '从未登录',
    },
    {
      title: '操作',
      key: 'action',
      width: 180,
      render: (_, record) => (
        <Space>
          <Button
            type="link"
            size="small"
            icon={<EditOutlined />}
            onClick={() => handleEdit(record)}
          >
            编辑
          </Button>
          <Button
            type="link"
            size="small"
            icon={<LockOutlined />}
            onClick={() => handleResetPassword(record)}
          >
            重置密码
          </Button>
          <Popconfirm
            title="确认删除"
            description="删除后无法恢复，确定要删除吗？"
            onConfirm={() => handleDelete(record.id)}
            okText="删除"
            cancelText="取消"
            okButtonProps={{ danger: true }}
          >
            <Button type="link" size="small" danger icon={<DeleteOutlined />}>
              删除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h2 style={{ margin: 0 }}>账号管理</h2>
        <Button type="primary" icon={<PlusOutlined />} onClick={handleAdd}>
          新建账号
        </Button>
      </div>

      <Card>
        <Table
          columns={columns}
          dataSource={accounts}
          rowKey="id"
          pagination={false}
        />
      </Card>

      <Modal
        title={editingAccount ? '编辑账号' : '新建账号'}
        open={modalVisible}
        onOk={handleSubmit}
        onCancel={() => setModalVisible(false)}
        okText="保存"
        width={500}
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            role: 'viewer',
          }}
        >
          <Form.Item
            name="username"
            label="用户名"
            rules={[
              { required: true, message: '请输入用户名' },
              { min: 3, max: 20, message: '用户名长度为3-20位' },
              { pattern: /^[a-zA-Z0-9]+$/, message: '仅支持字母和数字' },
            ]}
          >
            <Input placeholder="请输入用户名" disabled={!!editingAccount} />
          </Form.Item>

          <Form.Item name="displayName" label="显示名称" rules={[{ required: true, message: '请输入显示名称' }]}>
            <Input placeholder="请输入显示名称" />
          </Form.Item>

          <Form.Item name="role" label="角色" rules={[{ required: true, message: '请选择角色' }]}>
            <Select placeholder="请选择角色">
              <Select.Option value="superadmin">超级管理员</Select.Option>
              <Select.Option value="admin">管理员</Select.Option>
              <Select.Option value="viewer">查看者</Select.Option>
            </Select>
          </Form.Item>

          <Form.Item name="staffId" label="关联人员">
            <Select placeholder="请选择关联人员（可选）" allowClear options={staffOptions} />
          </Form.Item>

          <Form.Item name="email" label="邮箱">
            <Input placeholder="请输入邮箱（可选）" />
          </Form.Item>

          <Form.Item name="dingUserId" label="钉钉用户ID">
            <Input placeholder="请输入钉钉用户ID（可选）" />
          </Form.Item>

          <Form.Item name="note" label="备注">
            <Input.TextArea placeholder="请输入备注（可选）" rows={2} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
