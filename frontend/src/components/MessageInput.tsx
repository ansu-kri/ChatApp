import { useCallback, useEffect, useRef, useState } from "react";
import { uploadMedia } from "../app/uploadMedia";
import VoiceMessageControls from "./VoiceMessageControls";
// import API from "../app/api";

type Props = {
  message: string;
  setMessage: (val: string) => void;
  onSend: () => void;
  socket?: WebSocket | null;
  meId?: string;
  receiverId?: string;
};

export default function MessageInput({
  message,
  setMessage,
  onSend,
  socket,
  meId,
  receiverId,
}: Props) {
  const voiceSendRef = useRef<(() => void) | null>(null);
  const registerVoiceSend = useCallback((handler: (() => void) | null) => {
    voiceSendRef.current = handler;
  }, []);

  const typingActiveRef = useRef(false);
  const typingStartRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopTyping = useCallback(() => {
    if (typingStartRef.current) clearTimeout(typingStartRef.current);
    if (typingStopRef.current) clearTimeout(typingStopRef.current);
    typingStartRef.current = null;
    typingStopRef.current = null;
    if (
      typingActiveRef.current &&
      socket?.readyState === WebSocket.OPEN &&
      receiverId
    ) {
      socket.send(
        JSON.stringify({ type: "typing", receiverId, active: false }),
      );
    }
    typingActiveRef.current = false;
  }, [socket, receiverId]);

  useEffect(() => () => stopTyping(), [stopTyping]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [showEmoji, setShowEmoji] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState("");

  const handleTyping = (value: string) => {
    if (!value.trim()) {
      stopTyping();
      return;
    }
    if (!socket || !meId || !receiverId || socket.readyState !== WebSocket.OPEN)
      return;
    if (!typingActiveRef.current && !typingStartRef.current) {
      typingStartRef.current = setTimeout(() => {
        typingStartRef.current = null;
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(
            JSON.stringify({ type: "typing", receiverId, active: true }),
          );
          typingActiveRef.current = true;
        }
      }, 200);
    }
    if (typingStopRef.current) clearTimeout(typingStopRef.current);
    typingStopRef.current = setTimeout(stopTyping, 1600);
  };

  const handleFilePick = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadError("");
    const allowed = [
      "image/jpeg",
      "image/png",
      "image/gif",
      "image/webp",
      "video/mp4",
      "video/webm",
    ];
    if (!allowed.includes(file.type)) {
      setUploadError("Choose a JPEG, PNG, GIF, WebP, MP4, or WebM file.");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setUploadError("Files must be 25 MB or smaller.");
      return;
    }
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setUploadError("Chat is reconnecting. Try again shortly.");
      return;
    }
    try {
      setUploadProgress(0);
      const uploaded = await uploadMedia(file, setUploadProgress);
      socket.send(
        JSON.stringify({
          type: "message",
          senderId: meId,
          receiverId,
          message: "",
          attachmentUrl: uploaded.mediaUrl,
          mediaType: uploaded.mediaType,
          fileName: uploaded.fileName,
          mediaPublicId: uploaded.publicId,
          mediaResourceType: uploaded.resourceType,
        }),
      );
      stopTyping();
      setUploadProgress(null);
    } catch (error) {
      setUploadProgress(null);
      setUploadError(
        error instanceof Error
          ? error.message
          : "Upload failed. Please try again.",
      );
    }
  };

  const addEmoji = (emoji: string) => {
    setMessage(message + emoji);
  };

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl">
      <div className="message-input-row flex min-w-0 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] px-2 py-1.5">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm"
          className="hidden"
          onChange={handleFileChange}
        />

        <div className="message-input-tools flex shrink-0 items-center gap-1">
          <button
            onClick={() => setShowEmoji(!showEmoji)}
            className="p-2 rounded-xl hover:bg-gray-100 active:scale-95 transition"
          >
            😊
          </button>

          <button
            onClick={handleFilePick}
            className="p-2 rounded-xl hover:bg-gray-100 active:scale-95 transition"
          >
            📎
          </button>

          <VoiceMessageControls
            socket={socket}
            meId={meId}
            receiverId={receiverId}
            message={message}
            setMessage={setMessage}
            onBeforeSend={stopTyping}
            registerSendHandler={registerVoiceSend}
          />
        </div>

        <input
          type="text"
          aria-label="Type a message"
          enterKeyHint="send"
          autoComplete="off"
          value={message}
          onChange={(e) => {
            setMessage(e.target.value);
            handleTyping(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              if (voiceSendRef.current) {
                voiceSendRef.current();
                return;
              }
              stopTyping();
              onSend();
            }
          }}
          className="message-text-field min-w-0 flex-1 bg-transparent px-1.5 py-2 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
          placeholder="Type a message..."
        />

        <button
          onClick={() => {
            if (voiceSendRef.current) {
              voiceSendRef.current();
              return;
            }
            stopTyping();
            onSend();
          }}
          className="message-send-button shrink-0 rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-medium text-white transition-colors hover:brightness-95 active:scale-[0.98]"
        >
          Send
        </button>
      </div>

      {uploadProgress !== null && (
        <div className="mx-2 mt-2 text-sm text-gray-600" role="status">
          Uploading media: {uploadProgress}%
          <progress className="ml-2 w-40" max="100" value={uploadProgress} />
        </div>
      )}
      {uploadError && (
        <p className="mx-2 mt-2 text-sm text-red-600" role="alert">
          {uploadError}
        </p>
      )}
      {showEmoji && (
        <div className="mt-2 flex gap-2 flex-wrap bg-white border rounded-xl p-2 shadow">
          {["😀", "😂", "😍", "😎", "😭", "👍", "🔥", "🎉"].map((e) => (
            <button
              key={e}
              onClick={() => addEmoji(e)}
              className="text-xl hover:scale-110 transition"
            >
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
