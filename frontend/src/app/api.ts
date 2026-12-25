import {
  createApi,
  fetchBaseQuery,
} from "@reduxjs/toolkit/query/react";
import type {
  BaseQueryFn,
  FetchArgs,
  FetchBaseQueryError,
} from "@reduxjs/toolkit/query";
import { clearCredentials } from "./auth/authSlice";
import { API_BASE_URL } from "./apiConfig";

export { API_BASE_URL } from "./apiConfig";

// Base query with JWT authentication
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

// Handle expired authentication
const baseQueryWithReauth: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const result = await baseQuery(args, api, extraOptions);
  const requestUrl =
    typeof args === "string" ? args : args.url;
  // Do not log out users when login credentials are incorrect
  const isAuthRequest =
    /\/(login|signup|register)(\/|$|\?)/i.test(requestUrl);

  if (
    result.error &&
    result.error.status === 401 &&
    !isAuthRequest
  ) {
    console.log("Session expired. Clearing credentials...");

    api.dispatch(clearCredentials());
    localStorage.removeItem("token");
    window.location.href = "/";
  }
  return result;
};

// Main RTK Query API
const apiSlice = createApi({
  reducerPath: "api",

  baseQuery: baseQueryWithReauth,
  tagTypes: [
    "Auth",
    "User",
    "Messages",
    "Conversation",
    "Groups",
    "Notifications",
  ],

  endpoints: () => ({}),
});

export default apiSlice;
