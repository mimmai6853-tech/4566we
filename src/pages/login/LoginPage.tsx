import React, { useState, useEffect } from 'react';
import { Form, Input, Button, Checkbox, Card, Typography, Space, message, Modal } from 'antd';
import { UserOutlined, LockOutlined, SafetyOutlined, EyeInvisibleOutlined, EyeTwoTone } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '@/store';

const { Title, Text } = Typography;

interface LoginForm {
  username: string;
  password: string;
  rememberMe: boolean;
}

interface PasswordForm {
  newPassword: string;
  confirmPassword: string;
}

// 六边形 Logo 组件
const HexagonLogo = () => (
  <svg width="80" height="80" viewBox="0 0 100 100" fill="none">
    <defs>
      <linearGradient id="hexGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#60A5FA" />
        <stop offset="100%" stopColor="#3B82F6" />
      </linearGradient>
    </defs>
    <polygon
      points="50,5 93,27.5 93,72.5 50,95 7,72.5 7,27.5"
      fill="url(#hexGrad1)"
      stroke="#fff"
      strokeWidth="2"
    />
    <polygon
      points="50,20 75,35 75,65 50,80 25,65 25,35"
      fill="none"
      stroke="rgba(255,255,255,0.5)"
      strokeWidth="1.5"
    />
    <text x="50" y="55" textAnchor="middle" fill="#fff" fontSize="24" fontWeight="bold">
      制
    </text>
  </svg>
);

// 背景装饰元素
const BackgroundDecorations = () => (
  <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
    {/* 渐变圆形 */}
    <div style={{
      position: 'absolute',
      top: '10%',
      left: '5%',
      width: 200,
      height: 200,
      borderRadius: '50%',
      background: 'radial-gradient(circle, rgba(96,165,250,0.3) 0%, transparent 70%)',
      animation: 'float1 8s ease-in-out infinite',
    }} />
    <div style={{
      position: 'absolute',
      bottom: '15%',
      right: '10%',
      width: 300,
      height: 300,
      borderRadius: '50%',
      background: 'radial-gradient(circle, rgba(147,197,253,0.25) 0%, transparent 70%)',
      animation: 'float2 10s ease-in-out infinite',
    }} />
    <div style={{
      position: 'absolute',
      top: '40%',
      right: '20%',
      width: 150,
      height: 150,
      borderRadius: '50%',
      background: 'radial-gradient(circle, rgba(59,130,246,0.2) 0%, transparent 70%)',
      animation: 'float3 12s ease-in-out infinite',
    }} />
    {/* 网格线 */}
    <svg width="100%" height="100%" style={{ position: 'absolute', opacity: 0.1 }}>
      <defs>
        <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#fff" strokeWidth="0.5" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#grid)" />
    </svg>
    {/* 浮动球体 */}
    <div style={{
      position: 'absolute',
      top: '25%',
      left: '30%',
      width: 20,
      height: 20,
      borderRadius: '50%',
      background: 'rgba(255,255,255,0.8)',
      boxShadow: '0 0 20px rgba(255,255,255,0.5)',
      animation: 'float4 6s ease-in-out infinite',
    }} />
    <div style={{
      position: 'absolute',
      bottom: '30%',
      left: '15%',
      width: 12,
      height: 12,
      borderRadius: '50%',
      background: 'rgba(147,197,253,0.9)',
      animation: 'float5 8s ease-in-out infinite',
    }} />
    <div style={{
      position: 'absolute',
      top: '60%',
      left: '8%',
      width: 16,
      height: 16,
      borderRadius: '50%',
      background: 'rgba(96,165,250,0.7)',
      animation: 'float6 7s ease-in-out infinite',
    }} />
  </div>
);

// 动画样式
const AnimationStyles = () => (
  <style>{`
    @keyframes float1 {
      0%, 100% { transform: translate(0, 0) scale(1); }
      50% { transform: translate(20px, -30px) scale(1.1); }
    }
    @keyframes float2 {
      0%, 100% { transform: translate(0, 0) scale(1); }
      50% { transform: translate(-30px, 20px) scale(1.05); }
    }
    @keyframes float3 {
      0%, 100% { transform: translate(0, 0); }
      50% { transform: translate(15px, -20px); }
    }
    @keyframes float4 {
      0%, 100% { transform: translate(0, 0) rotate(0deg); }
      50% { transform: translate(10px, -15px) rotate(10deg); }
    }
    @keyframes float5 {
      0%, 100% { transform: translate(0, 0); opacity: 0.9; }
      50% { transform: translate(15px, 10px); opacity: 0.6; }
    }
    @keyframes float6 {
      0%, 100% { transform: translate(0, 0); }
      50% { transform: translate(-10px, 15px); }
    }
  `}</style>
);

