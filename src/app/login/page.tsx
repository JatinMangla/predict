import { signIn, auth, isAllowedEmail } from "@/auth";
import { redirect } from "next/navigation";
import { Notice, PageHeader } from "@/components/ui";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await auth();
  // Only the allowed account: redirecting any other session would loop,
  // because the middleware sends it straight back here.
  if (isAllowedEmail(session?.user?.email)) redirect("/");
  const { error } = await searchParams;

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="card w-full max-w-md p-8 text-center">
        <div
          aria-hidden
          className="accent-border accent-text mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border text-3xl"
        >
          ॐ
        </div>
        <div className="flex justify-center">
          <PageHeader
            title="Kundli Predict"
            sub={
              <>
                Kundli, dashas, predictions and numerology
                <br />
                <span lang="hi">कुंडली, दशा, भविष्यफल और अंक ज्योतिष</span>
              </>
            }
          />
        </div>

        {error && (
          <Notice tone="error">
            {error === "AccessDenied" ? (
              <>
                This account is not allowed here. Sign in with the owner&apos;s Google account.
                <br />
                <span lang="hi">इस खाते को अनुमति नहीं है। स्वामी के Google खाते से साइन इन करें।</span>
              </>
            ) : (
              <>
                Sign-in did not finish. Try again.
                <br />
                <span lang="hi">साइन इन पूरा नहीं हुआ। दोबारा प्रयास करें।</span>
              </>
            )}
          </Notice>
        )}

        <form
          className="mt-6"
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: "/" });
          }}
        >
          <button type="submit" className="btn btn-primary w-full">
            Sign in with Google
          </button>
        </form>

        <p className="mt-4 text-xs text-(--color-ink-soft)">
          Only the owner&apos;s Google account can sign in. All kundli data stays on your device.
          <br />
          <span lang="hi">केवल स्वामी का Google खाता साइन इन कर सकता है। कुंडली का डेटा आपके डिवाइस पर ही रहता है।</span>
        </p>
      </div>
    </main>
  );
}
