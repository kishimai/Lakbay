// Calls an account edge function as the signed-in user. The functions reject the
// public anon key, so there is deliberately no fallback to it here.
export async function callAccountFunction(supabase, name, body, fallbackError) {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error("Your session has expired. Please sign in again.");

    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/${name}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify(body),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) throw new Error(data?.error || fallbackError);
    return data;
}
