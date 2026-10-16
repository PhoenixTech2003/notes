import betterAuth from "@convex-dev/better-auth/convex.config";
import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    SITE_URL: v.string(),
    BETTER_AUTH_SECRET: v.string(),
    GOOGLE_CLIENT_ID: v.string(),
    GOOGLE_CLIENT_SECRET: v.string(),
    // The To-do app's Convex HTTP API and web app, for connecting the two.
    TODO_API_URL: v.optional(v.string()),
    TODO_APP_URL: v.optional(v.string()),
  },
});

app.use(betterAuth);

export default app;
