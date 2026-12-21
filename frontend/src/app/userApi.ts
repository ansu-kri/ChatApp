import apiSlice from "./api";

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  avatar?: string;
  createdAt?: string;
  lastSeen?: string;
  isOnline?: boolean;
  unreadCount?: number;
  recentMessage?: string;
  latestMessageId?: string | null;
  lastChatAt?: string | null;
}

export const userApis = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    getUsers: builder.query<User[], void>({
      query: () => ({ url: "/api/user", method: "GET" }),
      providesTags: ["User"],
    }),

    getConversations: builder.query<User[], void>({
      query: () => ({ url: "/api/user/conversations", method: "GET" }),
      providesTags: ["Conversation"],
    }),
    getMe: builder.query<User, void>({
      query: () => ({
        url: "/api/user/me",
        method: "GET",
      }),
      providesTags: ["User"],
    }),
    updateMe: builder.mutation<
      User,
      Partial<Pick<User, "name" | "email" | "avatar">>
    >({
      query: (body) => ({ url: "/api/user/me", method: "PATCH", body }),
      invalidatesTags: ["User"],
    }),
  }),
});

export const { useGetUsersQuery, useGetConversationsQuery, useGetMeQuery, useUpdateMeMutation } =
  userApis;
