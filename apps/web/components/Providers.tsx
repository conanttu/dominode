"use client";

import { ConfigProvider, theme } from "antd";
import type { ReactNode } from "react";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConfigProvider
      theme={{
        algorithm: theme.defaultAlgorithm,
        token: {
          colorPrimary: "#2563eb",
          colorInfo: "#2563eb",
          colorSuccess: "#16a34a",
          colorWarning: "#f59e0b",
          colorError: "#dc2626",
          colorText: "#172033",
          colorTextSecondary: "#667085",
          colorBgBase: "#f6f8fb",
          colorBgContainer: "#ffffff",
          colorBorder: "#e5e7eb",
          borderRadius: 12,
          fontFamily: "Manrope, PingFang SC, Microsoft YaHei, sans-serif"
        },
        components: {
          Button: { controlHeight: 38, borderRadius: 10 },
          Card: { borderRadiusLG: 14 },
          Input: { borderRadius: 10 },
          Layout: { bodyBg: "transparent", siderBg: "transparent" }
        }
      }}
    >
      {children}
    </ConfigProvider>
  );
}
