// The account functions run with the service role key, which bypasses row level
// security, so each one must confirm who is calling before it does anything.

// Structural type, so this file does not pin its own copy of supabase-js.
// deno-lint-ignore no-explicit-any
type AdminClient = any;

function reject(status: number, error: string, corsHeaders: Record<string, string>) {
    return new Response(JSON.stringify({ success: false, error }), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
}

/**
 * Returns null when the caller is a signed-in operator, or the Response to send
 * back when they are not.
 *
 * The publishable (anon) key is a valid JWT, so `verify_jwt` alone lets it
 * through. `auth.getUser` only accepts a real user's session. The role comes from
 * the database, never from the request or from user-editable metadata, and needs
 * both `users.role` and a row in `operators`, as the dashboard does at sign-in.
 */
export async function requireOperator(
    req: Request,
    admin: AdminClient,
    corsHeaders: Record<string, string>,
): Promise<Response | null> {
    const token = req.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
    if (!token) return reject(401, "Sign in to manage accounts", corsHeaders);

    try {
        const { data, error } = await admin.auth.getUser(token);
        if (error || !data?.user) {
            return reject(401, "Your session is invalid or has expired. Please sign in again", corsHeaders);
        }

        const [profile, operator] = await Promise.all([
            admin.from("users").select("role").eq("id", data.user.id).maybeSingle(),
            admin.from("operators").select("id").eq("id", data.user.id).maybeSingle(),
        ]);
        if (profile.error) throw profile.error;
        if (operator.error) throw operator.error;

        if (profile.data?.role !== "operator" || !operator.data) {
            return reject(403, "Only operators can manage accounts", corsHeaders);
        }
        return null;
    } catch (err) {
        // Fail closed: if the check cannot be completed, nothing runs.
        console.error("Could not verify caller:", err);
        return reject(500, "Could not verify your permissions", corsHeaders);
    }
}
