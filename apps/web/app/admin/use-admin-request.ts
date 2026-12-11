"use client";
import { useEffect, useState } from "react";
import { createAdminRequestScope } from "./admin-request";

export function useAdminRequestScope() {
  const [scope] = useState(createAdminRequestScope);
  useEffect(() => () => scope.cancel(), [scope]);
  return scope;
}
