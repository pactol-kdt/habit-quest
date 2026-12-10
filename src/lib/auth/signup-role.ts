/** Who becomes an admin at signup. Existing admins are never changed here. */
export function roleForNewAccount(input: {
  existingAccounts: number;
  email: string;
  adminEmail?: string | null;
  nodeEnv?: string;
  adminBootstrap?: string | null;
}): "admin" | "user" {
  const adminEmail = input.adminEmail?.trim().toLowerCase();
  const bootstrapFirstAdmin = input.nodeEnv !== "production" || input.adminBootstrap === "true";
  if (adminEmail && input.email.trim().toLowerCase() === adminEmail) {
    return "admin";
  }
  if (bootstrapFirstAdmin && input.existingAccounts === 0) {
    return "admin";
  }
  return "user";
}
