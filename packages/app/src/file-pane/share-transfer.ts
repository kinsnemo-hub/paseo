import type { DaemonClient, FileUploadResult } from "@getpaseo/client/internal/daemon-client";
import { FILE_UPLOAD_MAX_BYTES } from "@/attachments/upload-limit";
import type { FilePreviewReadTarget } from "@/file-explorer/preview-target";

export interface ConversationShareFile {
  target: FilePreviewReadTarget;
  fileName: string;
  size: number;
}

export type ConversationSharePhase = "reading" | "uploading" | "sending";
type UploadedFile = NonNullable<FileUploadResult["file"]>;

export function createConversationFileShare(input: {
  file: ConversationShareFile;
  agentId: string;
  messageId: string;
  text: string;
}) {
  let attachment: UploadedFile | undefined;

  return async function share({
    source,
    destination,
    onPhase,
    errors,
  }: {
    source: Pick<DaemonClient, "readFile"> | null;
    destination: Pick<DaemonClient, "uploadFile" | "sendAgentMessage">;
    onPhase: (phase: ConversationSharePhase) => void;
    errors: { disconnected: string; tooLarge: string; incomplete: string; upload: string };
  }): Promise<void> {
    if (!attachment) {
      if (input.file.size > FILE_UPLOAD_MAX_BYTES) throw new Error(errors.tooLarge);
      if (!source) throw new Error(errors.disconnected);

      onPhase("reading");
      const { cwd, path } = input.file.target;
      const { bytes, size, mime, modifiedAt } = await source.readFile(
        cwd,
        path,
        undefined,
        FILE_UPLOAD_MAX_BYTES,
        0,
      );
      if (size > FILE_UPLOAD_MAX_BYTES) throw new Error(errors.tooLarge);
      if (bytes.byteLength !== size) throw new Error(errors.incomplete);

      onPhase("uploading");
      const result = await destination.uploadFile({
        bytes,
        fileName: input.file.fileName,
        mimeType: mime || "application/octet-stream",
        modifiedAt,
      });
      if (result.error || !result.file) throw new Error(result.error ?? errors.upload);
      attachment = result.file;
    }

    onPhase("sending");
    // A retry after an interrupted acknowledgement reuses both the upload and the message receipt.
    // The daemon's canonical timeline persists prompt text on every compatible host.
    const text = [input.text, attachment.fileName, attachment.path].join("\n");
    await destination.sendAgentMessage(input.agentId, text, {
      messageId: input.messageId,
      activeTurnBehavior: "steer",
      attachments: [attachment],
    });
  };
}
