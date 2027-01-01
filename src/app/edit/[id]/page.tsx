"use client";

// Edit an existing profile — correcting a birth time or place previously
// meant deleting the profile and losing its Q&A history.

import { use } from "react";
import { useRouter } from "next/navigation";
import { useLiveQuery } from "dexie-react-hooks";
import { AppShell } from "@/components/AppShell";
import { DeleteProfile } from "@/components/DeleteProfile";
import { BirthDetailsForm } from "@/components/forms/BirthDetailsForm";
import { PageLoading, ProfileMissing } from "@/components/ui";
import { db } from "@/lib/db";

export default function EditProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  // null = not found (useLiveQuery's undefined means "still loading")
  const profile = useLiveQuery(async () => (await db.profiles.get(Number(id))) ?? null, [id]);

  return (
    <AppShell>
      {profile === undefined ? (
        <PageLoading />
      ) : profile === null ? (
        <ProfileMissing />
      ) : (
        <>
          <BirthDetailsForm key={profile.id} existing={profile} />
          <div className="mx-auto mt-5 flex max-w-xl">
            <DeleteProfile id={profile.id!} name={profile.name} onDeleted={() => router.replace("/")} />
          </div>
        </>
      )}
    </AppShell>
  );
}
