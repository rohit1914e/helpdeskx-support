import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, safeNext } from "@/lib/auth";
import { RegisterForm } from "../auth-forms";

export const metadata: Metadata = { title: "Create an account" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  const { next } = await searchParams;
  const target = safeNext(next, "/onboarding");
  if (await getCurrentUser()) redirect(target);
  return (
    <div className="w-full max-w-sm">
      <h1 className="font-display text-3xl">Create an account</h1>
      <p className="mt-2 text-muted-foreground">
        Next you&apos;ll name your support workspace. Customers sign up through your workspace&apos;s portal instead.
      </p>
      <RegisterForm next={target} />
      <p className="mt-8 text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href={`/login?next=${encodeURIComponent(target)}`} className="text-manila underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
