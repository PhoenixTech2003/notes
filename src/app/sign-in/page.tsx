import type { Metadata } from "next";
import { SignInPage } from "./_components/sign-in-page";

export const metadata: Metadata = {
  title: "Sign in to Notes",
};

export default function Page() {
  return <SignInPage />;
}
