import { adminMiddleware, buildApp } from "../utils";
import { autofillSettingsRoutes } from "./autofill";
import { illustrationPromptRoutes } from "./illustration-prompts";
import { illustrationRoutes } from "./illustrations";
import { sheetReviewRoutes } from "./sheet-review";
import { songRoutes } from "./songs";
import { userRoutes } from "./users";

const adminApp = buildApp()
  .use(adminMiddleware)
  .route("/songs", songRoutes)
  .route("/illustrations", illustrationRoutes)
  .route("/prompts", illustrationPromptRoutes)
  .route("/autofill", autofillSettingsRoutes)
  .route("/sheet-review", sheetReviewRoutes)
  .route("/users", userRoutes);

export default adminApp;
