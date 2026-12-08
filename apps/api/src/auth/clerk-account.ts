import { createClerkClient } from "@clerk/backend";
import { ServiceUnavailableException } from "@nestjs/common";

export interface ClerkVerifiedPhone {
  id: string;
  phoneNumber: string;
}

export async function clerkAccount(userId: string) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new ServiceUnavailableException("Clerk profile unavailable.");
  try {
    const user = await createClerkClient({ secretKey }).users.getUser(userId);
    const email = user.emailAddresses.find(item => item.id === user.primaryEmailAddressId);
    const verifiedPhones: ClerkVerifiedPhone[] = user.phoneNumbers
      .filter(item => item.verification?.status === "verified" && Boolean(item.phoneNumber))
      .map(item => ({ id: item.id, phoneNumber: item.phoneNumber }));
    const primaryPhone = user.phoneNumbers.find(item => item.id === user.primaryPhoneNumberId);
    const effectivePhone =
      primaryPhone?.verification?.status === "verified"
        ? primaryPhone
        : verifiedPhones[0]
          ? user.phoneNumbers.find(item => item.id === verifiedPhones[0].id)
          : primaryPhone;
    return {
      fullName: [user.firstName, user.lastName].map(name => name?.trim()).filter(Boolean).join(" "),
      email: email?.emailAddress ?? "",
      emailVerified: email?.verification?.status === "verified",
      phone: effectivePhone?.phoneNumber ?? "",
      phoneId: effectivePhone?.id ?? null,
      phoneVerified: effectivePhone?.verification?.status === "verified",
      verifiedPhones,
      active: !user.banned && !user.locked,
      passwordEnabled: user.passwordEnabled,
      googleLinked: user.externalAccounts?.some(account => account.provider === "google" || account.provider === "oauth_google") ?? false,
    };
  } catch {
    throw new ServiceUnavailableException("Clerk profile unavailable.");
  }
}
