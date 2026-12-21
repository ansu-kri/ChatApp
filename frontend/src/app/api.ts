import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import type {
  BaseQueryFn,
  FetchArgs,
  FetchBaseQueryError,
} from "@reduxjs/toolkit/query";
import { clearCredentials } from "./auth/authSlice";
import { API_BASE_URL } from "./apiConfig";

export { API_BASE_URL } from "./apiConfig";

// ✅ baseQuery with JWT injection
const baseQuery = fetchBaseQuery({
  baseUrl: API_BASE_URL,
  prepareHeaders: (headers) => {
    const token = localStorage.getItem("token");

    if (token) {
      headers.set("authorization", `Bearer ${token}`);
    }

    return headers;
  },
});

// ✅ reauth wrapper
const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const result = await baseQuery(args, api, extraOptions);

  if (result.error && result.error.status === 401) {
    console.log("Token expired - clearing store...");

    api.dispatch(clearCredentials());
    localStorage.removeItem("token");

    window.location.href = "/";
  }

  return result;
};

const apiSlice = createApi({
  reducerPath: "api",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Auth", "User", "Messages", "Conversation", "Groups", "Notifications"],
  endpoints: () => ({}),
});

export default apiSlice;
