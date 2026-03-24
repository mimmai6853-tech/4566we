import React, { useState } from 'react';
import { Layout as AntLayout, Menu, Button, Dropdown, Avatar, Tag, Space, Badge } from 'antd';
import {
  DashboardOutlined,
  ProjectOutlined,
  CalendarOutlined,
  TeamOutlined,
  FileTextOutlined,
  SettingOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  LogoutOutlined,
  UserOutlined,
  EditOutlined,
  CloseCircleOutlined,
} from '@ant-design/icons';
import type { MenuProps } from 'antd';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAppStore } from '@/store';

const { Header, Sider, Content } = AntLayout;

interface LayoutProps {
  children: React.ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const [collapsed, setCollapsed] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser, setCurrentUser, isEditMode, toggleEditMode } = useAppStore();

  const canEdit = currentUser && (currentUser.role === 'superadmin' || currentUser.role === 'admin');

  const menuItems: MenuProps['items'] = [
    {
      key: '/dashboard',
      icon: <DashboardOutlined />,
      label: '数据看板',
    },
    {
      key: '/gantt',
      icon: <ProjectOutlined />,
      label: '项目甘特图',
    },
    {
      key: '/schedule',
      icon: <CalendarOutlined />,
      label: '人员排期',
    },
    {
      key: '/projects',
      icon: <FileTextOutlined />,
      label: '项目管理',
    },
    {
      key: '/staff',
      icon: <TeamOutlined />,
      label: '人员管理',
    },
    {
      key: 'admin',
      icon: <SettingOutlined />,
      label: '系统管理',
      children: [
        {
          key: '/admin/accounts',
          label: '账号管理',
        },
        {
          key: '/admin/settings',
          label: '系统配置',
        },
      ],
    },
  ];

  const userMenuItems: MenuProps['items'] = [
    {
      key: 'profile',
      icon: <UserOutlined />,
      label: '个人信息',
    },
    {
      type: 'divider',
    },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: '退出登录',
      danger: true,
    },
  ];

  const handleMenuClick: MenuProps['onClick'] = ({ key }) => {
    if (key.startsWith('/')) {
      navigate(key);
    }
  };

  const handleUserMenuClick: MenuProps['onClick'] = ({ key }) => {
    if (key === 'logout') {
      setCurrentUser(null);
      navigate('/login');
    }
  };

  const getRoleTag = (user: UserAccount) => {
    const level = user.permissionLevel;
    switch (level) {
      case 'L3':
        return <Tag color="red">L3 超级管理员</Tag>;
      case 'L2':
        return <Tag color="orange">L2 编辑者</Tag>;
      case 'L1':
        return <Tag color="blue">L1 查看者</Tag>;
      default:
        return <Tag>普通用户</Tag>;
    }
  };

  return (
    <AntLayout style={{ minHeight: '100vh' }}>
      <Sider
        trigger={null}
        collapsible
        collapsed={collapsed}
        style={{
          overflow: 'auto',
          height: '100vh',
          position: 'fixed',
          left: 0,
          top: 0,
          bottom: 0,
          background: '#001529',
        }}
      >
        <div
          style={{
            height: 64,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            fontSize: collapsed ? 14 : 16,
            fontWeight: 'bold',
            borderBottom: '1px solid rgba(255,255,255,0.1)',
          }}
        >
          {collapsed ? '制片' : '制片小管家'}
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[location.pathname]}
          items={menuItems}
          onClick={handleMenuClick}
        />
      </Sider>
      <AntLayout style={{ marginLeft: collapsed ? 80 : 200, transition: 'margin-left 0.2s' }}>
        {/* 编辑模式指示条 */}
        {isEditMode && (
          <div style={{
            height: 40,
            background: 'linear-gradient(90deg, #ff4d4f 0%, #ff7875 100%)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 24px',
            fontSize: 14,
            fontWeight: 500,
          }}>
            <Space>
              <EditOutlined />
              <span>编辑模式已激活 | 当前用户：{currentUser?.displayName}</span>
            </Space>
            <Button
              type="text"
              icon={<CloseCircleOutlined />}
              onClick={toggleEditMode}
              style={{ color: '#fff', height: 32 }}
            >
              退出编辑模式
            </Button>
          </div>
        )}
        <Header
          style={{
            padding: '0 24px',
            background: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
            position: 'sticky',
            top: 0,
            zIndex: 100,
          }}
        >
          <Button
            type="text"
            icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
            onClick={() => setCollapsed(!collapsed)}
            style={{ fontSize: 16, width: 64, height: 64 }}
          />
          <Space>
            {/* 编辑模式切换按钮 */}
            {canEdit && !isEditMode && (
              <Badge dot status="processing">
                <Button
                  type="primary"
                  icon={<EditOutlined />}
                  onClick={toggleEditMode}
                  style={{ background: '#fa8c16', borderColor: '#fa8c16' }}
                >
                  进入编辑模式
                </Button>
              </Badge>
            )}
            {currentUser ? (
              <Dropdown menu={{ items: userMenuItems, onClick: handleUserMenuClick }}>
                <Space style={{ cursor: 'pointer' }}>
                  <Avatar style={{ backgroundColor: '#1890ff' }}>
                    {currentUser.displayName.charAt(0)}
                  </Avatar>
                  <span>{currentUser.displayName}</span>
                  {getRoleTag(currentUser.role)}
                </Space>
              </Dropdown>
            ) : (
              <Button type="primary" onClick={() => navigate('/login')}>
                登录
              </Button>
            )}
          </Space>
        </Header>
        <Content
          style={{
            margin: 16,
            padding: 24,
            background: '#fff',
            borderRadius: 8,
            minHeight: 'calc(100vh - 112px)',
            overflow: 'auto',
          }}
        >
          {children}
        </Content>
      </AntLayout>
    </AntLayout>
  );
}
