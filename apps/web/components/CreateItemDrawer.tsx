"use client";

import { FileAddOutlined, PlusOutlined, SendOutlined } from "@ant-design/icons";
import { Button, Drawer, FloatButton, Input, Segmented, Space, Tag, Upload, message } from "antd";
import type { UploadFile } from "antd/es/upload/interface";
import { useMemo, useState } from "react";
import { createItem } from "../lib/api";
import type { ItemKind, MaterialType } from "../lib/types";

function detectMaterialType(content: string, files: UploadFile[]): MaterialType {
  const clean = content.trim();
  if (/^https?:\/\//i.test(clean) && files.length === 0) return "link";
  if (files.length > 0 && files.every((file) => file.type?.startsWith("image/"))) return "image";
  if (files.length > 0) return "file";
  return "note";
}

export function CreateItemDrawer() {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ItemKind>("material");
  const [content, setContent] = useState("");
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const title = useMemo(() => kind === "task" ? "新增任务" : "新增物料", [kind]);
  const placeholder = kind === "task"
    ? "写下任务目标、背景、验收标准或任何附件说明..."
    : "写下一段语料、想法、资料说明，或直接上传附件/图片...";

  async function submit() {
    if (!content.trim() && fileList.length === 0) {
      message.warning("请输入内容，或上传至少一个附件。");
      return;
    }

    const formData = new FormData();
    formData.append("kind", kind);
    formData.append("content", content);
    formData.append("metadata", JSON.stringify({ source: "quick-create" }));

    if (kind === "task") {
      formData.append("taskStatus", "todo");
      formData.append("priority", "medium");
    } else {
      formData.append("materialType", detectMaterialType(content, fileList));
    }

    for (const file of fileList) {
      if (file.originFileObj) formData.append("files", file.originFileObj);
    }

    setSubmitting(true);
    try {
      const created = await createItem(formData);
      message.success(kind === "task" ? "任务已创建。" : "物料已创建。");
      window.dispatchEvent(new CustomEvent("dominode:item-created", { detail: created }));
      setContent("");
      setFileList([]);
      setOpen(false);
    } catch (error) {
      message.error(error instanceof Error ? error.message : "提交失败");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <FloatButton
        className="create-float"
        type="primary"
        icon={<PlusOutlined />}
        tooltip="新增物料 / 任务"
        onClick={() => setOpen(true)}
      />
      <Drawer title={title} width={520} open={open} onClose={() => setOpen(false)}>
        <Space direction="vertical" size="large" style={{ width: "100%" }}>
          <Segmented
            block
            value={kind}
            onChange={(value) => setKind(value as ItemKind)}
            options={[
              { label: "新增物料", value: "material" },
              { label: "新增任务", value: "task" }
            ]}
          />

          <div className="quick-compose">
            <Input.TextArea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder={placeholder}
              autoSize={{ minRows: 9, maxRows: 15 }}
              className="quick-compose-input"
            />
            <Upload
              multiple
              fileList={fileList}
              beforeUpload={() => false}
              onChange={({ fileList: nextList }) => setFileList(nextList)}
              showUploadList={false}
            >
              <Button className="compose-upload" icon={<FileAddOutlined />}>附件</Button>
            </Upload>
          </div>

          <Button type="primary" size="large" block icon={<SendOutlined />} loading={submitting} onClick={submit}>
            提交
          </Button>
        </Space>
      </Drawer>
    </>
  );
}
