"use client";

import {
  AppstoreOutlined,
  DatabaseOutlined,
  RobotOutlined,
  SearchOutlined
} from "@ant-design/icons";
import { Layout, Menu } from "antd";
import type { ReactNode } from "react";
import { useMemo } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CreateItemDrawer } from "./CreateItemDrawer";

const { Sider, Content } = Layout;

const items = [
  { key: "/search", icon: <SearchOutlined />, label: "Search" },
  { key: "/kanban", icon: <AppstoreOutlined />, label: "Kanban" },
  { key: "/materials", icon: <DatabaseOutlined />, label: "Materials" },
  { key: "/agents", icon: <RobotOutlined />, label: "Agent" }
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const selectedKey = useMemo(() => {
    if (pathname.startsWith("/agents")) return "/agents";
    if (pathname.startsWith("/materials")) return "/materials";
    if (pathname.startsWith("/kanban")) return "/kanban";
    return "/search";
  }, [pathname]);

  return (
    <Layout className="app-shell">
      <Sider className="sidebar" width={88} breakpoint="lg" collapsedWidth={56}>
        <div className="brand-block">
          <img className="brand-logo" src="/cowork-logo.svg" alt="Cowork" />
        </div>
        <Menu
          mode="inline"
          className="side-menu"
          inlineCollapsed
          selectedKeys={[selectedKey]}
          items={items}
          onClick={({ key }) => router.push(key)}
        />
      </Sider>
      <Content className="content-shell">{children}</Content>
      <CreateItemDrawer />
    </Layout>
  );
}
