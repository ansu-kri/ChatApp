import Sidebar from "../components/Sidebar";
import ChatWindow from "../components/ChatWindow";
import type { ChatUser } from "../components/types";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  userApis,
  useGetUsersQuery,
  useGetConversationsQuery,
} from "../app/userApi";
import CreateGroupModal from "@/components/CreateGroupModal";
import { useGetGroupsQuery } from "@/app/groupApi";
import { useDispatch, useSelector } from "react-redux";
import apiSlice from "@/app/api";
import type { AppDispatch, RootState } from "@/app/store";
import type { Group } from "../components/Sidebar";
import GroupChatWindow from "@/components/GroupChatWindow";
import { subscribePrivateSocket } from "@/socket/socket";
import toast from "react-hot-toast";
import { API_BASE_URL } from "@/app/api";
import CallManager from "@/components/CallManager";
import CallHistory from "@/components/CallHistory";
import NewChatModal from "@/components/NewChatModal";
import { useStartConversationMutation } from "@/app/messageApi";

export default function Chat() {
  const { data: apiUsers = [], isLoading } = useGetUsersQuery();
  const { data: apiConversations = [], isLoading: conversationsLoading } =
    useGetConversationsQuery();
  const [startConversation] = useStartConversationMutation();
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);

  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
  const [liveLastSeen, setLiveLastSeen] = useState<Record<string, string>>({});
  const [selectedUser, setSelectedUser] = useState<ChatUser | null>(null);
  const [outgoingCall, setOutgoingCall] = useState<{
    user: ChatUser;
    type: "audio" | "video";
  } | null>(null);
  const [contactInfoOpen, setContactInfoOpen] = useState(false);
  const [, setRecentMessages] = useState<Record<string, string>>({});
  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
  const [callHistoryOpen, setCallHistoryOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"chats" | "groups">("chats");
  const userId = useSelector((state: RootState) => state.auth.user?.userId);
  const dispatch = useDispatch<AppDispatch>();
  // console.log("userId", userId);
  const { data: groups = [], refetch } = useGetGroupsQuery(userId || "", {
    skip: !userId,
    refetchOnMountOrArgChange: true,
  });

  useEffect(() => {
    if (userId) refetch();
  }, [userId, refetch]);

  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const activeConversationRef = useRef<{
    userId: string | null;
    groupId: string | null;
  }>({ userId: null, groupId: null });
  useEffect(() => {
    activeConversationRef.current = {
      userId: selectedUser?.id || null,
      groupId: selectedGroup?.id || null,
    };
  }, [selectedUser?.id, selectedGroup?.id]);

  useEffect(() => {
    if (!userId) return;
    let currentSocket: WebSocket | null = null;
    let idleTimer: number | undefined;

    const onMessage = (event: MessageEvent) => {
      const data = JSON.parse(event.data);
      if (data.type === "group_message")
        dispatch(apiSlice.util.invalidateTags(["Groups"]));
      if (data.type === "message" && data.data) {
        dispatch(apiSlice.util.invalidateTags(["Conversation", "User"]));
        const message = data.data;
        const conversationId =
          message.senderId === userId ? message.receiverId : message.senderId;
        dispatch(
          userApis.util.updateQueryData(
            "getUsers",
            undefined,
            (cachedUsers) => {
              const user = cachedUsers.find(
                (candidate) => candidate.id === conversationId,
              );
              if (!user || !message.id) return;

              const preview = message.deleted
                ? "This message was deleted"
                : message.voiceMessage ||
                    message.mediaType?.startsWith("audio/") ||
                    /^voice-message\./i.test(message.fileName || "")
                  ? "\uD83C\uDFA4 Voice message"
                  : message.message || "";

              if (user.latestMessageId === message.id) {
                user.recentMessage = preview;
                user.lastChatAt = message.createdAt || user.lastChatAt;
                return;
              }

              const incomingTime = Date.parse(message.createdAt || "") || 0;
              const currentTime = Date.parse(user.lastChatAt || "") || 0;
              if (
                incomingTime < currentTime ||
                (incomingTime === currentTime &&
                  String(message.id) <= String(user.latestMessageId || ""))
              )
                return;

              user.latestMessageId = message.id;
              user.recentMessage = preview;
              user.lastChatAt = message.createdAt;
              cachedUsers.sort(
                (a, b) =>
                  (Date.parse(b.lastChatAt || "") || 0) -
                  (Date.parse(a.lastChatAt || "") || 0),
              );
            },
          ),
        );
      }
      if (data.type === "message_edited" || data.type === "message_deleted") {
        dispatch(
          userApis.util.updateQueryData(
            "getUsers",
            undefined,
            (cachedUsers) => {
              const user = cachedUsers.find(
                (candidate) => candidate.latestMessageId === data.messageId,
              );
              if (user) {
                user.recentMessage =
                  data.type === "message_deleted"
                    ? "This message was deleted"
                    : data.message;
              }
            },
          ),
        );
      }
      if (data.type === "notification" && data.notification?.id) {
        const notification = data.notification;
        dispatch(apiSlice.util.invalidateTags(["Notifications"]));
        const active = activeConversationRef.current;
        const viewingConversation =
          notification.conversationType === "group"
            ? active.groupId === notification.conversationId
            : active.userId === notification.conversationId;
        if (
          viewingConversation &&
          document.visibilityState === "visible" &&
          document.hasFocus()
        ) {
          const token = localStorage.getItem("token");
          void fetch(
            `${API_BASE_URL}/api/notifications/${notification.id}/read`,
            {
              method: "PATCH",
              headers: token ? { authorization: `Bearer ${token}` } : {},
            },
          ).finally(() =>
            dispatch(apiSlice.util.invalidateTags(["Notifications"])),
          );
        } else if (
          (document.visibilityState !== "visible" || !document.hasFocus()) &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          const browserNotification = new Notification(
            notification.senderName || "New chat activity",
            {
              body: notification.message || "You have a new notification",
              tag: notification.eventId || notification.id,
            },
          );
          browserNotification.onclick = () => {
            window.focus();
            browserNotification.close();
          };
        }
      }
      if (data.type === "seen_update") {
        dispatch(apiSlice.util.invalidateTags(["Conversation", "User"]));
        dispatch(
          userApis.util.updateQueryData(
            "getUsers",
            undefined,
            (cachedUsers) => {
              const conversation = cachedUsers.find(
                (candidate) => candidate.id === data.conversationId,
              );
              if (conversation) conversation.unreadCount = 0;
            },
          ),
        );
      }
      if (data.type === "notifications_read") {
        dispatch(apiSlice.util.invalidateTags(["Notifications", "User"]));
        if (data.conversationId) {
          dispatch(
            userApis.util.updateQueryData(
              "getUsers",
              undefined,
              (cachedUsers) => {
                const conversation = cachedUsers.find(
                  (candidate) => candidate.id === data.conversationId,
                );
                if (conversation) conversation.unreadCount = 0;
              },
            ),
          );
        }
      }
      if (data.type === "online_list") setOnlineUsers(data.users || []);
      if (data.type === "user_online")
        setOnlineUsers((old) =>
          old.includes(data.userId) ? old : [...old, data.userId],
        );
      if (data.type === "user_offline") {
        setOnlineUsers((old) => old.filter((id) => id !== data.userId));
        if (data.lastSeen)
          setLiveLastSeen((old) => ({ ...old, [data.userId]: data.lastSeen }));
      }
      if (data.type === "user_activity")
        setLiveLastSeen((old) => ({ ...old, [data.userId]: data.lastSeen }));
      if (data.type === "group_members_updated") {
        dispatch(apiSlice.util.invalidateTags(["Groups"]));
        if (data.group?.id)
          setSelectedGroup((current) => {
            if (current?.id !== data.group.id) return current;
            return data.group.members?.some(
              (member: { id: string }) => member.id === userId,
            )
              ? data.group
              : null;
          });
      }
      if (
        data.type === "group_system_event" &&
        data.event === "member_removed" &&
        data.memberId === userId
      )
        toast.error("You were removed from a group.");
      if (data.type === "group_deleted") {
        dispatch(apiSlice.util.invalidateTags(["Groups"]));
        if (data.deletedBy !== userId)
          toast("A group you belong to was deleted.");
        setSelectedGroup((current) =>
          current?.id === data.groupId ? null : current,
        );
      }
    };

    const sendActivity = () => {
      if (currentSocket?.readyState === WebSocket.OPEN)
        currentSocket.send(JSON.stringify({ type: "activity" }));
      window.clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        if (currentSocket?.readyState === WebSocket.OPEN)
          currentSocket.send(JSON.stringify({ type: "inactive" }));
      }, 5 * 60_000);
    };

    const bindSocket = (socket: WebSocket) => {
      if (currentSocket === socket) return;
      currentSocket?.removeEventListener("message", onMessage);
      currentSocket?.removeEventListener("open", sendActivity);
      currentSocket = socket;
      socket.addEventListener("message", onMessage);
      socket.addEventListener("open", sendActivity);
      if (socket.readyState === WebSocket.OPEN) sendActivity();
    };

    const unsubscribe = subscribePrivateSocket(userId, bindSocket);
    window.addEventListener("focus", sendActivity);
    window.addEventListener("pointerdown", sendActivity);
    window.addEventListener("keydown", sendActivity);
    window.addEventListener("touchstart", sendActivity);
    return () => {
      unsubscribe();
      currentSocket?.removeEventListener("message", onMessage);
      currentSocket?.removeEventListener("open", sendActivity);
      window.clearTimeout(idleTimer);
      window.removeEventListener("focus", sendActivity);
      window.removeEventListener("pointerdown", sendActivity);
      window.removeEventListener("keydown", sendActivity);
      window.removeEventListener("touchstart", sendActivity);
    };
  }, [userId, dispatch]);

  const users: ChatUser[] = useMemo(
    () =>
      apiUsers.map((user) => ({
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        avatar: user.avatar || "",
        recentMessage: user.recentMessage || "",
        lastChatAt: user.lastChatAt,
        latestMessageId: user.latestMessageId,
        lastChatTime: user.lastChatAt
          ? new Date(user.lastChatAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })
          : "",
        chats: [],
        isOnline: onlineUsers.includes(user.id),
        typing: false,
        unreadCount: user.unreadCount || 0,
        lastSeen: liveLastSeen[user.id] || user.lastSeen || "",
      })),

    [apiUsers, onlineUsers, liveLastSeen],
  );

  const conversations: ChatUser[] = apiConversations.map(
    (user) =>
      users.find((item) => item.id === user.id) || {
        id: user.id,
        name: user.name,
        email: user.email,
        avatar: user.avatar || "",
        recentMessage: user.recentMessage || "",
        lastChatAt: user.lastChatAt,
        latestMessageId: user.latestMessageId,
        lastChatTime: user.lastChatAt
          ? new Date(user.lastChatAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })
          : "",
        chats: [],
        isOnline: onlineUsers.includes(user.id),
        typing: false,
        unreadCount: user.unreadCount || 0,
        lastSeen: liveLastSeen[user.id] || user.lastSeen || "",
      },
  );

  const activeSelectedUser = selectedUser
    ? users.find((candidate) => candidate.id === selectedUser.id) ||
      selectedUser
    : null;

  useEffect(() => {
    if (users.length > 0 && !selectedUser) {
      setSelectedUser(null); // IMPORTANT: start empty
    }
  }, [users]);

  if (isLoading || conversationsLoading) {
    return <div>Loading users...</div>;
  }

  return (
    <div className="theme-app flex h-dvh min-h-0 min-w-0 w-full overflow-hidden bg-[var(--app-bg)]">
      <div
        className={`${selectedUser || selectedGroup ? "hidden md:block" : "block"} h-full min-h-0 w-full shrink-0 md:w-auto md:block`}
      >
        <Sidebar
          users={[...conversations].sort(
            (a, b) =>
              (Date.parse(b.lastChatAt || "") || 0) -
              (Date.parse(a.lastChatAt || "") || 0),
          )}
          groups={groups}
          selectedUser={selectedUser}
          selectedGroup={selectedGroup}
          onSelectUser={(user) => {
            setSelectedGroup(null);
            setSelectedUser(user);
          }}
          onSelectGroup={(group) => {
            setContactInfoOpen(false);
            setSelectedUser(null);
            setSelectedGroup(group);
          }}
          activeTab={activeTab}
          onTabChange={(tab) => {
            setActiveTab(tab);
            if (tab === "chats") {
              setSelectedGroup(null);
            } else {
              setSelectedUser(null);
            }
          }}
          onCreateGroup={() => setIsCreateGroupOpen(true)}
          onCreateChat={() => setIsNewChatOpen(true)}
          onCallHistory={() => setCallHistoryOpen(true)}
        />
      </div>

      {/* CHAT AREA */}
      <div
        className={`${selectedUser || selectedGroup ? "flex" : "hidden md:flex"} min-w-0 flex-1 flex-col`}
      >
        {selectedUser ? (
          <ChatWindow
            key={selectedUser.id}
            user={activeSelectedUser || selectedUser}
            onBack={() => setSelectedUser(null)}
            onStartCall={(type) =>
              setOutgoingCall({
                user: activeSelectedUser || selectedUser,
                type,
              })
            }
            contactInfoOpen={contactInfoOpen}
            setContactInfoOpen={setContactInfoOpen}
          />
        ) : selectedGroup ? (
          <GroupChatWindow
            key={selectedGroup.id}
            group={selectedGroup}
            users={users}
            onBack={() => setSelectedGroup(null)}
            onGroupUpdated={(updated) => setSelectedGroup(updated)}
            setRecentMessages={setRecentMessages}
          />
        ) : (
          <div className="flex-1 h-screen bg-gradient-to-br from-[#1a1325] via-[#20163a] to-[#0b0814] flex items-center justify-center">
            <div className="text-center">
              <div className="w-20 h-20 rounded-3xl bg-[#2a203d] flex items-center justify-center mx-auto mb-6 shadow-lg animate-bounce">
                <svg
                  width="34"
                  height="34"
                  fill="none"
                  stroke="#c084fc"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                >
                  <path d="M8 10h8M8 14h5" />
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </div>

              <h1 className="text-4xl font-bold text-white mb-3">
                Welcome to Chatty!
              </h1>

              <p className="text-gray-400 text-lg">
                Select a conversation from the sidebar to start chatting
              </p>
            </div>
          </div>
        )}
      </div>
      {userId && (
        <CallHistory
          userId={userId}
          users={users}
          open={callHistoryOpen}
          onClose={() => setCallHistoryOpen(false)}
          onCall={(user, type) => setOutgoingCall({ user, type })}
        />
      )}
      {userId && (
        <CallManager
          userId={userId}
          users={users}
          startCall={outgoingCall}
          onStartHandled={() => setOutgoingCall(null)}
        />
      )}
      <NewChatModal
        isOpen={isNewChatOpen}
        users={users}
        onClose={() => setIsNewChatOpen(false)}
        onSelect={async (candidate) => {
          try {
            const result = await startConversation({
              userId: candidate.id,
            }).unwrap();
            setSelectedGroup(null);
            setSelectedUser({
              ...candidate,
              ...result.user,
              chats: [],
              isOnline: onlineUsers.includes(candidate.id),
              typing: false,
              unreadCount: 0,
            });
            setIsNewChatOpen(false);
          } catch (error: any) {
            if (error?.status === "FETCH_ERROR") {
              toast.error("Cannot reach the server. Please start the backend and try again.");
            } else {
              toast.error(
                error?.data?.detail ||
                  error?.data?.message ||
                  "Could not start this conversation",
              );
            }
          }
        }}
      />
      <CreateGroupModal
        isOpen={isCreateGroupOpen}
        onClose={() => setIsCreateGroupOpen(false)}
        users={users}
      />
    </div>
  );
}