export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);
  const [tempUser, setTempUser] = useState<any>(null);
  const [form] = Form.useForm<LoginForm>();
  const [passwordForm] = Form.useForm<PasswordForm>();
  const navigate = useNavigate();
  const { accounts, setCurrentUser, updateAccount } = useAppStore();

  const onFinish = async (values: LoginForm) => {
    setLoading(true);
    await new Promise(resolve => setTimeout(resolve, 500));

    const account = accounts.find(a => a.username === values.username && a.isActive);

    if (!account) {
      message.error('用户名不存在或账号已被禁用');
      setLoading(false);
      return;
    }

    if (account.passwordHash !== values.password) {
      message.error('密码错误');
      setLoading(false);
      return;
    }

    if (account.mustChangePassword) {
      setTempUser(account);
      setShowPasswordModal(true);
      setLoading(false);
      return;
    }

    setCurrentUser(account);
    message.success(`欢迎回来，${account.displayName}！`);

    if (values.rememberMe) {
      localStorage.setItem('rememberedUser', values.username);
    }

    navigate('/dashboard');
    setLoading(false);
  };

  const onPasswordFinish = async (values: PasswordForm) => {
    if (values.newPassword !== values.confirmPassword) {
      message.error('两次输入的密码不一致');
      return;
    }

    if (values.newPassword.length < 6) {
      message.error('密码长度不能少于6位');
      return;
    }

    setPasswordLoading(true);
    await new Promise(resolve => setTimeout(resolve, 500));

    updateAccount(tempUser.id, {
      passwordHash: values.newPassword,
      mustChangePassword: false,
    });

    const updatedAccount = { ...tempUser, passwordHash: values.newPassword, mustChangePassword: false };
    setCurrentUser(updatedAccount);

    message.success('密码修改成功！');
    setShowPasswordModal(false);
    setPasswordLoading(false);
    navigate('/dashboard');
  };

  useEffect(() => {
    const remembered = localStorage.getItem('rememberedUser');
    if (remembered) {
      form.setFieldValue('username', remembered);
      form.setFieldValue('rememberMe', true);
    }
  }, []);

  return (
    <>
      <AnimationStyles />
      <div style={{
        minHeight: '100vh',
        display: 'flex',
        background: '#f0f4f8',
      }}>
        {/* 左侧品牌区域 */}
        <div style={{
          flex: '0 0 45%',
          background: 'linear-gradient(135deg, #1e3a5f 0%, #2563eb 50%, #3b82f6 100%)',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 40,
          overflow: 'hidden',
        }}>
          <BackgroundDecorations />

          {/* Logo 和品牌 */}
          <div style={{
            position: 'relative',
            zIndex: 1,
            textAlign: 'center',
            marginBottom: 40,
          }}>
            <HexagonLogo />
          </div>

          <div style={{ position: 'relative', zIndex: 1, textAlign: 'center' }}>
            <Title level={1} style={{
              color: '#fff',
              fontSize: 42,
              fontWeight: 800,
              marginBottom: 12,
              textShadow: '0 2px 10px rgba(0,0,0,0.2)',
              letterSpacing: 4,
            }}>
              制片小管家
            </Title>
            <Text style={{
              color: 'rgba(255,255,255,0.85)',
              fontSize: 16,
              letterSpacing: 2,
            }}>
              动画影视制作工时管理系统
            </Text>
          </div>

          {/* 底部安全提示 */}
          <div style={{
            position: 'absolute',
            bottom: 30,
            left: 0,
            right: 0,
            textAlign: 'center',
            zIndex: 1,
          }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 24px',
              background: 'rgba(255,255,255,0.1)',
              backdropFilter: 'blur(10px)',
              borderRadius: 24,
              border: '1px solid rgba(255,255,255,0.2)',
            }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                <path d="M12 2L4 6V12C4 16.42 7.16 20.54 12 22C16.84 20.54 20 16.42 20 12V6L12 2Z" stroke="#fff" strokeWidth="2" fill="none"/>
                <path d="M9 12L11 14L15 10" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 13 }}>
                数据安全 · 操作可追溯
              </Text>
            </div>
          </div>
        </div>

        {/* 右侧登录表单区域 */}
        <div style={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 40,
          background: '#f0f4f8',
        }}>
          <Card
            style={{
              width: 420,
              boxShadow: '0 4px 24px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.04)',
              borderRadius: 16,
              border: 'none',
            }}
            styles={{ body: { padding: 40 } }}
          >
            <div style={{ marginBottom: 32 }}>
              <Title level={3} style={{ marginBottom: 8, color: '#1e3a5f' }}>
                欢迎回来
              </Title>
              <Text type="secondary">
                请输入您的账号信息登录系统
              </Text>
            </div>

            <Form
              form={form}
              name="login"
              onFinish={onFinish}
              autoComplete="off"
              size="large"
            >
              <Form.Item
                name="username"
                rules={[{ required: true, message: '请输入用户名' }]}
              >
                <Input
                  prefix={<UserOutlined style={{ color: '#94a3b8' }} />}
                  placeholder="用户名"
                  style={{ borderRadius: 10, height: 48 }}
                />
              </Form.Item>

              <Form.Item
                name="password"
                rules={[{ required: true, message: '请输入密码' }]}
              >
                <Input.Password
                  prefix={<LockOutlined style={{ color: '#94a3b8' }} />}
                  placeholder="密码"
                  iconRender={(visible) => visible ? <EyeTwoTone /> : <EyeInvisibleOutlined />}
                  style={{ borderRadius: 10, height: 48 }}
                />
              </Form.Item>

              <Form.Item name="rememberMe" valuePropName="checked">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Checkbox style={{ color: '#64748b' }}>记住我</Checkbox>
                  <Text type="secondary" style={{ fontSize: 13, cursor: 'pointer' }}>
                    忘记密码？
                  </Text>
                </div>
              </Form.Item>

              <Form.Item style={{ marginBottom: 24 }}>
                <Button
                  type="primary"
                  htmlType="submit"
                  loading={loading}
                  block
                  style={{
                    height: 52,
                    borderRadius: 12,
                    fontSize: 16,
                    fontWeight: 600,
                    background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
                    border: 'none',
                    boxShadow: '0 4px 14px rgba(37,99,235,0.4)',
                  }}
                >
                  登 录
                </Button>
              </Form.Item>
            </Form>

            {/* 底部装饰 */}
            <div style={{
              marginTop: 24,
              paddingTop: 20,
              borderTop: '1px solid #f1f5f9',
              textAlign: 'center',
            }}>
              <Space size={4}>
                <SafetyOutlined style={{ color: '#94a3b8', fontSize: 14 }} />
                <Text type="secondary" style={{ fontSize: 12 }}>
                  本系统采用数据加密传输，保障您的信息安全
                </Text>
              </Space>
            </div>
          </Card>
        </div>
      </div>

      {/* 首次登录修改密码弹窗 */}
      <Modal
        title="首次登录请修改密码"
        open={showPasswordModal}
        footer={null}
        closable={false}
        maskClosable={false}
      >
        <p style={{ marginBottom: 16 }}>
          欢迎 {tempUser?.displayName}，为了账户安全，请设置您的新密码。
        </p>
        <Form
          form={passwordForm}
          layout="vertical"
          onFinish={onPasswordFinish}
        >
          <Form.Item
            name="newPassword"
            label="新密码"
            rules={[
              { required: true, message: '请输入新密码' },
              { min: 6, message: '密码长度不能少于6位' },
            ]}
          >
            <Input.Password placeholder="请输入新密码" />
          </Form.Item>

          <Form.Item
            name="confirmPassword"
            label="确认密码"
            dependencies={['newPassword']}
            rules={[
              { required: true, message: '请确认密码' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('newPassword') === value) {
                    return Promise.resolve();
                  }
                  return Promise.reject(new Error('两次输入的密码不一致'));
                },
              }),
            ]}
          >
            <Input.Password placeholder="请再次输入密码" />
          </Form.Item>

          <Form.Item style={{ marginBottom: 0, marginTop: 24 }}>
            <Button
              type="primary"
              htmlType="submit"
              loading={passwordLoading}
              block
            >
              确认修改并登录
            </Button>
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
