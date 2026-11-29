import { describe, expect, it, vi } from "vitest";
import { FILE_UPLOAD_MAX_BYTES } from "@/attachments/upload-limit";
import { createConversationFileShare } from "./share-transfer";

const file = {
  target: { cwd: "F:/example/downloads", path: "plugin.zip" },
  fileName: "plugin.zip",
  size: 4,
};
const bytes = Uint8Array.of(80, 75, 3, 4);
const modifiedAt = "2026-11-26T00:00:00.000Z";
const metadata = {
  path: file.target.path,
  size: file.size,
  mime: "application/zip",
  kind: "binary",
  modifiedAt,
} as const;
const attachment = {
  type: "uploaded_file",
  id: "upload-id",
  path: "/destination/uploads/upload-id/plugin.zip",
  fileName: file.fileName,
  size: file.size,
  mimeType: metadata.mime,
} as const;
const errors = {
  disconnected: "Source offline",
  tooLarge: "Too large",
  incomplete: "Incomplete",
  upload: "Upload failed",
};

function createTransfer() {
  return createConversationFileShare({
    file,
    agentId: "target-agent",
    messageId: "share-id",
    text: "Shared a file.",
  });
}

function createClients() {
  return {
    source: { readFile: vi.fn().mockResolvedValue({ ...metadata, bytes }) },
    destination: {
      uploadFile: vi.fn().mockResolvedValue({ requestId: "upload", file: attachment, error: null }),
      sendAgentMessage: vi.fn().mockResolvedValue(undefined),
    },
    onPhase: vi.fn(),
    errors,
  };
}

describe("share a conversation file", () => {
  it("relays the same binary file from the source host and posts the destination's attachment", async () => {
    const clients = createClients();
    await createTransfer()(clients);

    expect(clients.source.readFile).toHaveBeenCalledExactlyOnceWith(
      file.target.cwd,
      file.target.path,
      undefined,
      FILE_UPLOAD_MAX_BYTES,
      0,
    );
    expect(clients.destination.uploadFile).toHaveBeenCalledExactlyOnceWith({
      bytes,
      fileName: file.fileName,
      mimeType: metadata.mime,
      modifiedAt,
    });
    expect(clients.destination.sendAgentMessage).toHaveBeenCalledExactlyOnceWith(
      "target-agent",
      `Shared a file.\n${attachment.fileName}\n${attachment.path}`,
      { messageId: "share-id", activeTurnBehavior: "steer", attachments: [attachment] },
    );
    expect(clients.onPhase.mock.calls).toEqual([["reading"], ["uploading"], ["sending"]]);
  });

  it("retries the existing share without uploading again after a lost send acknowledgement", async () => {
    const clients = createClients();
    clients.destination.sendAgentMessage.mockRejectedValueOnce(new Error("Disconnected"));
    const share = createTransfer();

    await expect(share(clients)).rejects.toThrow("Disconnected");
    await share({ ...clients, source: null });

    expect(clients.source.readFile).toHaveBeenCalledTimes(1);
    expect(clients.destination.uploadFile).toHaveBeenCalledTimes(1);
    expect(clients.destination.sendAgentMessage.mock.calls).toEqual([
      clients.destination.sendAgentMessage.mock.calls[0],
      clients.destination.sendAgentMessage.mock.calls[0],
    ]);
  });

  it("rejects a partial source transfer before uploading or sending", async () => {
    const clients = createClients();
    clients.source.readFile.mockResolvedValueOnce({ ...metadata, bytes: bytes.subarray(0, 2) });

    await expect(createTransfer()(clients)).rejects.toThrow(errors.incomplete);
    expect(clients.destination.uploadFile).not.toHaveBeenCalled();
    expect(clients.destination.sendAgentMessage).not.toHaveBeenCalled();
  });
});
