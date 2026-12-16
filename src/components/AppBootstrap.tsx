import { useEffect } from "react";
import { RouterProvider } from "react-router-dom";
import { router } from "@/routes/router";
import { initOneSignal } from "@/lib/onesignal";

export function AppBootstrap() {
  useEffect(() => {
    void initOneSignal();
  }, []);

  return <RouterProvider router={router} />;
}
