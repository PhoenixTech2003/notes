"use client";

import { RouteError, type RouteErrorProps } from "@/app/_components/route-error";

export default function SignInError(props: RouteErrorProps) {
  return (
    <RouteError
      title="Sign-in couldn’t be loaded"
      className="min-h-svh"
      {...props}
    />
  );
}
