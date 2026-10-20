import { httpRouter } from "convex/server";
import { authComponent, createAuth } from "./auth";
import { mcp } from "./mcp";
import * as todo from "./todo_http";

const http = httpRouter();
authComponent.registerRoutes(http, createAuth);
// AI agents: `/mcp`, `/mcp/oauth/*` and the OAuth `/.well-known/*` documents.
mcp.registerRoutes(http);

// Called by the To-do app's backend.
http.route({ path: "/todo/tasks", method: "POST", handler: todo.tasks });
http.route({ path: "/todo/transferred", method: "POST", handler: todo.transferred });
http.route({ path: "/todo/completed", method: "POST", handler: todo.completed });
http.route({ path: "/todo/disconnect", method: "POST", handler: todo.disconnect });
http.route({ path: "/todo/calendar", method: "POST", handler: todo.calendar });
http.route({ path: "/todo/reschedule", method: "POST", handler: todo.reschedule });
http.route({ path: "/todo/calendar-mirror", method: "POST", handler: todo.calendarMirror });

export default http;
