import React, { useState } from 'react';
import { Card, Form, Input, Button, Switch, InputNumber, Typography, Space, message, Divider, Tag } from 'antd';
import { SaveOutlined } from '@ant-design/icons';
import { useAppStore } from '@/store';

const { Title, Text } = Typography;

export default function SettingsPage() {
  const { config, setConfig, dingtalkConfig, emailConfig } = useAppStore();
  const [form] = Form.useForm();

  const handleSave = () => {
    const values = form.getFieldsValue();
    setConfig({
      defaultDailyHours: values.defaultDailyHours,
      fiscalYear: values.fiscalYear,
      guestGanttEnabled: values.guestGanttEnabled,
    });
    message.success('配置已保存');
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h2 style={{ margin: 0 }}>系统配置</h2>
        <Button type="primary" icon={<SaveOutlined />} onClick={handleSave}>
          保存配置
        </Button>
      </div>

      {/* 基本配置 */}
      <Card title="基本配置" style={{ marginBottom: 16 }}>
        <Form
          form={form}
          layout="vertical"
          initialValues={{
            defaultDailyHours: config.defaultDailyHours,
            fiscalYear: config.fiscalYear,
            guestGanttEnabled: config.guestGanttEnabled,
          }}
        >
          <Form.Item
            name="defaultDailyHours"
            label="默认日工时"
            extra="系统默认的每日标准工作时长（小时）"
          >
            <InputNumber min={1} max={24} style={{ width: 200 }} />
          </Form.Item>

          <Form.Item
            name="fiscalYear"
            label="当前财年"
            extra="用于工时计算和统计的当前年份"
          >
            <InputNumber min={2020} max={2030} style={{ width: 200 }} />
          </Form.Item>

          <Form.Item
            name="guestGanttEnabled"
            label="允许访客查看甘特图"
            valuePropName="checked"
            extra="开启后，未登录用户可通过链接访问甘特图视图"
          >
            <Switch />
          </Form.Item>
        </Form>
      </Card>

      {/* 节假日配置 */}
      <Card title="节假日配置" style={{ marginBottom: 16 }}>
        <div style={{ marginBottom: 16 }}>
          <Text strong>法定节假日（{config.holidays.length}天）</Text>
          <div style={{ marginTop: 8 }}>
            {config.holidays.slice(0, 10).map((h, i) => (
              <Tag key={i} style={{ margin: '2px' }}>{h}</Tag>
            ))}
            {config.holidays.length > 10 && (
              <Tag style={{ margin: '2px' }}>+{config.holidays.length - 10}天</Tag>
            )}
          </div>
        </div>

        <div>
          <Text strong>调休上班日（{config.workdayOverrides.length}天）</Text>
          <div style={{ marginTop: 8 }}>
            {config.workdayOverrides.map((w, i) => (
              <Tag key={i} color="blue" style={{ margin: '2px' }}>{w}</Tag>
            ))}
          </div>
        </div>
      </Card>

      {/* 集成配置 */}
      <Card title="集成配置">
        <div style={{ marginBottom: 16 }}>
          <Space>
            <Text strong>钉钉集成</Text>
            <Tag color={dingtalkConfig?.isEnabled ? 'green' : 'default'}>
              {dingtalkConfig?.isEnabled ? '已配置' : '未配置'}
            </Tag>
          </Space>
          <div style={{ marginTop: 8 }}>
            <Text type="secondary">
              {dingtalkConfig?.isEnabled
                ? `已配置应用：${dingtalkConfig.appKey}`
                : '请在钉钉开放平台创建应用后配置'}
            </Text>
          </div>
          <Button type="link" style={{ padding: 0 }} disabled>
            配置钉钉
          </Button>
          <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
            （预留接口）
          </Text>
        </div>

        <Divider style={{ margin: '16px 0' }} />

        <div>
          <Space>
            <Text strong>邮件周报</Text>
            <Tag color={emailConfig?.isEnabled ? 'green' : 'default'}>
              {emailConfig?.isEnabled ? '已配置' : '未配置'}
            </Tag>
          </Space>
          <div style={{ marginTop: 8 }}>
            <Text type="secondary">
              {emailConfig?.isEnabled
                ? `已配置发件人：${emailConfig.senderEmail}`
                : '请配置SMTP发送设置'}
            </Text>
          </div>
          <Button type="link" style={{ padding: 0 }} disabled>
            配置邮件
          </Button>
          <Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
            （预留接口）
          </Text>
        </div>
      </Card>
    </div>
  );
}
