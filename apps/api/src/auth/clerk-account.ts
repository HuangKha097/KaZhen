import { createClerkClient } from "@clerk/backend";
import { ServiceUnavailableException } from "@nestjs/common";

export async function clerkAccount(userId: string) {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) throw new ServiceUnavailableException("Clerk profile unavailable.");
  try {
    const user = await createClerkClient({ secretKey }).users.getUser(userId);
    const email = user.emailAddresses.find(item => item.id === user.primaryEmailAddressId);
    const phone = user.phoneNumbers.find(item => item.id === user.primaryPhoneNumberId);
    return {
      fullName: [user.firstName, user.lastName].map(name => name?.trim()).filter(Boolean).join(" "),
      email: email?.emailAddress ?? "", emailVerified: email?.verification?.status === "verified",
      phone: phone?.phoneNumber ?? "", phoneVerified: phone?.verification?.status === "verified",
      active: !user.banned && !user.locked,
      passwordEnabled: user.passwordEnabled,
      googleLinked: user.externalAccounts?.some(account => account.provider === "google" || account.provider === "oauth_google") ?? false,
    };
  } catch {
    throw new ServiceUnavailableException("Clerk profile unavailable.");
  }
}
