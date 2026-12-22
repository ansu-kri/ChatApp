import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import UserAvatar from "./UserAvatar";
import type { ChatUser } from "./types";

type Props = {
  isOpen: boolean;
  users: ChatUser[];
  onClose: () => void;
  onSelect: (user: ChatUser) => void;
};

export default function NewChatModal({
  isOpen,
  users,
  onClose,
  onSelect,
}: Props) {
  const [search, setSearch] = useState("");
  const matches = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users
      .filter(
        (user) =>
          user.name &&
          (user.name.toLowerCase().includes(query) ||
            (user.email || "").toLowerCase().includes(query)),
      )
      .sort((left, right) => left.name.localeCompare(right.name));
  }, [search, users]);
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-chat-title"
        className="flex max-h-[min(680px,90vh)] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between bg-[#00a884] px-5 py-4 text-white">
          <div>
            <h2 id="new-chat-title" className="text-lg font-semibold">
              New chat
            </h2>
            <p className="text-sm text-white/80">Choose someone to message</p>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-full p-2 hover:bg-white/15"
          >
            <X size={20} />
          </button>
        </header>
        <label className="mx-4 mt-4 flex h-10 items-center gap-2 rounded-lg bg-[#f0f2f5] px-3 text-[#667781] focus-within:ring-2 focus-within:ring-[#00a884]/40">
          <Search size={17} />
          <input
            autoFocus
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name or email"
            className="min-w-0 flex-1 bg-transparent text-sm text-[#111b21] outline-none"
          />
        </label>
        <div className="min-h-0 flex-1 overflow-y-auto py-2">
          {matches.map((user) => (
            <button
              key={user.id}
              type="button"
              onClick={() => onSelect(user)}
              className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-[#f5f6f6]"
            >
              <UserAvatar
                userId={user.id}
                name={user.name}
                imageUrl={user.avatar}
                className="h-11 w-11 shrink-0 rounded-full object-cover"
              />
              <span className="min-w-0">
                <span className="block truncate font-medium text-[#111b21]">
                  {user.name}
                </span>
                <span className="block truncate text-sm text-[#667781]">
                  {user.email}
                </span>
              </span>
            </button>
          ))}
          {matches.length === 0 && (
            <p className="px-5 py-8 text-center text-sm text-[#667781]">
              No users found
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
