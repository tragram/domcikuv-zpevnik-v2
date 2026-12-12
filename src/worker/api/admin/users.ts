import { buildApp } from "../utils";
import { auth } from "src/worker/auth";

import { getUsers, getUser, updateUser, deleteUser, createUser, setUserPassword } from "../../helpers/user-helpers";
import { updateUserSchema, userSearchSchema, createUserSchema, setUserPasswordSchema } from "src/lib/contracts/users";
import {
  failJSend,
  itemNotFoundFail,
  successJSend,
  zValidatorJSend,
} from "../responses";

export const userRoutes = buildApp()
  .get("/", zValidatorJSend("query", userSearchSchema), async (c) => {
    const { search, limit, offset, role } = c.req.valid("query");
    return successJSend(
      c,
      await getUsers(c.var.db, search, limit, offset, role),
    );
  })
  .post("/", zValidatorJSend("json", createUserSchema), async (c) => {
    const userData = c.req.valid("json");
    const newUser = await createUser(c.var.db, userData);
    return successJSend(c, newUser, 201);
  })
  .get("/:id", async (c) => {
    const user = await getUser(c.var.db, c.req.param("id"));
    if (!user) return itemNotFoundFail(c, "user");
    return successJSend(c, user);
  })
  .patch("/:id", zValidatorJSend("json", updateUserSchema), async (c) => {
    const currentUserId = c.var.USER?.id;
    if (!currentUserId)
      return failJSend(c, "Authentication required", 401, "AUTH_REQUIRED");

    const updatedUser = await updateUser(
      c.var.db,
      c.req.param("id"),
      c.req.valid("json"),
      currentUserId,
    );
    return successJSend(c, updatedUser);
  })
  .post(
    "/:id/password",
    zValidatorJSend("json", setUserPasswordSchema),
    async (c) => {
      const currentUserId = c.var.USER?.id;
      if (!currentUserId)
        return failJSend(c, "Authentication required", 401, "AUTH_REQUIRED");

      const { newPassword } = c.req.valid("json");
      const updatedUser = await setUserPassword(
        auth(c.env, c.var.db),
        c.var.db,
        c.req.param("id"),
        newPassword,
      );
      return successJSend(c, updatedUser);
    },
  )
  .delete("/:id", async (c) => {
    const currentUserId = c.var.USER?.id;
    if (!currentUserId) return failJSend(c, "Authentication required", 401);

    const deletedUser = await deleteUser(
      c.var.db,
      c.req.param("id"),
      currentUserId,
    );
    return successJSend(c, deletedUser);
  });
