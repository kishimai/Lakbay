// An in-memory stand-in for the parts of Supabase the account functions use:
// Auth (/auth/v1), tables (/rest/v1), and the functions themselves
// (/functions/v1), which are the real, unmodified handlers. No live project is
// contacted.
// deno-lint-ignore-file no-explicit-any
type Row = Record<string, any>;

export const ANON_KEY = "fake-anon-key";
const SERVICE_KEY = "fake-service-role-key";
const FUNCTIONS = ["create-account", "delete-account", "edit-account", "reset-password"];
const CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "*",
    "Access-Control-Allow-Methods": "*",
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

export async function startFakeSupabase(port = 0) {
    const authUsers = new Map<string, Row>();
    const sessions = new Map<string, string>(); // access token -> user id
    const tables: Record<string, Row[]> = { users: [], operators: [], administration: [] };
    const state = { failTables: false };
    const handlers = new Map<string, (req: Request) => Promise<Response>>();

    async function auth(req: Request, path: string) {
        const bearer = req.headers.get("Authorization")?.replace("Bearer ", "") ?? "";
        if (path === "token") {
            const { email, password } = await req.json();
            const user = [...authUsers.values()].find((u) => u.email === email && u.password === password);
            const token = [...sessions].find(([, id]) => id === user?.id)?.[0];
            if (!user || !token) return json({ error_code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
            const { password: _, ...safe } = user;
            return json({ access_token: token, refresh_token: "r", token_type: "bearer", expires_in: 3600, user: safe });
        }
        if (path === "user") {
            const user = authUsers.get(sessions.get(bearer) ?? "");
            if (!user) return json({ error_code: "bad_jwt", msg: "invalid claim: missing sub claim" }, 403);
            const { password: _, ...safe } = user;
            return json(safe);
        }
        if (path.startsWith("admin/users")) {
            if (bearer !== SERVICE_KEY) return json({ error_code: "not_admin", msg: "User not allowed" }, 403);
            const id = path.split("/")[2];
            if (req.method === "POST") {
                const user = { ...(await req.json()), id: crypto.randomUUID() };
                authUsers.set(user.id, user);
                // Mirrors the live on_auth_user_created trigger.
                tables.users.push({ id: user.id, email: user.email, role: "passenger" });
                return json(user);
            }
            const user = authUsers.get(id);
            if (!user) return json({ error_code: "user_not_found", msg: "User not found" }, 404);
            if (req.method === "DELETE") authUsers.delete(id);
            if (req.method === "PUT") Object.assign(user, await req.json());
            return json(user);
        }
        return json({ msg: "not found" }, 404);
    }

    async function rest(req: Request, table: string, params: URLSearchParams) {
        if (state.failTables) return json({ message: "database unavailable" }, 500);
        const filters = [...params].filter(([, v]) => v.startsWith("eq."));
        const matches = (r: Row) => filters.every(([k, v]) => String(r[k]) === v.slice(3));
        const rows = tables[table];
        if (req.method === "POST") {
            const merge = req.headers.get("Prefer")?.includes("resolution=merge-duplicates");
            for (const row of [await req.json()].flat()) {
                const existing = rows.find((r) => r.id === row.id);
                if (!existing) rows.push(row);
                else if (merge) Object.assign(existing, row);
                else return json({ code: "23505", message: "duplicate key value violates unique constraint" }, 409);
            }
            return new Response(null, { status: 201, headers: CORS });
        }
        if (req.method === "PATCH") {
            const patch = await req.json();
            rows.filter(matches).forEach((r) => Object.assign(r, patch));
            return new Response(null, { status: 204, headers: CORS });
        }
        if (req.method === "DELETE") {
            tables[table] = rows.filter((r) => !matches(r));
            return new Response(null, { status: 204, headers: CORS });
        }
        const found = rows.filter(matches);
        if (!req.headers.get("Accept")?.includes("pgrst.object")) return json(found);
        return found.length === 1 ? json(found[0]) : json({ code: "PGRST116", message: "0 rows", details: "The result contains 0 rows" }, 406);
    }

    const server = Deno.serve({ port, hostname: "127.0.0.1", onListen() {} }, (req) => {
        const url = new URL(req.url);
        const [, area, , ...rest_] = url.pathname.split("/");
        const path = rest_.join("/");
        if (area === "functions") {
            return handlers.get(path)?.(req) ?? json({ msg: "not found" }, 404);
        }
        if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
        return area === "auth" ? auth(req, path) : rest(req, path, url.searchParams);
    });

    const url = `http://127.0.0.1:${server.addr.port}`;
    Deno.env.set("SUPABASE_URL", url);
    Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", SERVICE_KEY);

    // Load each function's real index.ts, capturing the handler it would serve.
    const realServe = Deno.serve;
    for (const name of FUNCTIONS) {
        (Deno as any).serve = (handler: any) => handlers.set(name, handler);
        await import(`../${name}/index.ts`);
    }
    (Deno as any).serve = realServe;

    /** Adds a user; `profileRow: false` leaves out the operators/administration row. */
    function addUser(name: string, role: string, { profileRow = true, metadata = {} } = {}) {
        const id = crypto.randomUUID();
        const email = `${name}@example.test`;
        const token = `${name}-token`;
        authUsers.set(id, { id, aud: "authenticated", email, password: `${name}-password`, user_metadata: metadata });
        sessions.set(token, id);
        tables.users.push({ id, email, full_name: name, role, staff_id: name, created_at: new Date().toISOString() });
        if (profileRow && role === "operator") tables.operators.push({ id, role_variant: null });
        if (profileRow && role === "administration") tables.administration.push({ id });
        return { id, email, token };
    }

    return { url, authUsers, sessions, tables, state, addUser, stop: () => server.shutdown() };
}
